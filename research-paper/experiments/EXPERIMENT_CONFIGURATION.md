# Experiment configuration

## Recorded runs

The study reconstructs measurements from the versioned MORPH repository. The traceability CSV names source files and one-based record lines where machine-readable records exist. The repository’s capstone and OCR notes supply a small number of explicitly documented measurements whose per-case raw traces were unavailable.

- Development and synthetic holdout fixtures live under project path tests/fixtures. Record-level tests identify answer patterns, required source pages, and expected verification labels.
- The historical local environment used Windows, CPU inference on an Intel Core i7-5500U, and approximately 16 GiB of memory, as documented with the benchmark. This configuration should not be imputed to unspecified runs.
- The configured generation model was qwen2.5:1.5b. The later Ask path used qwen3:1.7b. The configured embedding model was nomic-embed-text. Exact installed model digests, fully controlled warm state, and random seed were unavailable for the historical logs.
- Logged artifact sweep duration sums individual requests in deterministic serial order. The reported streaming time is a single first-visible-text timing.
- German and historical Hindi recognition rows preserve individual page identifiers, times and reported CER/WER. The analysis retains flagged and timed-out pages. The benchmark notes distinguish English line from English printed page probes.

## Fresh deterministic replay

Run from the MORPH project root with the recorded Node version or a compatible one. The built-in benchmark covers its checked-in document cases and excludes general model-only cases by design.

~~~powershell
node tests/ask-conversation-evaluation.js
~~~

The baseline for this replay is the current built-in provider. The JSONL and adjacent JSON record the exact command, timings, and provider. The output is a diagnostic of current behavior and joins no historical live-run denominator.
