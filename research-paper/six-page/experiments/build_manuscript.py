"""Build the two editable manuscript sources from the same text and measurements."""

import argparse
from copy import deepcopy
import json
from pathlib import Path
import re
import subprocess
import unicodedata

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_TAB_ALIGNMENT


ROOT = Path(__file__).resolve().parents[1]
MS = ROOT / "manuscript"
NAME = "MORPH_IEEE_Final_6Page"
AUTHORS = ("Priyansh Gangwar", "Kaustabh Lahkar", "Dr. R. Lakshmi Priya")
AFFILIATION = ("School of Computer Science and", "Engineering", "Galgotias University", "Greater Noida, India")
DESIGNATION = "Associate Professor, SCSE"
TABLE_CAPTIONS = [
    "Runtime profiles and evaluation scope",
    "Joint Q&A and standalone Verify on the synthetic holdout",
    "Page-level recognition errors on diagnostic scans",
]
TABLE_WIDTHS = [
    [0.32, 0.68], [0.43, 0.19, 0.19, 0.19], [0.43, 0.20, 0.20, 0.17],
]


def source_text():
    metrics = json.loads((ROOT / "experiments/measurements.json").read_text(encoding="utf-8"))

    def fill(match):
        key, _, formatting = match[1].partition("|")
        value = metrics[key]
        if formatting == "pct":
            return f"{value * 100:.2f}%"
        if formatting == "s":
            return f"{value / 1000:.2f}"
        if formatting in {"1", "2"}:
            return f"{value:.{formatting}f}"
        if formatting:
            raise ValueError(formatting)
        if isinstance(value, list):
            return ", ".join(map(str, value))
        return str(value)

    text = (MS / "paper.md").read_text(encoding="utf-8")
    text = re.sub(r"\{\{([^}]+)\}\}", fill, text)
    return re.sub(r"\\rm ([a-z]+)", r"\\mathrm{\1}", text)


def bibliography(text):
    metadata = json.loads((ROOT / "evidence/reference_metadata.json").read_text(encoding="utf-8"))
    cited = list(dict.fromkeys(re.findall(r"@([a-z][a-z0-9]+)", text)))
    if len(cited) != 13 or not set(cited) <= metadata.keys():
        raise ValueError(f"Citation coverage mismatch {set(cited) - metadata.keys()}")
    entries = []
    report = ["# Reference verification", "", "| Key | Year | Verified title | Primary record |", "|---|---:|---|---|"]
    for key in cited:
        item = metadata[key]
        normalized = unicodedata.normalize("NFKC", item["bib"]).replace("\ufffd", " ")
        year = int(re.search(r'year\s*=\s*[{"](\d{4})', normalized)[1])
        if year < 2023:
            raise ValueError(f"Reference predates 2023: {key}")
        if key != "selfrag":
            normalized = re.sub(r"(?m)^[ \t]*url\s*=.*\n", "", normalized)
        entries.append(normalized)
        title = unicodedata.normalize("NFKC", item["title"]).replace("\ufffd", " ").replace("|", r"\|")
        title = title.replace("{", "").replace("}", "")
        report.append(f"| {key} | {year} | {title} | [Source]({item['url']}) |")
    (MS / "references.bib").write_text("\n\n".join(entries) + "\n", encoding="utf-8")
    check = ("The 13 references use metadata from the publisher, conference archive, "
             "OpenReview or arXiv. arXiv entries identify the public technical reports. "
             "The 2024 ICLR, TACL and EACL entries identify the verified publication versions.")
    (ROOT / "evidence/REFERENCE_VERIFICATION_REPORT.md").write_text(
        "\n".join(report[:2] + [check, "", *report[2:]]) + "\n", encoding="utf-8")


def tex_inline(text):
    pattern = r"(\[@[^\]]+\]|\$[^$]+\$|\*\*[^*]+\*\*|\x60[^\x60]+\x60)"
    escapes = {"\\": r"\textbackslash{}", "&": r"\&", "%": r"\%", "_": r"\_",
               "#": r"\#", "{": r"\{", "}": r"\}", "$": r"\$", "~": r"\textasciitilde{}",
               "^": r"\textasciicircum{}", "–": "--", "—": "---", "’": "'", "‘": "\x60",
               "“": "\x60\x60", "”": "''", "→": r"\(\rightarrow\)", "−": r"\(-\)", "×": r"\(\times\)"}
    output = []
    for i, part in enumerate(re.split(pattern, text)):
        if i % 2 == 0:
            output.append("".join(escapes.get(char, char) for char in part))
        elif part.startswith("[@"):
            keys = re.findall(r"@([a-z][a-z0-9]+)", part)
            output.append(r"\cite{" + ",".join(keys) + "}")
        elif part.startswith("$"):
            output.append(part)
        elif part.startswith("**"):
            output.append(r"\textbf{" + tex_inline(part[2:-2]) + "}")
        else:
            output.append(r"\texttt{\footnotesize " + tex_inline(part[1:-1]) + "}")
    return "".join(output)


