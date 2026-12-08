# Research validation gaps

| Gap | What the current evidence supports | What would close the gap |
|---|---|---|
| Answer correctness and citation entailment | Joint fixture checks and selected location traces | A locked test set with two independent reviewers, adjudicated answer and claim-level evidence judgments, and uncertainty intervals |
| Generalization and retrieval effects | Development and synthetic holdout observations with an article diagnostic | Paired lexical, dense, fused, and no-retrieval runs on the same prompts, model, budget and documents |
| Multi-turn reasoning | Targeted replay and recorded memory fixtures | Independent multi-document dialogues with entity shifts, ambiguous referents, revisions, and controlled context lengths |
| Hindi and Assamese language quality | Selected value and source-location preservation | Native-speaker ratings of adequacy and fluency, plus entity, unit, date and citation checks across domains |
| OCR | Small printed and handwritten diagnostics, including a timeout | Preregistered device, script, orientation, scan-quality, and layout strata with aligned ground truth. Hindi OCR results describe historical behavior. |
| Artifact quality | Return, provider, exact body uniqueness, and marker-resolution checks | Blind format-specific judgment of coverage, suitability, harmful omissions and factual support |
| Latency and scalability | Observed local durations on selected configurations | Repeated cold and warm trials, hardware and model revision pinning, and load tests with percentile distributions |
| Operational deployment | Local implementation and storage code inspection | Separate staging validation of managed PostgreSQL, pgvector utilization, failover and concurrency |

The experiments used synthetic fixtures and public material. The research package records benchmark provenance and excludes private operator records. Training data membership and end-user outcomes were outside the study.
