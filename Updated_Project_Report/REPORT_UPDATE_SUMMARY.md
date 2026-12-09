# MORPH IPR-I update summary

The revised report documents MORPH as an implemented and evaluated academic MVP at commit **a076cbea473ce3dd064a29657a87e29721564a29**. The report was built from the submitted Word document. Its original cover was retained, including the mentor designation as printed there, and matched the revised cover pixel for pixel after both were rendered in Microsoft Word.

| Item | Verified result |
|---|---|
| Pagination | 24 A4 pages in Word and PDF, including the cover, preliminary matter and references. |
| Template | Single-column university report structure, one-inch margins, original heading and footer styles, Roman preliminary numbering and Arabic chapter numbering. |
| Navigation | Linked contents and exhibit page references updated in Word and checked against the rendered report. |
| Exhibits | Eight figures, seven editable research tables and four editable, numbered Word equations. |
| Figures | Four original diagrams, two screenshots of the running application with a synthetic source, and two experimental graphs. |
| Preliminaries | Synopsis, keywords, contents and the three requested lists. The old contents mentioned a progress form, but the supplied document contained no form to carry forward. |
| References | Thirteen cited academic records dated 2023–2025, checked against the verified research-paper bibliography. |

## Technical changes

- Replaced outdated proposal language with the implemented Understand, Verify and Transform workflow.
- Expanded Ask MORPH, including intent-specific retrieval, prior citation reuse, bounded conversation history and local model handling.
- Added implementation details for ingestion and OCR diagnostics, heuristic claim checks, multilingual controls, persisted jobs, versioning and export approval.
- Added separate development, holdout, live-model, multilingual and OCR results. The current unit and HTTP integration suites both passed.
- Recorded the final 14-format library sweep of 327.6 seconds and kept the failed recognition, abstention and duplication cases visible.

## Evidence and limitations

The implementation description follows repository source and checked-in benchmark evidence. The [evidence map](REPORT_EVIDENCE_MAP.md) identifies the relevant modules and records by report section. The screenshots show actual application output from a temporary local run of the built-in evidence route. No new live-model benchmarks were represented as having been performed.

The study’s sample sizes, OCR coverage, independent multilingual review, semantic citation support and deployment testing remain limited as documented. The academic text was newly written for this report. No external similarity score was obtained.
