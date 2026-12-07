# MORPH redesign audit

The live project uses a vanilla browser app, Node HTTP routes, JSON or PostgreSQL storage, and model adapters built on the compatible HTTP API. It supports text, linked sources, several Office formats, OCR, versioned outputs and exports. The active workspace duplicates source intelligence, chat, comparison and job status across several views.

The portable Ollama executable is installed outside PATH. Its loopback API returned the Qwen2.5 1.5B generator and Nomic embedding model. Prior tests verified real inference on specific fixtures. Model quality and coverage remain limited by the hardware and available source excerpts.

The verifier is lexical with explicit-value guards. A valid citation marker alone does not establish claim support. Short assertions, cross-language equivalence, compound claims and nuanced implications require more work. Keyword/embedding retrieval and extraction are page-aware for PDF, while cached vectors and OCR benchmarks cover limited cases.

The redesign first exposes Understand, Verify and Transform around one selected document and reuses the existing ownership and persistence layers. Existing records remain compatible. Existing output scores are historical results and are not rewritten.
