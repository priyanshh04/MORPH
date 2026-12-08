# MORPH six-page IEEE revision

The capstone paper uses the application and evaluation records at MORPH commit 5607a8508a2c7bb6fb73b8273f8acda318122377. This edition is stored separately from the earlier extended manuscript.

- [Manuscript PDF](manuscript/MORPH_IEEE_Final_6Page.pdf), [editable Word](manuscript/MORPH_IEEE_Final_6Page.docx), [LaTeX](manuscript/MORPH_IEEE_Final_6Page.tex), and [bibliography](manuscript/references.bib)
- [Figures](figures/) in editable SVG, vector PDF and Word-compatible PNG
- [Implementation evidence](evidence/IMPLEMENTATION_EVIDENCE_MATRIX.csv), [result traceability](evidence/EXPERIMENTAL_RESULTS_TRACEABILITY.csv), and [reference verification](evidence/REFERENCE_VERIFICATION_REPORT.md)
- [Originality and citation audit](reports/ORIGINALITY_AND_CITATION_AUDIT.md) and [final verification](reports/FINAL_MANUSCRIPT_VERIFICATION.md)

## Local reproduction

The package includes the extracted measurements, per-page OCR values, recorded deterministic replay and its configuration. That replay was performed for the prior extended manuscript at the same source checkpoint. The six-page revision checks the existing records and makes no claim of new live inference. The CSV source paths beginning with docs refer to the application checkout. Paths beginning with experiments refer to this package.

From this package root, use Python with Matplotlib, python-docx, pypdf and pdfplumber, Pandoc and a TeX distribution providing IEEEtran and BibTeX. The compile uses only local source and assets once these tools are installed.

~~~powershell
python experiments/analyze.py ../.. --no-figures
python experiments/make_figures.py
python experiments/build_manuscript.py --pandoc pandoc --csl experiments/ieee.csl
Push-Location manuscript
latexmk -pdf MORPH_IEEE_Final_6Page.tex
Pop-Location
~~~

Run the renderer audit against the earlier PDF and a PDF proof exported from Word.

~~~powershell
python experiments/audit_revision.py --project ../.. --previous ../manuscript/MORPH_IEEE_Final_Research_Paper.pdf --word-proof path/to/word-proof.pdf
~~~

The [IEEE CSL style](https://github.com/citation-style-language/styles/blob/master/ieee.csl) is included with its original attribution. The reference metadata is packaged for offline rebuilding. Only the optional metadata refresh script requires internet access.
