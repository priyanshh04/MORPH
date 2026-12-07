# MORPH development checkpoint

- [x] Reject empty extraction without manufacturing source text. Focused parser regression passed.
- [~] Artifact generation. Earlier snapshot smoke test generated two English artifacts in one API request. Select-all now computes its target state once. All-format coverage, independent retry and status remain pending.
- [~] Multilingual generation. Translation now commits title and content together. The test suite exercises an offline translation failure with a mocked fetch. Live translation and multilingual verification remain open.
- [ ] Page-aware ingestion, document correction, format support, OCR quality and background processing.
- [ ] Provider stages, LLM generation, structured intelligence, hybrid retrieval and conversational Q&A.
- [ ] Claim verification, citation resolution and conflict analysis.
- [ ] Binary exports, persistent review, artifact history and regeneration.
- [ ] Database migrations, privacy controls, authorization, upload limits and persisted audit.
- [ ] Integrated UI, analytics, deployment validation, benchmarks and capstone documentation.

The working folder has no Git metadata. Existing data was preserved. No database migration was applied.
npm.cmd test passed after the checkpoint changes.

## Page-aware ingestion checkpoint

- [x] New uploads use native PDF page numbers for chunks and keep embedded OCR text on its page. Extracted facts include their owning chunk ID.
- [x] Regression checks verify that a blank second page does not renumber the third page and that the grant fact points to the correct chunk. The full npm test suite passed.
- [~] OCR still uses embedded images. Full-page raster OCR, quality reporting, correction and binary PDF workflow verification are pending.
- [ ] Existing records retain previously stored page metadata. Re-ingestion or migration is pending.

## Review checkpoint

- [~] Review decisions persist on the server with reviewer and version. Export requires approval of the current version. Saving a new version clears approval and recalculates scores.
- Existing outputs without server approval start pending. Existing browser-only approvals are not migrated.
- API and browser source syntax checks and npm test passed. HTTP workflow and concurrent write behavior remain to be validated.

- [x] HTTP smoke test against an isolated copy of the updated API passed. Blank upload returned 422, pending export returned 409, approval unlocked export, editing revoked approval, stale review returned 409, and reapproval exported version 2.
- [~] JSON mutations are now serialized within one server process and use a temporary file plus rename. Invalid JSON surfaces an error. The suite passed after this change. Multi-process JSON writes and PostgreSQL were not tested.

## Artifact batch checkpoint

- [x] Offline suite exercises all 14 artifact templates and checks distinct content and citation presence.
- [~] API isolates failed artifacts in a batch and the Studio exposes individual retries with the original controls. Browser failure injection and durable job status remain pending.
- [~] Generation records the actual output language and translation fallback. Citation map retains original marker numbers and source chunk IDs. Claim-to-citation validation remains pending.

- [~] Verification now checks numeric values and simple negation before scoring word overlap. API citation coverage resolves markers against fact IDs and scores whether the cited fact supports the claim. Regression tests reject altered amounts, negation, and fabricated markers. Semantic entailment and multilingual quality remain pending.

## OCR, export and privacy checkpoint

- [~] PDF extraction rasterizes pages with no selectable text and OCRs their rendered images. Standalone PNG, JPEG and WebP and plain CSV input are accepted. Extraction diagnostics include page counts and OCR confidence when available. Real scan validation and background jobs remain open.
- [x] Markdown, JSON, plain text and HTML export renderers are wired into the browser and API. Unit tests cover content and escaping. Binary office exports remain open.
- [x] External translation requires ALLOW_EXTERNAL_TRANSLATION=true. Tests verify zero outbound requests by default and English fallback when configured translation is offline.

- [x] Source, formatting and translation stages are called explicitly and the same pipeline runs in tests and at startup. Removed the three prototype patches.
- [~] Production rejects the bundled demo accounts, including existing tokens. Officers now see their own records and administrators retain global access. HTTP permission checks remain pending.

## Latest integrated verification