def table_tex(rows, index):
    widths = TABLE_WIDTHS[index]
    types = (r">{\raggedright\arraybackslash}p{\dimexpr " + f"{width:.3f}"
             + r"\columnwidth-2\tabcolsep\relax}" for width in widths)
    lines = [r"\begin{table}[!t]", r"\caption{" + tex_inline(TABLE_CAPTIONS[index]) + "}",
             r"\centering\footnotesize\setlength{\tabcolsep}{2.5pt}",
             r"\begin{tabular}{" + "".join(types) + "}", r"\toprule"]
    for j, row in enumerate([rows[0], *rows[2:]]):
        cells = [part.strip() for part in row.strip("|").split("|")]
        if len(cells) != len(widths):
            raise ValueError((index, row))
        lines.append(" & ".join((r"\textbf{" + tex_inline(cell) + "}") if j == 0 else tex_inline(cell)
                                for cell in cells) + r" \\")
        if j == 0:
            lines.append(r"\midrule")
    return "\n".join(lines + [r"\bottomrule", r"\end{tabular}", r"\end{table}"])


def latex(text):
    title, body = text.split("\n", 1)
    front, body = body.split("\n## Introduction", 1)
    abstract = front.split("## Abstract", 1)[1].split("**Index Terms:**", 1)[0].strip()
    keywords = front.split("**Index Terms:**", 1)[1].strip().rstrip(".")
    header = r"""\documentclass[conference]{IEEEtran}
\usepackage{amsmath,graphicx,array,booktabs,cite,url}
\usepackage[hidelinks]{hyperref}
\ifdefined\XeTeXversion
  \usepackage{fontspec}
  \IfFontExistsTF{texgyretermes-regular.otf}{%
    \setmainfont{texgyretermes-regular.otf}[
      BoldFont=texgyretermes-bold.otf,ItalicFont=texgyretermes-italic.otf,
      BoldItalicFont=texgyretermes-bolditalic.otf]}{}
\fi
\urlstyle{same}
\graphicspath{{../figures/}}
\clubpenalty=10000
\widowpenalty=10000
\title{TITLE}
\author{AUTHORS}
\begin{document}
\maketitle
\begin{abstract}
ABSTRACT
\end{abstract}
\begin{IEEEkeywords}
KEYWORDS
\end{IEEEkeywords}
"""
    for label, value in {"TITLE": title[2:], "ABSTRACT": abstract, "KEYWORDS": keywords}.items():
        header = header.replace(label, tex_inline(value))
    author_blocks = []
    for i, name in enumerate(AUTHORS):
        lines = (DESIGNATION, *AFFILIATION) if i == 2 else AFFILIATION
        affiliations = r"\\".join(r"\textit{" + tex_inline(line) + "}" for line in lines)
        author_blocks.append(r"\IEEEauthorblockN{" + tex_inline(name) + "}\n"
                             + r"\IEEEauthorblockA{" + affiliations + "}")
    header = header.replace("AUTHORS", "\n\\and\n".join(author_blocks))
    lines = iter(("## Introduction" + body).splitlines())
    output = [header]
    table_index = 0
    for line in lines:
        if line.startswith("## "):
            output.append(r"\section{" + tex_inline(line[3:]) + "}")
        elif line.startswith("### "):
            output.append(r"\subsection{" + tex_inline(line[4:]) + "}")
        elif line == "$$":
            output.append(r"\begin{equation}")
            for math in lines:
                if math == "$$":
                    break
                output.append(math)
            output.append(r"\end{equation}")
        elif line.startswith("~~~"):
            output.extend([r"{\small", r"\begin{verbatim}"])
            for code in lines:
                if code.startswith("~~~"):
                    break
                output.append(code)
            output.extend([r"\end{verbatim}", "}"])
        elif line.startswith("|"):
            rows = [line]
            for row in lines:
                if not row.startswith("|"):
                    if row:
                        raise ValueError("Tables must end with a blank line")
                    break
                rows.append(row)
            output.append(table_tex(rows, table_index))
            table_index += 1
        elif line.startswith("!["):
            caption, name = re.fullmatch(r"!\[(.+)\]\(([^)]+)\)", line).groups()
            width = r"\columnwidth"
            output.extend([r"\begin{figure}[!t]", r"\centering",
                           r"\includegraphics[width=" + width + "]{" + name + ".pdf}",
                           r"\caption{" + tex_inline(caption) + "}", r"\end{figure}"])
        else:
            output.append(tex_inline(line))
    output.extend([r"\bibliographystyle{IEEEtran}", r"\IEEEtriggeratref{8}",
                   r"\begingroup\interlinepenalty=10000", r"\bibliography{references}",
                   r"\endgroup", r"\end{document}", ""])
    (MS / (NAME + ".tex")).write_text("\n".join(output), encoding="utf-8")


