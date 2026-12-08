"""Validate the rendered paper, source records, and editable manuscript."""
import argparse
import csv
import json
from pathlib import Path
import re
import xml.etree.ElementTree as ET
from zipfile import ZipFile

import pdfplumber
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parents[1]
NAME = "MORPH_IEEE_Final_6Page"
MS = ROOT / "manuscript"
AUTHORS = ("Priyansh Gangwar", "Kaustabh Lahkar", "Dr. R. Lakshmi Priya")
NS = {"w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
      "m": "http://schemas.openxmlformats.org/officeDocument/2006/math"}


def author_positions(path):
    with pdfplumber.open(path) as document:
        words = document.pages[0].extract_words(extra_attrs=["fontname"])
    groups = []
    for name in AUTHORS:
        tokens = name.split()
        for index in range(len(words) - len(tokens) + 1):
            found = words[index:index + len(tokens)]
            if [row["text"] for row in found] == tokens:
                break
        else:
            raise AssertionError((name, path))
        assert all("Italic" not in row["fontname"] for row in found)
        groups.append({"center": (found[0]["x0"] + found[-1]["x1"]) / 2, "top": found[0]["top"]})
    spaces = [b["center"] - a["center"] for a, b in zip(groups, groups[1:])]
    assert min(spaces) > 140
    assert abs(spaces[0] - spaces[1]) < 12
    assert max(row["top"] for row in groups) - min(row["top"] for row in groups) < 1.0
    locations = [row for row in words if row["text"] == "Noida," and row["top"] < 240]
    assert len(locations) == 3 and all("Italic" in row["fontname"] for row in locations)
    return groups


def body_text(path):
    return " ".join(page.extract_text() for page in PdfReader(path).pages)


def phrases(text):
    words = re.findall(r"[^\W_]+", text.casefold())
    return {" ".join(words[i:i + 10]) for i in range(len(words) - 9)}


def traceability(project):
    rows = list(csv.DictReader((ROOT / "evidence/EXPERIMENTAL_RESULTS_TRACEABILITY.csv").open(encoding="utf-8")))
    for row in rows:
        location = row["source"]
        path = (ROOT if location.startswith("experiments/") else project) / location
        assert path.is_file(), path
        if row["line_numbers"]:
            raw = path.read_bytes()
            text = raw.decode("utf-16" if raw.startswith((b"\xff\xfe", b"\xfe\xff")) else "utf-8-sig")
            for number in row["line_numbers"].split(","):
                json.loads(text.splitlines()[int(number) - 1])
    return len(rows)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--project", type=Path, required=True)
    parser.add_argument("--previous", type=Path, required=True)
    parser.add_argument("--word-proof", type=Path, required=True)
    args = parser.parse_args()
    path = MS / (NAME + ".pdf")
    pdf_pages = len(PdfReader(path).pages)
    word_pages = len(PdfReader(args.word_proof).pages)
    assert pdf_pages <= 6 and word_pages <= 6
    content = body_text(path)
    assert "[?]" not in content and "[13]" in content and "327.6" in content and "100%" in content
    assert "Uttar Pradesh" not in content and "Associate Professor, SCSE" in " ".join(content.split())
    canonical = (MS / "paper.md").read_text(encoding="utf-8")
    tex = (MS / (NAME + ".tex")).read_text(encoding="utf-8")
    bib = (MS / "references.bib").read_text(encoding="utf-8")
    present = set(re.findall(r"(?m)^@\w+\{([^,]+),", bib))
    cited = set(re.findall(r"@([a-z][a-z0-9]+)", canonical))
    years = [int(year) for year in re.findall(r'year\s*=\s*[{"](\d{4})', bib)]
    assert len(present) == len(years) == 13 and present == cited and min(years) >= 2023
    assert r"\documentclass[conference]{IEEEtran}" in tex
    with ZipFile(MS / (NAME + ".docx")) as archive:
        document = ET.fromstring(archive.read("word/document.xml"))
        assert len([file for file in archive.namelist() if file.startswith("word/media/")]) == 2
    tables = document.findall(".//w:tbl", NS)
    assert len(tables) == 4
    author_cells = tables[0].findall(".//w:tc", NS)
    assert len(author_cells) == 3
    for name, cell in zip(AUTHORS, author_cells):
        assert cell.find(".//w:t", NS).text == name
        assert cell.find(".//w:i", NS) is not None
    cols = [columns.get("{" + NS["w"] + "}num") for columns in document.findall(".//w:cols", NS)]
    assert cols == ["1", "2"]
    numbered = [paragraph for paragraph in document.findall(".//w:p", NS)
                if paragraph.find("m:oMath", NS) is not None
                and paragraph.find(".//w:tabs", NS) is not None]
    equations = len(numbered)
    assert 4 <= equations <= 6 and equations == tex.count(r"\begin{equation}")
    labels = [paragraph.findall(".//w:t", NS)[-1].text for paragraph in numbered]
    assert labels == [f"({number})" for number in range(1, equations + 1)]
    canonical_body = re.sub(r"(?ms)^#+ [^\n]+|\[@[^]]+\]|^\$\$.*?^\$\$", "", canonical)
    previous_body = re.split(r"(?m)^\s*REFERENCES\s*$", body_text(args.previous))[0]
    result = {
        "pdf_pages": pdf_pages, "word_pages": word_pages, "references": len(present),
        "first_reference_year": min(years), "display_equations": equations, "data_tables": len(tables) - 1,
        "source_metrics_checked": traceability(args.project),
        "pdf_author_positions_pt": author_positions(path),
        "word_author_positions_pt": author_positions(args.word_proof),
        "local_shared_ten_word_sequences": sorted(phrases(canonical_body) & phrases(previous_body)),
    }
    print(json.dumps(result, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()