- [x] Clean synthetic PNG OCR picked up the expected date with 95 reported Tesseract confidence. This is one OCR fixture, not a benchmark.
- [x] An isolated HTTP smoke test uploaded a fully scanned PDF, verified OCR text and page 1 provenance, rejected cross-user generation, produced Executive Summary and SMS / Alert, approved an output and downloaded all four supported text export formats.
- [x] Model generation and Q&A resolve markers against allowed evidence and return local fallback for unrecognized markers. The tests use a mocked completion function.
- [~] Hybrid retrieval combines lexical ranking with optional model embeddings and falls back to lexical. Mock tests pass. Persistent embeddings, pgvector, multi-document conversational sessions, and live model validation remain pending.
- [~] Updated Windows setup, endpoint behavior, OCR language packs and privacy configuration. Hosted deployment is unverified.
- [ ] Remaining acceptance work includes XLSX and PPTX ingestion, binary exports, durable jobs, document correction, full artifact history UI, regeneration, relational migrations, advanced comparison, multilingual evaluation, browser tests and production verification.

## Office formats checkpoint

- [x] XLSX imports sheet names, cell addresses and saved values. PPTX imports slide text and available body notes. The suite tests minimal generated packages and source sections.
- [x] DOCX exports are generated as Office packages and round-trip through the DOCX parser in automated tests.
- [~] PDF and PPTX exports, larger Office fixtures and browser download tests remain pending.

- [x] PDF and PPTX export buffers round-trip through the ingestion parsers in automated tests. Browser download and Indic PDF font fixtures remain unverified.
- [~] Version history is exposed in the API and dashboard. Restoration creates a new version. Regeneration creates a separate draft using the original settings. Browser and HTTP coverage remain pending.

## Durable generation and HTTP validation

- [x] HTTP tests use an isolated temporary database and run in CI. They verify owner isolation, source correction, approval, persistent history, and DOCX/PDF/PPTX export round-trips.
- [x] Generation jobs persist per-artifact pending, processing, completed, and failed states. Completed artifacts and job item status commit together. The HTTP suite verifies ownership and completed job state after restart.
- [x] Fixed intermittent Windows EPERM on database file replacement during concurrent polling with bounded retry. Both suites passed and the HTTP suite passed twice consecutively.
- [~] Studio starts and polls background jobs. Reload recovery, distributed lease verification, job retention, and moving OCR to a separate worker remain open.

## End-to-end Windows and multi-source checkpoint

- [x] npm ci installed 98 locked dependencies in a fresh isolated Windows checkout. npm test and npm run test:http passed there.
- [x] A headless Chrome smoke test on that checkout passed registration, paste ingestion, queued generation, review, DOCX download, and opening version history. The browser runner was temporary and is not part of CI.
- [x] Multi-source Ask MORPH accepts bounded follow-up context, and the HTTP suite checks citation presence and cross-user denial.
- [x] The comparison engine reports source-linked candidate conflicts for changed amounts, dates, and simple negation. Unit tests cover all three and unrelated statements.
- [~] Remaining work includes PostgreSQL relational migration and integration verification, persistent embedding indexes, durable OCR jobs, source binary preview, broader multilingual and OCR benchmarking, and hosted deployment validation. No PostgreSQL server, local model executable, or project .env was found in this Windows environment.

## Storage and ingestion checkpoint

- [x] Migration 001 preserves the legacy PostgreSQL state and copies ordered JSON records into keyed rows. Embedded PostgreSQL verified migration and record upserts. A remote pg connection and deployment rollout were not exercised.
- [x] Original files from new eligible uploads can be retrieved with owner authorization. HTTP tests verify denied cross-user access and original bytes.
- [x] Persisted ingestion jobs power Studio PDF and image processing. HTTP tests verify queue success, failed extraction, authorization, and completed state after restart. This pass did not run a scanned PDF through the new queue end to end.
- [~] Hybrid retrieval now caches chunk vectors by endpoint/model in durable storage. Mocked tests cover the cached retrieval path. Search still ranks vectors in-process. pgvector and live model quality benchmarks remain open.

## Quality benchmark

- [x] npm run benchmark runs ten labeled synthetic English claims and one date conflict fixture. Final measured run reported 10/10 support decisions, 10/10 citation decisions, the expected date conflict, and 16.36 ms. Initial run reported 7/10 support and 8/10 citation decisions. Fixed explicit currency/date checks and an unrelated-match escape for direct negations.
- [x] npm test and npm run test:http passed after the verification changes.
- [!] The benchmark is small and English-only. Live provider calls, multilingual OCR/translation benchmarks, remote PostgreSQL, pgvector, and hosted deployment remain unverified.

## PostgreSQL, vector, model and multilingual validation