def set_columns(section, count):
    columns = section.find(qn("w:cols"))
    if columns is None:
        columns = OxmlElement("w:cols")
        section.append(columns)
    columns.set(qn("w:num"), str(count))
    columns.set(qn("w:space"), "310")


def style_document(path):
    document = Document(path)
    section = document.sections[0]
    section.page_width, section.page_height = Inches(8.5), Inches(11)
    section.top_margin, section.bottom_margin = Inches(0.73), Inches(0.76)
    section.left_margin, section.right_margin = Inches(0.65), Inches(0.65)
    properties = section._sectPr
    abstract_index = next(i for i, p in enumerate(document.paragraphs)
                          if p.style.name == "Heading 1" and p.text.endswith("Abstract"))
    if abstract_index == 0:
        raise ValueError("No author block")
    prior_properties = deepcopy(properties)
    set_columns(prior_properties, 1)
    set_columns(properties, 2)
    for section_props in (prior_properties, properties):
        kind = section_props.find(qn("w:type"))
        if kind is None:
            kind = OxmlElement("w:type")
            section_props.insert(0, kind)
        kind.set(qn("w:val"), "continuous")
    title = document.paragraphs[0]
    for style in document.styles:
        if style.type in (1, 2):
            style.font.name = "Times New Roman"
            style.font.color.rgb = RGBColor(0, 0, 0)
            fonts = style._element.get_or_add_rPr().rFonts
            for theme in ("asciiTheme", "hAnsiTheme", "eastAsiaTheme", "cstheme"):
                fonts.attrib.pop(qn("w:" + theme), None)
    for name, size in {"Normal": 10, "Body Text": 10, "First Paragraph": 10, "Title": 22,
                       "Author": 11, "Subtitle": 10, "Heading 1": 11, "Heading 2": 10,
                       "Caption": 8, "Table Caption": 8, "Bibliography": 8, "Source Code": 8}.items():
        if name not in document.styles:
            continue
        style = document.styles[name]
        style.font.size = Pt(size)
        if style.type == 1:
            style.paragraph_format.space_before = Pt(4 if name.startswith("Heading") else 0)
            style.paragraph_format.space_after = Pt(4)
            style.paragraph_format.line_spacing = 1.03
            if name in {"Caption", "Table Caption"}:
                style.paragraph_format.keep_with_next = name == "Table Caption"
    if "Source Code" in document.styles:
        document.styles["Source Code"].font.name = "Consolas"
        document.styles["Source Code"].paragraph_format.keep_together = True
    if "Bibliography" in document.styles:
        document.styles["Bibliography"].paragraph_format.keep_together = True
    number = 0
    letter = 0
    figure_num = 0
    table_num = 0
    equation_num = 0
    for paragraph in document.paragraphs[abstract_index:]:
        if paragraph.text.startswith("Algorithm 1."):
            paragraph.paragraph_format.keep_with_next = True
        display = paragraph._p.find(qn("m:oMathPara"))
        if display is not None:
            equation_num += 1
            expression = display.find(qn("m:oMath"))
            paragraph._p.remove(display)
            tabs = paragraph.paragraph_format.tab_stops
            tabs.add_tab_stop(Inches(1.72), WD_TAB_ALIGNMENT.CENTER)
            tabs.add_tab_stop(Inches(3.47), WD_TAB_ALIGNMENT.RIGHT)
            paragraph.add_run("\t")
            paragraph._p.append(expression)
            paragraph.add_run(f"\t({equation_num})")
        if paragraph._p.xpath(".//w:drawing"):
            paragraph.alignment = 1
            paragraph.paragraph_format.keep_with_next = True
        if paragraph.style.name == "Heading 1":
            paragraph.alignment = 1
            if paragraph.text not in {"Abstract", "References"}:
                number += 1
                letter = 0
                ordinal = ("I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI")[number - 1]
                paragraph.text = ordinal + ". " + paragraph.text
        elif paragraph.style.name == "Heading 2":
            paragraph.text = chr(ord("A") + letter) + ". " + paragraph.text
            letter += 1
        if paragraph.style.name == "Image Caption":
            figure_num += 1
            paragraph.alignment = 1
            paragraph.paragraph_format.keep_together = True
            paragraph.text = f"Fig. {figure_num}. " + paragraph.text
        if paragraph.style.name == "Table Caption":
            table_num += 1
            roman = ("I", "II", "III", "IV", "V", "VI")[table_num - 1]
            paragraph.alignment = 1
            paragraph.paragraph_format.keep_together = True
            paragraph.text = f"TABLE {roman}\n" + paragraph.text
    for i, table in enumerate(document.tables):
        table.autofit = False
        if len(table.columns) != len(TABLE_WIDTHS[i]):
            raise ValueError(f"Unexpected column count in table {i + 1}")
        for j, fraction in enumerate(TABLE_WIDTHS[i]):
            width = Inches(3.45 * fraction)
            table.columns[j].width = width
            for cell in table.columns[j].cells:
                cell.width = width
                for paragraph in cell.paragraphs:
                    paragraph.paragraph_format.space_after = Pt(2)
                    paragraph.paragraph_format.space_before = Pt(2)
                    for run in paragraph.runs:
                        run.font.size = Pt(8)
        for row in table.rows:
            row._tr.get_or_add_trPr().append(OxmlElement("w:cantSplit"))
        table.rows[0]._tr.get_or_add_trPr().append(OxmlElement("w:tblHeader"))
        previous = table._tbl.getprevious()
        if previous is not None and previous.tag == qn("w:p"):
            previous.get_or_add_pPr().append(OxmlElement("w:keepNext"))
    authors = document.add_table(rows=1, cols=3)
    authors.autofit = False
    authors.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, name in enumerate(AUTHORS):
        column = authors.columns[i]
        column.width = Inches(2.4)
        cell = authors.cell(0, i)
        cell.width = column.width
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.TOP
        paragraph = cell.paragraphs[0]
        paragraph.alignment = 1
        paragraph.paragraph_format.space_after = Pt(1)
        paragraph.paragraph_format.line_spacing = 1.03
        paragraph.add_run(name).font.size = Pt(12)
        paragraph.add_run().add_break()
        lines = (DESIGNATION, *AFFILIATION) if i == 2 else AFFILIATION
        affiliation = paragraph.add_run("\n".join(lines))
        affiliation.italic = True
        affiliation.font.size = Pt(11)
    title.alignment = 1
    title._p.addnext(authors._tbl)
    separator = OxmlElement("w:p")
    separator.append(OxmlElement("w:pPr"))
    separator[0].append(prior_properties)
    authors._tbl.addnext(separator)
    document.core_properties.author = ", ".join(AUTHORS)
    document.core_properties.title = document.paragraphs[0].text
    document.save(path)


