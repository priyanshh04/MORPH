# MORPH

MORPH turns source documents into audience-specific communication artifacts with traceable evidence. The default local engine uses rules and templates. An optional configured model can draft artifacts and answer document questions.

## Run on Windows

From PowerShell in the project folder, using Node.js 22 or later:

```powershell
npm.cmd ci
Copy-Item .env.example .env
npm.cmd test
npm.cmd run test:http
npm.cmd start
```

Open http://localhost:4321 and register a user. Set SEED_DEMO=false to disable the bundled demo accounts. Production always disables them and requires a PostgreSQL database URL and a random JWT secret of at least 32 characters.

## Workflow

1. Upload PDF, DOCX, XLSX, PPTX, PNG, JPEG, WebP, CSV, TXT, or Markdown, or paste text. CSV is read as plain text. Empty extraction returns an error.
2. Inspect the extracted text and extraction status. Open a source and analyze a correction to create a linked derivative. Scanned PDF pages are rendered for OCR when selectable text is absent. Install or cache Tesseract language data if running offline. The app uses English OCR by default. Hindi OCR is disabled. Hindi text can still be pasted or imported from documents with selectable text. Set MORPH_OCR_LANG_PATH to an optional offline language-pack directory.
3. Select one or more of the 14 artifact types, an audience, tone, length, language, and channel. Generation runs as a persisted job with individual artifact status. Failed items can be retried separately during the session.
4. Inspect the output and its evidence. Verification uses heuristic checks for word support, numbers, negation, and citation resolution.
5. Edit and save a new version, then approve it. Export the approved version in Markdown, JSON, plain text, HTML, DOCX, PDF, or PPTX. Set MORPH_PDF_FONT to a font covering the required scripts for non-Latin PDF output. New edits clear approval.
6. Ask questions about multiple selected documents or compare two sources. Version history can restore an older body as a new version. Regeneration creates a separate draft. The local answer engine uses keyword retrieval and source excerpts.

## Optional model and privacy settings

Set USE_OPENAI=true, MODEL_NAME and OPENAI_API_KEY for the default hosted integration. Set MODEL_BASE_URL for a trusted OpenAI-compatible endpoint. Local endpoints without authentication can omit OPENAI_API_KEY. If the model response has no recognized citations or the request fails, generation uses the local engine.

Set EMBEDDING_MODEL to enable hybrid retrieval for document Q&A. The query and a bounded set of authorized chunks are sent to the configured endpoint. External translation of locally generated drafts is disabled unless ALLOW_EXTERNAL_TRANSLATION=true. Enabling it can send generated text to third-party services. Review endpoint and data-handling requirements before enabling either integration.

## Storage and verification status

The default local store is data/db.json and supports one server process. PostgreSQL startup migrates legacy state to transactional record rows and preserves the original table. Existing approval data is stored with each artifact and is scoped to an exact version.

See docs/API.md for endpoints and DEVELOPMENT_PROGRESS.md for measured results, known limits, and the current capstone checklist. New eligible PDF and image uploads enqueue persisted OCR jobs. Original files up to the storage limit can be previewed or downloaded. Native PostgreSQL migration, two-instance recovery with an expired lease, and the local staging smoke passed. Hosted deployment and managed pgvector validation remain open. Windows Chrome passed a browser smoke test for registration, ingestion, background generation, approval, DOCX download, and version history.

Optional Chrome OCR regression: npm.cmd run test:browser-ocr. Install Chrome or set MORPH_BROWSER_PATH to a compatible Chromium executable. Tesseract requires English language data in its cache, a configured language-pack path, or network access to fetch the pack.

For labeled OCR evaluation, run npm.cmd run benchmark:ocr -- path/to/manifest.json. The manifest is a JSON array, for example [{"file":"notice.pdf","reference":"notice-reference.txt","language":"eng"}]. Paths are relative to the manifest. Set MORPH_OCR_LANGS before running. Reported error rates use NFC and whitespace normalization.

## Keyless inference with Ollama

MORPH can run with a local Ollama server and no OpenAI account. Start Ollama, then download qwen2.5:1.5b and nomic-embed-text using ollama pull. Run npm.cmd run start:ollama to use the included profile. Run npm.cmd run test:ollama to verify that generation, follow-up Q&A and embeddings use the live local endpoint. The USE_OPENAI setting selects MORPH's compatible client interface. The profile points that client to loopback and leaves OPENAI_API_KEY empty.

MORPH Studio defaults to Model generation. Artifacts process one at a time, and the batch panel shows status and partial results. A model draft that falls back or has invalid citation markers is reported as failed and can be retried. Fast mode explicitly uses the built-in source engine.

To ask about an article, paste its public HTTPS URL under Trusted Source and select Import link. MORPH imports readable HTML, plain text, and PDFs up to 3 MiB. The imported text becomes the selected source for Ask MORPH and generation. Pages requiring login, browser rendering, or a paywall may not be readable.

## Document Workspace

Understand answers questions about the selected document and opens cited extracted pages. Verify checks a pasted passage against the selected document and shows matching source text. Transform creates drafts with the currently selected controls. These checks are evidence-consistency heuristics, with limited support for implied or cross-language claims.

On the Windows development machine the portable Ollama runtime is outside PATH. Check the configured API with Invoke-RestMethod http://127.0.0.1:11435/api/tags. The Workspace also reports whether that endpoint can find the configured model.