- [x] The app connected over PostgreSQL wire protocol using its pg driver to a local PGlite socket. Startup migrated a legacy source and the API wrote two new sources without losing the old one. Managed or standalone PostgreSQL deployment remains unverified.
- [x] With the vector extension loaded in embedded PostgreSQL, created the HNSW index, ran cosine search, and excluded an unauthorized but closer vector. This fixture verifies SQL, index creation and candidate filtering. It does not measure whether the planner uses the index for production-sized data.
- [x] The real OpenAI-compatible HTTP client sent generation, embedding and multi-source follow-up requests to a local fixture server and resolved returned citations. The server was deterministic. Responses from an actual inference model remain unverified because no model endpoint was configured.
- [x] The background queue processed a synthetic scanned PDF and preserved page 1 OCR provenance. Synthetic Hindi, mixed English/Hindi, and degraded low-contrast image fixtures each measured 0% character error after whitespace normalization. Rotated fixture initially measured 157.5% and passed with exact text after full-canvas rotation, confidence 94.
- [x] Live external Hindi translation of a synthetic notice preserved the amount, date, currency meaning, and citation marker. Broader translation and OCR quality are still unmeasured.

## Browser recovery and scale checks

- [x] The authenticated Jobs view reloads persisted ingestion and generation state and refreshes finished content. HTTP tests verify the job list is owner-scoped.
- [x] Job claims are fenced by a lease token. A restart regression test reclaims an expired generation job and verifies it does not recreate already completed artifacts. Concurrent PostgreSQL server-instance recovery was not exercised.
- [x] npm run test:browser-ocr passed in Chrome. It creates a synthetic image, submits OCR, reloads during processing, opens the finished source, and verifies that its original file preview opens. Requires installed Chrome and English Tesseract data or download access.
- [x] Embedded pgvector benchmark on 10,000 synthetic 128-dimensional vectors and 20 owner groups. Across 10 top-10 queries, forced HNSW plans appeared in all 10. Recall@10 was 94%. Mean exact query time was 13.54 ms and mean indexed query time was 14.25 ms on this fixture. This run showed no latency improvement.
- [!] Hosted environment, standalone or managed PostgreSQL, live inference, simultaneous recovery across deployed server instances, and real-document multilingual benchmarks remain pending. No deployment or model configuration was available in this workspace.

## External validation runners

- [x] Added npm run test:staging for an explicitly configured staging deployment and dedicated test user. Added npm run benchmark:ocr for a labeled document manifest.
- [x] Both new scripts passed Node syntax validation. The unit and isolated HTTP suites passed.
- [!] No staging URL, PostgreSQL URL, inference endpoint or model API key was configured. The hosted smoke run, multi-instance failover, and a labeled real-world benchmark have not been executed.

- [x] Ran public real-scan benchmark using 12 labeled Hindi and 3 English line crops. Recorded 13.61% mean Hindi character error rate and 36.67% mean word error rate. The three sampled English lines matched exactly. See docs/OCR-BENCHMARK.md for the row IDs and method.
- [!] No authorized hosting target, staging account, or inference endpoint was discoverable. Hosted acceptance and simultaneous multi-instance failover remain open.

## Keyless live model verification

- [x] Installed portable Ollama in the local workspace, pulled Qwen2.5 1.5B and Nomic Embed Text, and configured the live Windows MORPH folder to use CPU-only Ollama at 127.0.0.1:11435.
- [x] The live smoke test passed actual local artifact generation, cited follow-up Q&A and 768-dimensional embeddings without an OpenAI key. The GPU runner crashed on this machine and CPU mode was used. Structured Ollama citations fixed the small model omitting bracketed markers.
- [!] Hosted inference and multi-instance failover remain separate staging checks.

- [x] Studio now defaults to Fast artifact generation and offers Model explicitly. Mode stays with retry and regeneration. Unit and HTTP suites passed. On one English fixture all 14 built-in draft transformations took 68 ms in-process, excluding parsing, storage, browser polling and download.
- [x] Restored Ollama-first Studio generation and added per-artifact progress and partial output rendering. Explicit Model requests report citation/model failures instead of returning template drafts. Unit and HTTP suites passed. No full live Ollama batch was timed in this pass.

## Ollama timeout and Studio repair

- Ollama logs showed repeated timeouts with large prompts. Local requests now send compact evidence and bounded output, with no automatic retry. Ask MORPH shows a persistent pending state and labels cited source excerpts when the local model is busy.
- Studio now uses a two-column desktop layout with a full-width mobile flow and shows all drafts for the active source. Interrupted jobs older than an hour expire after their lease lapses. Previously completed drafts are preserved.
- Live isolated HTTP check with 30 facts generated one cited Executive Summary via Ollama in 18 seconds and answered the deadline question with a citation via Ollama in 7 seconds. Unit, HTTP, and Chrome OCR and Ask MORPH checks passed. Full 14-artifact live timing was not measured.