def word(text, pandoc, csl):
    title, body = text.split("\n", 1)
    front = f"% {title[2:]}\n"
    body = re.sub(r"!\[(.+)\]\(([^)]+)\)", r"![\1](../figures/\2.png){width=3.43in}", body)
    table_num = iter(TABLE_CAPTIONS)
    body = re.sub(r"(?m)(^[|].+(?:\n[|].+)*)", lambda m: m[0] + f"\n\n: {next(table_num)}", body)
    body = re.sub(r"(?m)^(#{2,3})(?= )", lambda match: match[1][1:], body)
    body = body.replace("# Abstract", "# Abstract {.unnumbered}", 1)
    body += "\n\n# References {.unnumbered}\n"
    path = MS / (NAME + ".docx")
    subprocess.run([str(pandoc), "--from=markdown", "--to=docx", "--standalone", "--citeproc",
                    "--bibliography=references.bib", "--csl=" + str(csl),
                    "-o", str(path)], input=(front + body).encode("utf-8"), cwd=MS, check=True)
    style_document(path)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--pandoc", type=Path, required=True)
    parser.add_argument("--csl", type=Path, required=True)
    args = parser.parse_args()
    text = source_text()
    bibliography(text)
    latex(text)
    word(text, args.pandoc, args.csl.resolve())


if __name__ == "__main__":
    main()
