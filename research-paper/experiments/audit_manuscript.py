"""Check the document artifacts, traceability, citation coverage and local phrase overlap."""

import argparse
import csv
import json
from pathlib import Path
import re
from zipfile import ZipFile
import xml.etree.ElementTree as ET

from pypdf import PdfReader


ROOT = Path(__file__).resolve().parents[1]
MS = ROOT / "manuscript"
PREFIX = "MORPH_IEEE_Final_Research_Paper"
NS = {
    "w": "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
    "m": "http://schemas.openxmlformats.org/officeDocument/2006/math",
}
AUTHORS = ["Priyansh Gangwar", "Kaustabh Lahkar", "Dr. R. Lakshmi Priya"]


def words(text):
    return re.findall(r"[^\W_]+", text.casefold())


def pdf_text(path):
    return "\n".join(page.extract_text() for page in PdfReader(path).pages)


def originality(canonical, previous):
    body = re.sub(r"(?m)^#+ .*$", "", canonical)
    body = re.sub(r"(?ms)\[@[^]]+\]|\{\{[^}]+\}\}|^\$\$.*?^\$\$", "", body)
    prior = words(pdf_text(previous).split("\nREFERENCES")[0])
    current = words(body)
    prior_grams = {tuple(prior[i:i+10]) for i in range(len(prior)-9)}
    matching = {tuple(current[i:i+10]) for i in range(len(current)-9)} & prior_grams
    return sorted(" ".join(phrase) for phrase in matching)


def check(previous, project, word_proof):
    canonical = (MS / "paper.md").read_text(encoding="utf-8")
    bib = (MS / "references.bib").read_text(encoding="utf-8")
    citations = set(re.findall(r"@([a-z][a-z0-9]+)", canonical))
    assert citations == set(re.findall(r"(?m)^@\w+\{([^,]+),", bib))
    assert len(citations) == 37
    tex = (MS / (PREFIX + ".tex")).read_text(encoding="utf-8")
    assert r"\documentclass[conference]{IEEEtran}" in tex
    assert set().union(*(set(group.split(",")) for group in re.findall(r"\\cite\{([^}]+)\}", tex))) == citations
    pdf = PdfReader(MS / (PREFIX + ".pdf"))
    pdf_string = " ".join(page.extract_text() for page in pdf.pages)
    assert "[?]" not in pdf_string and "[37]" in pdf_string
    assert all(len(page.extract_text()) > 200 for page in pdf.pages)
    assert "327.6" in pdf_string and "14/14" in pdf_string
    with ZipFile(MS / (PREFIX + ".docx")) as archive:
        word = ET.fromstring(archive.read("word/document.xml"))
        package_images = [name for name in archive.namelist() if name.startswith("word/media/")]
    doc_string = " ".join(node.text or "" for node in word.findall(".//w:t", NS))
    assert "327.6" in doc_string and "14/14" in doc_string and "[@ " not in doc_string
    assert len(word.findall(".//w:tbl", NS)) == 6
    equations = len(word.findall(".//m:oMath", NS))
    display_equations = len(word.findall(".//m:oMathPara", NS))
    assert display_equations == tex.count(r"\begin{equation}")
    assert len(package_images) == 4
    column_counts = [c.get("{" + NS["w"] + "}num") for c in word.findall(".//w:cols", NS)]
    assert column_counts == ["1", "2"]
    for candidate in (pdf_string, doc_string):
        normalized = " ".join(candidate.split())
        assert sorted(AUTHORS, key=normalized.index) == AUTHORS
    trace_count = 0
    with (ROOT / "evidence/EXPERIMENTAL_RESULTS_TRACEABILITY.csv").open(encoding="utf-8", newline="") as stream:
        for trace in csv.DictReader(stream):
            path = (ROOT if trace["source"].startswith("experiments/") else project) / trace["source"]
            assert path.is_file(), trace
            if trace["line_numbers"]:
                lines = path.read_bytes().decode("utf-16" if path.read_bytes()[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig").splitlines()
                for number in trace["line_numbers"].split(","):
                    json.loads(lines[int(number) - 1])
            trace_count += 1
    with (ROOT / "evidence/IMPLEMENTATION_EVIDENCE_MATRIX.csv").open(encoding="utf-8", newline="") as stream:
        implementation = list(csv.DictReader(stream))
        for row in implementation:
            for key in row["implementation"].split(" | "):
                assert (project / key).is_file(), key
    matches = originality(canonical, previous)
    return {
        "pdf_pages": len(pdf.pages), "word_render_pages": len(PdfReader(word_proof).pages),
        "bibliography_entries": len(citations), "editable_display_equations": display_equations,
        "editable_equations_including_inline": equations, "figures": len(package_images), "tables": 6,
        "implementation_rows": len(implementation), "trace_rows": trace_count, "prior_ten_word_matches": matches,
    }


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--previous", required=True, type=Path)
    parser.add_argument("--project", required=True, type=Path)
    parser.add_argument("--word-proof", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(check(args.previous, args.project, args.word_proof), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
