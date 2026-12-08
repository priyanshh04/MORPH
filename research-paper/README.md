# MORPH research paper

This package documents an independent Galgotias University capstone and its local experiments. The reference application checkpoint is 5607a8508a2c7bb6fb73b8273f8acda318122377.

- The IEEEtran PDF, editable Word file, LaTeX, bibliography, and common manuscript text are in [manuscript](manuscript/).
- The original diagrams and charts are in [figures](figures/), including SVG, vector PDF and Word-compatible PNG assets.
- The [implementation evidence matrix](evidence/IMPLEMENTATION_EVIDENCE_MATRIX.csv) and [experimental traceability matrix](evidence/EXPERIMENTAL_RESULTS_TRACEABILITY.csv) link claims and measurements to the project checkout.
- The [reference verification report](evidence/REFERENCE_VERIFICATION_REPORT.md), [reports](reports/) and [progress tracker](RESEARCH_PROGRESS.md) record validation and remaining research questions.

## Reproduce the outputs

Run from the research-paper root with Python 3, Matplotlib, python-docx, Pandoc and a TeX distribution with IEEEtran and BibTeX. The analysis reads the application’s preserved JSONL and evaluation markdown. Pass the repository checkout explicitly when the paper directory lives elsewhere. The analyzed measurements are included for document-only rebuilds.

~~~powershell
python -m pip install matplotlib python-docx
python experiments/analyze.py ..
python experiments/build_manuscript.py --pandoc pandoc --csl path/to/ieee.csl
Push-Location manuscript
latexmk -pdf MORPH_IEEE_Final_Research_Paper.tex
Pop-Location
~~~

Use the IEEE numeric CSL from the [Citation Style Language repository](https://github.com/citation-style-language/styles/blob/master/ieee.csl). Preserve the manuscript and figures folder relationship when compiling LaTeX. With Tectonic, use its default PDF build in the manuscript folder instead of latexmk. The reference metadata download is optional and requires network access. The research scripts do not require model credentials.

The comparison tables describe recorded runs. The fresh replay uses the built-in provider and an isolated output folder. It does not require a running server. The [experiment configuration](experiments/EXPERIMENT_CONFIGURATION.md) and [experiment register](experiments/EXPERIMENT_REGISTER.csv) record run conditions, objectives, denominators, and limits. The [audit script](experiments/audit_manuscript.py) uses pypdf with the earlier PDF and a rendered Word proof.
