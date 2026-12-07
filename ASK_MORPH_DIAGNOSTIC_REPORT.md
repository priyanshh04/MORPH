# Ask MORPH diagnostic report

## Execution path

The Understand panel sends the question and selected document IDs to POST /api/ask. Before this reconstruction, the browser sent recent text as context and a refresh could erase it. The server checked document access and extraction quality, then chose lexical, hybrid, or globally sampled retrieval. The provider used small Ollama prompts, structured response parsing, citation mapping, and a built-in evidence fallback. The browser rendered escaped text and clickable source links. The app buffered full replies.

The two visible failure modes were title-only replies with valid citation markers and summaries that reused source prose or repeated a definition. Citation resolution proved that a source location existed. It did not prove that the response answered the question. Additional losses came from limiting the evidence window, mixing conversation history into summary requests, and local model outputs that could omit a requested part or write in the wrong language.

## Runtime and model

The local Intel Core i7-5500U machine reported 16 GiB total RAM and approximately 2 GiB free during the probe. Ollama reported qwen2.5:1.5b loaded with a 4096-token context and zero VRAM usage. Its installed weights occupied about 0.99 GB. The Nomic embedding model was separately available. No larger model was downloaded or compared, so this report offers no quality claim about larger candidates.

The synthetic probe in docs/evaluation-results/ask-direct-probe.jsonl compared the native Ollama chat endpoint with the application provider's OpenAI-compatible chat endpoint. Both produced 21 September 2026 for the same question and source. The direct call took 3.37 seconds and the app provider took 5.87 seconds with a resolved source marker. These two requests used different prompt envelopes and have no statistical significance. This probe records the direct raw text and provider output. It does not capture the raw response envelope on the application path or time to first token.

## Comparable holdout

The baseline and comparison were made on the existing held-out fixtures using the same installed model. On both runs all five live answer and expected citation-page checks passed. The sum of the five recorded request durations was 58.5 seconds before and 43.3 seconds after. These are single sequential runs and do not demonstrate a repeatable speedup. The comparison was recorded during reconstruction before the final Hindi, numerical guard, and compound changes.

## Conversational diagnostic

The new synthetic fixture is tests/fixtures/ask-conversation.json and the runner is tests/ask-conversation-evaluation.js. The JSONL records contain answer text, selected model, elapsed time, evidence character count, source pages, and simple fixture checks. The logs use only synthetic records and contain no user documents. Keyword and script checks are diagnostic signals. Semantic quality is reviewed separately.

Before-and-after examples

- A deadline question selected a proof-of-residence instruction in the first built-in run. The repaired fallback returned the 21 September deadline from the same document.
- A two-day total previously repeated the individual visit counts. The repaired path calculated 30 visits and cited their source sentence.
- A comparison initially abstained when a general cross-document query retrieved no evidence. The new cross-source path returned the two exact dates with separate source references.
- The first live Hindi and Assamese requests returned English. The later Hindi response used Devanagari and retained the date and counts, but mistranslated the verb “piloted”. The Bengali-script check was insufficient to establish Assamese quality, and the local model failed that gate on the fixture.
- One live summary introduced a claim that visits increased without a baseline. A conservative trend check was added. The underlying semantic entailment limitation remains.

## Reproduction

Run npm.cmd test and npm.cmd run test:http for the regression suites. Run node --env-file=.env tests/ask-conversation-evaluation.js --live for the synthetic live benchmark. Repeat --case=identifier to run a smaller subset. Existing comparable records are ask-holdout-before.jsonl and ask-holdout-after.jsonl. The full synthetic records are ask-conversation-live.jsonl and ask-conversation-final.jsonl. The latter filename predates subsequent targeted fixes. Use ask-targeted-rerun.jsonl for those cases.


## Targeted acceptance after the first conversational benchmark

- The compound rerun returned three requested sections and the stated measurement limitation. Its answer came from both Ollama and built-in evidence.
- The corrected Hindi wording avoided the earlier aviation meaning and preserved the test date and visit counts. Some wording was awkward. Assamese was reported unavailable rather than returning English under an Assamese label.
- The seven-chunk hierarchy probe produced a cited Ollama response. It is a functional test of section calls, synthesis and evidence references, not a broad quality measure.
- The real article thesis passed and was cited. The Darwin example and the initial article summary used explicitly labelled source excerpts. The initial unsupported formula question returned an irrelevant quote, and the Nobel Prize question fabricated a year. After the lookup guard, both returned an evidence-insufficient response with no citations. The initial failure and repaired outputs are retained separately.
- Chrome restored an existing chat after refresh. The HTTP suite passed claim verification, conversation ownership and source checks, previous evidence reuse, and the Hindi FAQ handoff.

The final bounded abstractive retry still fell back on the Slow Hunch article. The built-in excerpts were labelled and cited. This fails the article's abstractive summarization acceptance gate, even though the citation and topic checks passed. The corresponding output is in ask-abstractive-rerun.jsonl. A separate seven-chunk synthetic report did produce an Ollama synthesis.

## Follow-up reconstruction results

- Installed and compared Qwen3 1.7B locally. Its worded Slow Hunch summary resolved three source references. The previous Qwen2.5 1.5B run fell back to copied excerpts. Qwen3 passed all five checks in the unchanged factual Q&A holdout. Results are in ask-qwen3-probe.jsonl and ask-qwen3-holdout.jsonl. This is a small comparison, and the synthetic library summary could still fall back.
- The end-to-end NDJSON probe recorded status, first token, a provisional preview, and a final answer with a resolved citation. The measured first content token was 7.75 seconds in this run. JSON clients retain the existing response contract.
- A Hindi query was translated locally to English and retrieved the deadline at source page 11 of a 12-chunk fixture. The original query remains part of retrieval.
- The offline Assamese fixture preserved the date, counts and marker placement. Its vocabulary still needs independent language review. The initial live Assamese response failed the reliability gate when all report detail was requested.

The targeted Assamese date fallback returned ২১ ছেপ্টেম্বৰ ২০২৬ and cited page 11. This validates the date and source linkage for one case. It does not validate fluency on a full document. The full article and eight-turn memory runs are retained as ask-qwen3-article-rubric.jsonl and ask-qwen3-memory-rubric.jsonl. Those runs exposed remaining semantic weaknesses and informed subsequent routing changes.

The targeted software-development question produced a separate cited source premise and a labelled hypothetical application. The thesis rerun cited a concrete example after the main claim. Earlier rubric responses and targeted rechecks are separate records so later improvements do not overwrite failures.

The final novel-example recheck produced an invented checkout-design scenario and labelled it hypothetical, separately from the cited article premise. Earlier generic prompts abstained. The successful result is saved in ask-novel-example-specific-domain.jsonl. This is a single scenario check.
