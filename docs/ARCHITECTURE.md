# MORPH architecture

MORPH is a Windows-first document intelligence application built around Understand, Verify and Transform.

```mermaid
flowchart LR
  Source[Upload, pasted text or public link] --> Extract[Parse or OCR]
  Extract --> Gate[Extraction quality diagnostics]
  Gate --> Evidence[Page chunks and source facts]
  Evidence --> Ask[Understand: retrieve and answer]
  Evidence --> Verify[Verify: source consistency]
  Evidence --> Draft[Transform: generate draft]
  Ask --> Reader[Source and citation viewer]
  Verify --> Reader
  Draft --> Review[Edit and approve exact version]
  Review --> Export[Text, PDF and Office files]
```

## Boundaries

- Browser workspace lives in apps/web. It reads the selected source, invokes authenticated routes and renders extracted pages, cited answers, verification results and versioned drafts.
- apps/api/server.js handles HTTP, authentication, ownership checks, job claiming, and the API workflow. Expensive ingestion and Studio generation use persisted jobs that the browser polls.
- packages/ai contains import parsers, extraction-quality checks, numeric PDF layout recovery, lexical and hybrid retrieval, the Ollama-compatible model client, built-in generation and claim checks. Layout recovery preserves an ambiguous page's original text and warns when candidate rows cannot be associated safely.
- packages/database stores evidence, job state, and artifact versions in a local JSON file by default. PostgreSQL migrates legacy state into ordered record rows. Optional pgvector search runs against cached model embeddings.
- packages/shared implements supported formats, configuration and versioned exports.

## Evidence and review

Sources are selected explicitly and checked for access before retrieval. Model prompts delimit evidence and structured model replies carry source markers. Markers resolve to document and extracted page/chunk metadata. Claim checks are heuristic and are distinct from the model's self-reported confidence. OCR quality indicators reflect extraction diagnostics. Confidence cannot certify transcription accuracy.

Edits create saved versions. Approval belongs to the exact current version. Export validates that approval on the server. External translation is opt-in, and its guard compares numbers and marker counts before saving. Direct multilingual model outputs still need independent semantic evaluation.

## Known operational limits

The default JSON store supports one process and writes whole state snapshots. Production storage and failover should be validated on the intended PostgreSQL installation. PDF layout recovery is intentionally limited to confident two-column numeric tables. Complex layouts, scanned handwriting, paraphrase entailment and multilingual meaning remain evaluation areas. See CAPSTONE-EVALUATION.md and DEVELOPMENT_PROGRESS.md for measured examples and current verification status.
