# Ask MORPH reconstruction tracker

## Implemented and checked

- [x] Captured a live baseline and a direct native Ollama versus application-provider probe with synthetic evidence.
- [x] Added bounded, account-scoped conversation storage. HTTP tests cover restore, source-set binding, rejection of another user's read, and reuse of the previous answer's citations.
- [x] Added Auto, Document, General AI, and Combined analysis modes. The HTTP and model tests check no-document operation and General AI citations. General prompts exclude prior document answers.
- [x] Added selected-document sampling, context-aware follow-up queries, explicit provider and model labels, comparison of two unambiguous deadlines, and a validated paired-count calculation.
- [x] Added automated conversational fixtures and recorded real Ollama outputs, timing, and citation-location checks.

## Implemented with limited validation

- [~] Bounded compound decomposition with renumbered citations. This handles separated subquestions beginning with common task verbs and runs at most four parts. Natural-language decomposition is still limited.
- [~] Hindi offline translation, language script checks, and deterministic checks for cited dates, amounts, percentages and some unsupported trend claims. Hindi semantic quality remains imperfect. Assamese remains unvalidated.
- [x] Chrome verified the browser can restore an answer after refresh. A stop control cancels the in-flight model request. Replies are still delivered as complete messages.
- [~] Bounded summary evidence and model-supported critical and combined analysis. The small model can omit nuance or collapse to extractive evidence. Important factual claims still need human review.

## Remaining acceptance work

- [~] Added bounded section-level synthesis. It selects evidence using local section notes and generated a cited response on a seven-chunk fixture. Long-document coverage and latency still need broader evaluation.
- [ ] Implement and validate cross-language retrieval for larger sources and richer claim-level semantic verification.
- [ ] Add validated semantic completeness checks for mixed-language compound requests and verify revision and follow-up quality on varied documents.
- [x] Chat verification uses the existing verifier for explicit claim requests. Common artifact requests can prefill Transform, with generation requiring the user's click. Both paths passed HTTP tests.
- [~] Added safe rendering for headings, bold and code, plus Copy answer. Tables, full Markdown, edit and regenerate controls, provisional streaming, and time to first token remain open.
- [~] Tested the Slow Hunch thesis, Darwin example, summary, and two unsupported questions. The two unsupported questions initially received an irrelevant citation and a fabricated award year. Both now abstain without citations. The complete article rubric, the complete multi-step memory rubric, and independent multilingual review remain open.
- [ ] Benchmark a stronger compatible model only when enough RAM is free and the user approves the download if required. No larger model was downloaded in this pass.

Next implementation step: run the full article and multi-turn rubrics with sentence-level manual relevance and claim review. Use the result to decide whether to improve local model quality or adapt evidence wording and task prompts.

See ASK_MORPH_DIAGNOSTIC_REPORT.md for the measurements. Reload the upgraded app after restarting its VS Code terminal process to make the server changes active.

## Previous acceptance checkpoint

The local Ask MORPH reconstruction is usable for the verified workflows, with known quality gaps. The Slow Hunch abstractive-summary gate and Assamese gate are still open. Recent conversations are discoverable by account and source. The regression suite checks that the conversation index is private.

## Follow-up changes and acceptance

- [x] Tested and enabled Qwen3 1.7B for Ask MORPH in the local environment. Qwen2.5 remains the artifact model. The Slow Hunch article produced a cited abstractive answer and the existing live holdout passed five checks.
- [x] Added streamed progress, provisional cited rows, first-token measurement and a validated final reply. A native live probe verified event order and citations. Added safe Markdown table rendering and options to edit or regenerate the last question as a separate conversation branch.
- [x] Tested local cross-language retrieval on a synthetic multi-page source. The Hindi query found the correct English deadline passage beyond the first ten chunks.
- [~] Assamese output now uses the existing offline translation model. Date and count equivalence passed an isolated fixture. General semantic fluency and the wider live Assamese acceptance gate remain under review.
- [~] Recorded actual outputs for the Slow Hunch and sequential memory rubrics. Critical analysis, counterargument specificity, and some targets still need independent semantic review. Citation locations alone do not establish support.

- [x] The targeted Assamese fallback returned the 21 September 2026 deadline in Assamese script and cited page 11. Broader Assamese document synthesis still needs semantic review.
- [x] Executed all 15 article questions and all 8 sequential memory questions. The initial rubric exposed weak counterarguments, repeated examples, and shallow software applications. Routing and evidence changes followed, and the raw runs remain in the evaluation folder.
- [x] Added a six-part mixed-language routing test and a regression for dates cited to the wrong passage. The list request reports a shortfall when the model produces fewer items.
- [~] The sample article supports a good abstractive reply, but broader semantic fidelity is still heuristic. An independent language review, high-quality counterargument generation, and full cross-domain evaluation remain open.
