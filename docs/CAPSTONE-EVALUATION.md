# MORPH capstone evaluation

The labeled fixture contains three synthetic sources with seven standalone verification cases and six question cases. Both Q&A backends receive the same lexical evidence. Answer checks use expected text or an abstention pattern. Citation checks require the expected pages and verify that cited excerpts occur in retrieved chunks. The criteria do not prove entailment or penalize extra cited pages. Artifact checks compare exact bodies after removing markers and check that markers resolve to known facts. They do not assess editorial quality or factual correctness of every sentence.

## Results

| Check | Before | After |
| --- | --- | --- |
| Evidence retrieval on five answerable questions | 4/5 | 5/5 |
| Built-in answers and required pages | 3/6 | 6/6 |
| Ollama-configured answers and required pages | 4/6 | 6/6 |
| Standalone verification labels | 6/7 | 6/7 |

The repaired Ollama pipeline used model output for four questions, a deterministic two-source unit total for one, and abstained before inference on the unsupported question. The paraphrased denial of an eligibility exception remained partially supported instead of contradicted.

## Live artifact sweep

On one English notice, Ollama produced 13 of 14 artifact drafts. WhatsApp fell back to the built-in engine in the benchmark. Studio's explicit Model mode would report a failure for that draft. Presentation, Voice Script, Infographic and Detailed Report repeated earlier draft bodies after removing citation markers. All 14 returned drafts mapped their markers to known source facts, including the fallback. The serial sweep took about 351 seconds. The separate Hindi Executive Summary used Devanagari, included the expected date and had citations.

Use npm.cmd run benchmark:capstone for the built-in run, npm.cmd run benchmark:capstone:live for both Q&A strategies and the 14-format live sweep, or npm.cmd run benchmark:capstone:live -- --qa-only for the shorter run. Raw JSONL records are in evaluation-results. These are small diagnostic cases, and the repaired system was evaluated on the same fixture used to find the faults. Full-page OCR, semantic entailment, broader multilingual equivalence and live artifact quality on varied sources still require independent evaluation.

## Targeted artifact and exception rerun

After the baseline, Presentation, Voice Script, Infographic and Detailed Report received format-specific model instructions, evidence prioritization and rendering. WhatsApp was constrained to one short cited message. The Executive Summary was rerun as a comparison. All six outputs came from Ollama, included citations, and had distinct prose after removing headings and citation markers. Total measured generation time was approximately 119 seconds. This rerun used the same English grant notice that exposed the failures.

Standalone Verify now handles an explicit denial of exceptions when the matching subject in the source has an except or unless clause. The failed labeled case now returns Contradicted with source evidence. A unit test checks that an exception about a different subject does not count. This remains a targeted rule.

## Separate holdout evaluation

The first run used three new synthetic documents in evaluation-holdout.json. Both Q&A modes passed 5/5 answer and required-page checks, including abstention and a two-page count that excluded quantities in other units. Initial Verify score was 5/6. The compound statement scored partially supported. Splitting independent clauses with explicit predicates improved the targeted rerun to 6/6, with separate decisions for both clauses.

The 14-format Ollama sweep on the new library notice took 332 seconds. It generated 13/14 directly through Ollama. The SMS duplicated another draft and Detailed Report fell back. After format-specific adjustments, a live rerun produced distinct cited WhatsApp, SMS, and Detailed Report drafts, all from Ollama. The separate live Hindi summary used Devanagari and preserved the labeled date and citations. This is still a single holdout artifact notice and one Hindi generation case.

The synthetic full-page mixed-script PDF matched all six reference text bands in order and had 0% normalized character error. The separate digital layout fixture matched 4/7 bands, with 15.44% normalized character error against the specified row-wise reading order. Both prose columns were present in the expected order. The borderless table came out column-wise and lost its row relationships. Real full-page OCR and general table extraction remain open.

Reproduce the holdout with npm.cmd run benchmark:capstone:live -- --holdout. Run npm.cmd run benchmark:layout for the PDF layout diagnostic. See the raw holdout-live, holdout-artifact-rerun, and layout records under evaluation-results.

## Upgraded extraction and final acceptance runs

The full live Ollama repeat on the holdout notice produced 14 of 14 drafts with source-marker maps in 313.8 seconds. One Press Release repeated an earlier body in that run. After adding a distinct press format and prompt, a separate live Press Release and Executive Summary comparison returned different prose, even after stripping headings and citation markers. Both Q&A modes passed 5/5 and standalone Verify passed 6/6. The final direct Hindi summary passed the new script check and retained its labeled date and citations.

The numeric PDF layout fixture now reconstructs its borderless table and matches 7/7 text bands in order with 0% normalized character error. Asking for the notebook count returned 24 with a citation to the recovered row on page 1. The synthetic mixed-script full-page OCR fixture still matches 6/6 bands with 0% character error.

### Public full-page scans

Three historical printed German scans with reference text were sampled from OCR-D's gt_structure_text corpus, clauren_mimil_1815, pages 0023, 0031 and 0038. Source and license: https://github.com/OCR-D/gt_structure_text . Reference text was read from PAGE XML in region reading order. Tesseract used the frk language pack. Raw scan images and reference texts are not redistributed here.

