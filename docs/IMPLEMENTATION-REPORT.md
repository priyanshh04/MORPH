# Upgraded MORPH implementation and verification

This report applies to the upgraded Windows MORPH folder. The older archive and its extraction were not used as edit targets.

| Area | Implemented and verified | Limits |
| --- | --- | --- |
| Workspace | Document-first Understand, Verify and Transform with page evidence, comparisons and versioned exports. Desktop and mobile workflows checked in Chrome. | Browser run covers representative tasks. |
| Extraction | Supported text and Office inputs, public links, OCR, extraction warnings, and coordinate-based recovery of strongly aligned numeric PDF tables. Recovered rows are individually citable. | Arbitrary tables, page hierarchies and historical scan accuracy are not guaranteed. |
| Understand | Lexical and optional hybrid search, local Ollama, citation viewer, and constrained deterministic count and table lookup. | Retrieval and entailment are measured on small samples. |
| Verify | Explicit date, amount, restriction, exception and compound-claim checks, including lakh/crore and Devanagari numerals. | Semantic and cross-language equivalence remain heuristic. |
| Transform | Fourteen supported types, live Ollama and built-in modes, edits, review and seven download formats. | The post-fix live holdout took 5m28s for 14 distinct cited drafts on one fixture. |
| Multilingual | Optional translation token guard, script checks for supported Indic model outputs, Hindi retrieval, direct Hindi-source generation, and English-source-to-Hindi generation in both modes. Hindi PDF rendering was checked locally. | Script detection cannot prove language identity or meaning. |
| Storage and model | Local JSON, persisted jobs, optional PostgreSQL and pgvector, keyless local Ollama. | Native PostgreSQL migration, concurrent starts, expired-lease recovery and local staging smoke passed. Managed pgvector and hosted production tests remain open. |

## Evidence and setup

- MORPH_REDESIGN_AUDIT.md and DEVELOPMENT_PROGRESS.md record implementation checkpoints.
- README.md, MODEL_SETUP.md and docs/ARCHITECTURE.md explain local use and architecture.
- docs/CAPSTONE-EVALUATION.md links to the measurements and raw results.
- Tests and labeled cases are under tests. Start with npm.cmd test, npm.cmd run test:http and npm.cmd run test:browser-ocr. Use npm.cmd run benchmark:layout for the PDF checks.

No schema migration is needed for this pass. Existing uploads retain their saved evidence. Re-upload a PDF to apply the improved table parser.

## Follow-up local validation

Real full-page Hindi evaluation is now recorded for three printed and three handwritten pages. The handwritten samples remain unsuitable for unchecked use, and the printed pages have substantial variability. Offline raw traineddata loading and three-column numeric table recovery passed targeted checks. English–Hindi critical values and per-citation traceability receive deterministic validation. The keyless local model remained unreliable at English-to-Hindi generation on the tested case, while its Hindi-source response passed. The optional external translation route passed its synthetic check.