## Study guide regression

- Fixed truncated structured responses by retaining only complete cited entries from capped Ollama replies. Unknown markers and malformed uncapped responses remain rejected.
- Whole-document prompts such as summarize it sample the selected document across its chunks. The Results and Ask panes label the source, and citation metadata includes its title and page. Code-like review signals no longer flood the Studio sidebar.
- Verified all five previously failing artifact types and a cited summary directly through live Ollama on the stored 34-page Web Technology study guide. Combined time for those six operations was 177 seconds. Unit, HTTP and Chrome layout/OCR/chat suites passed.

- Removed the fabricated deadline from the prompts. Live Ollama validated three distinct cited artifact types and a cited summary on the stored 26-page prompt-engineering source. Public HTTPS import and a cited summary from the imported source passed end to end.

## Evidence-first redesign checkpoint

- [x] Added MORPH_REDESIGN_AUDIT.md, verified the installed loopback Ollama runtime and both local models, and kept existing files and records compatible without a schema migration.
- [x] Replaced dashboard-first navigation with Home, My Documents, Document Workspace, History and Settings. The workspace now exposes Understand, Verify and Transform.
- [x] Added standalone source-consistency checks, an authenticated page/chunk evidence viewer, clickable Ask citations, and a local model availability indicator.
- [x] Automated unit and HTTP tests passed. Chrome verified source preview, OCR, Ask MORPH, Verify and opening the cited evidence. The availability indicator was added after the Chrome run and the later HTTP suite passed.
- [~] This does not complete the entire reconstruction brief. Open work includes extraction quality gates, improved cross-language and numerical verification, stronger atomic claim and entailment checks, provider and storage restructuring, broad artifact-quality acceptance, and reproducible model baselines and ablations.

## Quality-gate and contradiction checkpoint

- [x] New imports detect sparse extraction, heavy replacement characters, missing pages, and low OCR confidence. Severely degraded sources are kept for review and correction but do not index facts or allow Ask, Verify, or Transform. Mixed digital PDFs with readable native text receive warnings for weak embedded OCR rather than automatic rejection.
- [x] Standalone Verify differentiates clear aligned date/value or negation contradictions from unsupported claims and can report conflicting source statements. It remains heuristic and does not resolve nuanced conditions or semantic entailment.
- [x] The opt-in translation stage compares numeric tokens and citation-marker counts, including Devanagari digits. Rejected translations retain their English draft and show a warning. This does not evaluate model-direct multilingual replies or full semantic preservation.
- [x] Unit, HTTP, and Chrome OCR/Ask/Verify regression tests passed. Existing uploaded documents retain their stored quality metadata.

## Labeled capstone evaluation

- [x] Added a reproducible three-source evaluation with baseline and revised results. Hindi lexical retrieval, renewal matching and same-unit totals across two evidence chunks improved built-in Q&A from 3/6 to 6/6 and the Ollama-configured pipeline from 4/6 to 6/6 on the same cases.
- [x] Unit and HTTP suites passed. A Hindi live Executive Summary used Devanagari, included the labeled date and had citations.
- [~] Live artifact sweep generated 13/14 through Ollama. Four model drafts repeated earlier content, WhatsApp fell back, and Verify missed one paraphrased exception. This is a diagnostic evaluation, not a general accuracy estimate.

- [x] Fixed the five failed or repeated artifact cases and the explicit eligibility exception. Live rerun passed all five plus the Executive Summary control, with six distinct cited Ollama outputs on the labeled notice. Unit and HTTP suites passed.

## Visual redesign

- Simplified the welcome screen, tightened workspace navigation, and placed generation settings above results to the right of the source on desktop. On mobile the panels stack and navigation wraps.
- Reworked draft cards around editing and approval. Evidence, history, secondary actions, and downloads now open on demand. Unsaved text stays in memory across tabs and job refreshes, and approval requires saving it first.
- Chrome covers registration, queued OCR, reload, original preview, Ask, Verify, source evidence, draft generation, unsaved-edit persistence across tabs, approval, DOCX download, and the 390 px mobile layout.