| Page | Baseline time | Resized time | Resized character error | Resized word error |
| --- | ---: | ---: | ---: | ---: |
| 0023 | 26.1 s | 6.2 s | 57.12% | 91.30% |
| 0031 | 60 s, timeout | 6.6 s | 13.84% | 47.50% |
| 0038 | 24.9 s | 7.0 s | 12.53% | 45.52% |

All three pages received review warnings on the resized run. This is a three-page diagnostic, with different concurrent CPU load between runs. It does not establish a general speedup or Hindi full-page accuracy. The official linked Hindi validation archive returned HTTP 404 during this pass. Real Hindi line crops and synthetic mixed-script full-page evaluation are documented separately.

## Additional Hindi page and multilingual validation

Three real handwritten pages were sampled from the labeled ICDAR 2024 Hindi mirror (train rows 0, 82, and 190). Character error was 78.20%, 100% (timeout and empty extraction), and 72.78%. The other two pages were marked Needs review, so their text is not usable as indexed evidence without correction. Source: https://huggingface.co/datasets/Gaurav20/ICDAR-2024-HWD-Page-Level .

Three Hindi document pages were sampled from NayanaOCRBench Natural (hi rows 1, 5, and 7). The reference consists of title and text_block entries in dataset order. Character error was 71.88%, 5.61%, and 18.79%. This comparison is sensitive to region inclusion and reading order. OCR confidence was 84–85, so confidence did not predict the measured errors. Source: https://huggingface.co/datasets/Cognitive-Lab/NayanaOCRBench_Natural .

New bilingual regression cases recognize equivalent Hindi/English written dates, rupee expressions, percentages, and negation. They reject changed month, changed signed percentage, removed negation, switched citations, and prompt-like text that omits a cited critical value. Direct live Hindi-source generation retained the labeled date. The same local model failed the English-source-to-Hindi fixture. Model mode rejected the invalid reply rather than labeling it Hindi. The separate opt-in external translation test passed the synthetic date, amount, negation and citation checks. These tests cover explicit tokens and cannot establish general semantic equivalence.

The three-column digital PDF fixture matched all 4 expected text bands in row order and recovered one table. Recovery is still limited to strongly aligned numeric layouts. Raw OCR results are saved under evaluation-results.

## English OCR and native database acceptance

The [Tesseract test repository](https://github.com/tesseract-ocr/test/tree/main/testing) supplies the source TIFFs and reference text. The TIFFs were converted to PNG without resizing, then passed through MORPH's upload parser with the English pack. The benchmark normalizes Unicode and whitespace before computing edit distance.

| Fixture | Character error | Word error | Time |
| --- | ---: | ---: | ---: |
| phototest | 0% | 0% | 2.33 s |
| eurotext | 1.94% | 10.61% | 4.36 s |

The current synthetic English PDF fixture matched all six lines. The numeric digital fixtures recovered both tables and supported cited lookups including the row with the quantity and shelf location. Neither the test image sample nor the layout fixtures measure broad production OCR quality.

The subsequent full live holdout is recorded in `evaluation-results/holdout-final-live.jsonl`. All 14 outputs used Ollama and resolved at least one citation. Thirteen normalized bodies were unique, with one Social Media duplicate. The Social Media prompt and output framing were revised. `evaluation-results/social-artifact-recheck.jsonl` records the five distinct live drafts in the targeted rerun. The full sweep occurred before that targeted fix.

Native PostgreSQL 17.12 migrated a legacy JSON record during two concurrent application starts. After the first app stopped, the second reclaimed a seeded expired lease and wrote exactly one artifact. The staging smoke script, pointed at the local PostgreSQL-backed app, passed real Ollama generation, cited multi-source follow-up, approval and PDF export. Lease expiry was seeded to make the test bounded. The portable server did not include the pgvector extension. Managed hosting and its deployment settings remain outside this run.

## Offline English-to-Hindi evaluation

`evaluation-results/local-hindi-live.jsonl` records the five cited clauses and the full English-source-to-Hindi Executive Summary in Fast and Ollama modes. The five isolated clauses preserve the written date, rupee amount, negation, eligibility restriction and numeric percentage. The end-to-end fixture preserves its date, amount and eligibility exclusion, each with a known citation mapping. On the warmed translator the Fast draft took 66.8 seconds and the shorter Ollama draft took 35.7 seconds. The sample checks explicit facts in short texts. Translation quality and latency for full 14-format Hindi batches remain unmeasured.

### Final holdout and report rendering

The final live run in `evaluation-results/holdout-after-social-live.jsonl` returned all 14 draft types through Ollama in 327.6 seconds. Each had a source-marker map and the normalized bodies were distinct on this fixture. Both Q&A modes passed five answer and required-page checks, and Verify passed six checks. Use `--strict` with the benchmark to make a failed criterion produce a nonzero exit code.

The Hindi API smoke exercised upload, queued generation, re-verification, approval and PDF export. The PDF displays a bilingual review label for Hindi claims with English citations. The explicit token checks and resolved source markers support review without assigning a lexical evidence percentage to cross-language claims.