- Compare preselects the active source as A and can upload and select source B without replacing A. Chrome tests this workflow and detects the changed deadline.
- A separate synthetic holdout tested all 14 templates, QA and Verify. Fixed the newly found SMS duplication, Detailed Report fallback, and compound claim scoring and verified the targeted cases. Synthetic mixed-script full-page OCR passed. Borderless table reading order and real full-page scans remain open.

## Upgraded version final local check

- [x] Recovered aligned two-column numeric PDF tables and kept each row as citable evidence. The failing table fixture now matches 7/7 bands and the cited notebook count test returns 24.
- [x] Verify distinguishes lakh and crore and recognizes equivalent rupee amounts and Devanagari digits. Direct Ollama generation now checks the requested Indic script.
- [x] Live Ollama returned 14/14 drafts on the holdout. A subsequent targeted Press Release fix resolved the single duplicate on rerun. Direct Hindi summary passed.
- [x] Benchmarked three real historical pages before and after bounded OCR resizing. All three returned text on the resized run and showed review warnings. High error rates remain.
- [x] Updated architecture, local model setup, example environment, research results and the implementation report. The old copy was not touched.
- [~] Broad extraction across arbitrary layouts, real full-page Hindi evaluation, semantic multilingual validation, and production deployment verification remain open.

- [x] Benchmarked real handwritten and printed Hindi pages, fixed local loading of raw traineddata, and recorded errors and OCR warnings. Hindi handwriting accuracy remains insufficient on these samples.
- [x] Extended aligned numeric PDF recovery to three columns in the benchmark. The original two-column and scanned-page fixtures still pass.
- [x] Added bilingual date, amount, percentage, polarity and citation checks. Verified the optional English-to-Hindi translation route on synthetic text. Direct local cross-language inference was rejected for omission of cited source facts. Direct Hindi-source inference passed.

- Hindi OCR is out of the current product scope. The upgraded application's scan pipeline skips the Hindi pack and retains English OCR. Previous Hindi OCR benchmark records remain historical. Selectable Hindi text, Hindi question answering, and generation are separate capabilities.

## Local acceptance on native PostgreSQL and English OCR

- Verify now caps lexical support when a claim removes or changes an explicit condition. Tests cover a matching condition, an omitted condition, and a changed condition.
- PDF recovery recognizes extracted cells in either row order or column order and preserves numeric rows with extra descriptive columns. The three-column fixture returned 54 guides with the full row and page 1 citation.
- Unit, isolated HTTP, Chrome OCR and document layout checks passed. The synthetic English scan had zero normalized character error. Two public English test scans had 0% and 1.94% character error.
- The full Ollama holdout produced 14 cited drafts in 288.7 seconds. Social Media reused another body. After its format fix, it was distinct from four comparison drafts in a targeted live retest. The two Ask modes each passed 5/5, Verify passed 6/6, and a direct Hindi-source summary preserved the expected date.
- Native PostgreSQL 17.12 passed the legacy migration during concurrent startup of two MORPH instances. The surviving instance reclaimed an injected expired worker lease and persisted exactly one output. The local staging smoke runner passed live queued generation, multi-source follow-up and PDF export. The test database lacked pgvector.
- Hosted acceptance and managed PostgreSQL with pgvector still need an authorized deployment target. The conditional Verify rule and table recovery have bounded fixture coverage.

## English-to-Hindi text and Hindi PDF acceptance

- Enabled cached NLLB-200 locally for noncommercial capstone use. The isolated five-line fixture preserved the date, amount, negation, eligibility condition, percentage and citation markers. Fast and live Ollama each produced a cited Hindi Executive Summary from English with the labeled date, amount and eligibility exclusion.
- The sample took 66.8 seconds through Fast and 35.7 seconds through Ollama on a warmed translator. A local PDF render using Windows Nirmala UI was visually checked for Hindi glyphs, date, amount and visible source markers. OCR language scope remains English.

## Final local regression

- The complete post-fix Ollama holdout produced 14 distinct cited artifacts in 327.6 seconds. Both Q&A modes passed 5/5 and Verify passed 6/6. Fast mode also passed the strict holdout.
- Chrome recovered a generation job after a deliberate status-request connection reset. The browser resumes the same persisted job by ID.
- English upload, queued Hindi generation, approval, and PDF export were exercised through the HTTP API. For Hindi claims citing English evidence, the report now identifies the need for bilingual review and leaves lexical percentages unset.
