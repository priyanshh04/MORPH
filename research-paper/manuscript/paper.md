# MORPH: Evidence-Grounded Document Intelligence for Local Multilingual Conversation and Transformation

## Abstract

A document assistant can return a plausible answer and still cite an unrelated passage or alter a deadline during rewriting. MORPH is an implemented document-intelligence system that carries source references through conversational question answering, claim review, and audience-specific transformation. Its local deployment combines page-addressable evidence, intent-dependent retrieval, bounded conversation state, source-linked drafting, and conservative checks for selected values. We reconstruct results from versioned local fixtures and recorded inference traces. On six development questions, the built-in evidence path improved from {{dev_pre_builtin_success}}/6 to {{dev_post_builtin_success}}/6 and the Ollama-configured path from {{dev_pre_ollama_success}}/6 to {{dev_post_ollama_success}}/6 under a joint answer and citation check. All three compared chat configurations met the recorded joint criterion on five separate synthetic holdout questions. On one library notice, the final serial sweep returned {{art_final_model}}/14 model-generated artifacts with distinct normalized bodies and resolvable evidence markers in {{art_final_seconds|1}} s. Hindi and Assamese probes preserved selected facts, while unconstrained translation and historical OCR exhibited material errors. The resulting contribution is a reproducible systems case study in evidence handling on commodity hardware. Its measurements establish performance on bounded tasks and leave editorial quality, broad entailment, and multilingual fluency for independent assessment.

**Index Terms:** document intelligence, retrieval-augmented generation, evidence traceability, conversational question answering, multilingual generation, claim verification, local inference.

## Introduction

Organizations routinely turn source material into public explanations, operational briefs, training aids, and internal records. Each transformation can change vocabulary, detail, and structure. Some facts have little tolerance for variation: an application deadline, a payment amount, or the exclusion in an eligibility rule must survive a change of format. The same accountability problem arises in conversation. A helpful sounding answer can reproduce an article’s title, cite a page where its assertion does not appear, or carry an unsupported inference into subsequent turns. Studies of abstractive summarization, answer citation, and atomic factual precision establish that fluency and the presence of citations are insufficient proxies for factual support. [@summa; @alce; @factscore]

Retrieval-augmented generation (RAG) gives a model access to external evidence during inference. This improves access to source material, yet the retrieval method, prompt budget, and choice of source granularity affect what the model actually receives. Evidence placed in longer contexts is not used uniformly, and retrieval benchmarks show that ranking quality varies by domain and task. A source-specific assistant also needs a policy for questions that ask about a whole document, contain references to a prior turn, or assume that an absent event took place. [@rag; @lost; @beir; @rgb]

MORPH, the Multiformat Output and Representation Processing Hub, was developed as an independent academic capstone. Its three operations are Understand, Verify, and Transform. Understand supports conversational reasoning and inspection of indexed evidence. Verify checks a statement against the selected source and reports limited forms of support or disagreement. Transform produces a draft under user-selected output controls and retains its evidence links through editing, review, and export. All three share a document identity and evidence representation. This shared representation allows an operator to inspect a source on its own terms before reusing an extracted fact in another deliverable.

The concrete research contribution is the implemented integration and its documented failure analysis. First, the system keeps the distinction between the content of a source, a generated statement, and the evidence attached to it visible in the data path. Second, it chooses among targeted search, bounded document coverage, prior citations, deterministic exact operations, and local generation based on the request. Third, it replays diagnostic fixtures and retains negative runs alongside repaired ones. The work builds on established retrieval, OCR, and pretrained models, with no new model training or general-purpose entailment algorithm. The resulting evaluation asks what this combination accomplished on its recorded inputs and where its guardrails failed.

The paper uses the current MVP to describe application behavior and earlier checkpoints to report dated experiments. Model configurations, test sets, and response modes vary between records. A repaired rerun on an example that exposed a flaw is evidence that the tested failure was addressed, while a new fixture provides a separate check. We retain these distinctions throughout the results.

## Related Work

### Retrieval and source attribution

Parametric language models can answer from their learned parameters. RAG augments generation with evidence retrieved at inference time. Dense Passage Retrieval trains a dual-encoder retriever, while probabilistic lexical approaches such as BM25 use term occurrence and discrimination. Reciprocal rank fusion combines ranking positions across search methods and makes scores from distinct retrieval branches comparable without requiring calibration. BEIR illustrates the value of testing ranking on heterogeneous collections. MORPH uses a lightweight lexical heuristic and an optional embedding branch, followed by a rank-fusion rule. Nomic supplies the configured embedding model. The lexical score implemented here is not BM25, and the experiments did not estimate the independent impact of turning embedding retrieval on or off. [@rag; @dpr; @bm25; @rrf; @beir; @nomic]

ALCE treats citation correctness and completeness as evaluation problems in their own right. FActScore decomposes longer outputs into checkable facts and evaluates factual precision. These approaches motivate a distinction that is essential in MORPH: resolving a marker to a real source passage is mechanically checkable, while judging that the passage entails the full preceding claim requires stronger evidence. Citation location is therefore part of the evaluation, and editorial and semantic correctness remain separately qualified. RAGAS provides a broader evaluation framework for retrieval and generation. We use local fixtures whose expected dates and pages can be checked independently of model judgment. [@alce; @factscore; @ragas]

### Verification and abstention

FEVER formalizes evidence-supported and refuted claims alongside insufficient information. MultiNLI provides broad-coverage inference annotations and motivates testing beyond surface word overlap. FactCC applies consistency checks to generated summaries, while Maynez and colleagues distinguish factual behavior from fluency in abstraction. MORPH uses the same practical distinction between some opposing evidence and absence of evidence. It uses explicit comparison rules and lexical alignment rather than a learned inference classifier. An explanation can therefore be related to a passage while retaining a partial or unresolved status. [@fever; @nli; @factcc; @summa]

SQuAD 2.0 shows that a question can appear answerable in form while lacking support in its passage. Retrieval-augmented benchmark work similarly tests robustness to missing or noisy evidence. Self-RAG introduces a learned self-reflection mechanism for retrieval and generation. MORPH does not implement that trained mechanism. Its application-level controls can abstain when the retrieval result does not establish an award or equation and can reject a date that appears outside the cited passage. This improves inspectability of selected failures at the cost of rejecting some questions whose evidence is distant or phrased differently. [@squad2; @rgb; @selfrag]

### Conversation and language

CANARD casts context-dependent question answering as rewriting the user’s question to stand on its own. QReCC addresses rewriting and retrieval in an open-domain conversational task. MORPH uses lighter context reconstruction and can reuse the evidence from an earlier answer directly. This is useful for a revision such as shortening a prior answer. The system does not learn a resolver for independent coreference or long-range conversational memory. Long-context findings also caution that adding whole histories indiscriminately can obscure the very passages that are needed. [@canard; @qrecc; @lost]

TyDi QA evaluates information-seeking questions in typologically diverse languages, and MIRACL provides multilingual retrieval evaluation. NLLB advances translation across many languages, while IndicTrans2 covers the scheduled languages of India. MORPH uses a cached NLLB checkpoint, and its limited cross-language retrieval probe uses query translation over an English source. IndicTrans2 is relevant prior work and was not part of the deployed inference path evaluated in this manuscript. Differences between languages, scripts, units, and regional terminology motivate checking factual preservation after translation. A script match is evidence about the writing system, while idiomatic adequacy and preservation of implication need separate evaluation. [@tydi; @miracl; @nllb; @indic]

### Document understanding and local inference

LayoutLM uses spatial layout in document representations. DocVQA studies answering questions about document images, and Donut demonstrates an OCR-free document-understanding approach. MORPH’s deployed ingestion path instead extracts text with conventional parsers, retains page locations, and uses OCR when required. Tesseract is an implementation dependency and provides a reference point for recognition quality. Targeted recovery of aligned numeric rows handles one digital layout failure mode, but this is not a general visual document model. Document layout therefore affects subsequent reasoning even when the model itself consumes text. [@layoutlm; @docvqa; @donut; @tesseract]

The Qwen2.5 and Qwen3 technical reports describe the pretrained model families used locally. Their published evaluations belong to those model studies. The present experiments concern specific quantized profiles, application prompts, token limits, source material, and local resource conditions. We preserve fixture identity and evaluation criteria alongside the results, following the motivation of dataset documentation to make intended uses and limitations explicit. [@qwen25; @qwen3; @datasheets]

### Position of the present work

| Prior direction | Comparison to MORPH |
|---|---|
| Dense, lexical, and fused ranking | Uses off-the-shelf retrieval ideas with an optional embedding path and recorded source positions. |
| Evidence-aware answer evaluation | Separates marker resolution and fixture checks from semantic support. |
| Conversational rewriting | Uses recent turns and previous citations to bound evidence selection. |
| Translation and document vision | Uses offline translation and page-oriented extraction, with separate recognition diagnostics. |
| Reviewable drafting | Shares source identifiers between dialogue, verification, versioned drafts, and export. |

The research gap addressed here is a systems-integration and evidence-accounting gap in this particular resource-constrained workflow. Related techniques already cover retrieval, multilingual reasoning, citation quality, and document understanding. Their presence elsewhere does not, by itself, specify how a citation from a chat turn should survive a revision or how an artifact should retain its review state after an edit. MORPH implements these connections and records where the connection remains insufficient for a semantic judgment.

## Problem Formulation and Research Objectives

Consider source documents indexed by $i$, each with extracted text and page positions. An interaction consists of a question or document operation, an authorized source set, and an optional conversation history. A transformation adds target format, audience, tone, length, language, and channel. The system returns response text and an optional evidence map. Whether a claim appears in the response, which evidence unit it points to, and whether the claim passes the available checks are different outcomes. A source-grounded answer can be incomplete even when all its citations are valid. A concise answer with a correct abstention can carry no citations at all.

Three research questions organize the evaluation. **RQ1** asks which scoped question-answering and claim-checking behaviors can be demonstrated on the recorded fixtures. **RQ2** asks whether original source references are still resolvable when a draft is transformed into multiple formats or translated. **RQ3** asks how ingestion quality, local model selection, and resource constraints limit these results. The objectives are to measure reproducible engineering behavior and to identify cases where the architecture needs a stronger evidence or language check. No hypothesis of universal superiority is tested.

The expected evidence differs across modes. Document questions require source support or an explicit declaration of insufficiency. General AI uses model knowledge and has no document evidence map. Combined analysis may contain a source premise plus an interpretation or hypothetical application. In this last mode, the citation supports the premise, and the application is presented as illustrative. A statement such as a proposed use for software teams is useful even if the original article does not mention that scenario, provided the reader can see the difference.

## System Architecture

![Implemented evidence flow. Ingestion produces an addressable source record. The three workspaces use that record for distinct operations.](architecture)

### Ingestion and evidence construction

The server accepts supported documents, pasted text, and a bounded public-link import. Parsers extract native text where possible. Image and eligible PDF inputs can enter a persisted OCR job, allowing processing to continue after a browser reload. The active scan configuration excludes Hindi OCR. Earlier historical Hindi recognition experiments remain in the evaluation material, while selectable Hindi text and Hindi translation are independent paths. This distinction matters because a user can successfully generate a Hindi response from a text-native English document even when the installed scan configuration is English-only.

The extraction-quality stage records sparse text, missing pages, replacement characters, and OCR confidence where available. This stage can flag an input for review or prevent evidence-dependent work when correction is required. Existing evidence records reflect the quality rules active at ingestion. The system preserves the original when available under configured storage constraints, which lets an operator compare extraction against the file. A gap in a scanned source can appear to downstream retrieval as an absent fact, so the quality policy must be visible before the user interprets an abstention as a claim about the original.

For native PDFs, a targeted recovery step identifies strongly aligned numeric tables and reconstructs row order from the positioned text. A numeric row becomes an individually retrievable unit. This preserves associations such as an item and its count on the same row. OCR does not reconstruct every table, and the implementation does not claim document-wide layout equivalence. The layout fixture deliberately measures row order and answerability separately from visual resemblance.

### Stored evidence and processing

A chunk carries a document identifier, a chunk identifier, a page, an ordering index, a section label, and text. Page-preserving segmentation generally combines complete sentences until the approximate chunk budget is reached. A long single sentence or a specially recognized row can differ from this budget. Facts and entities provide secondary indexing structures, while pages and chunks remain the evidence locations shown to the user. These distinctions prevent a fact index or a generated digest from being confused with the authoritative source.

The local deployment uses a JSON store for single-process operation. An optional PostgreSQL store supports record migration and transaction-based updates. Persistent generation or ingestion work has progress and lease metadata. The local PostgreSQL acceptance case used an injected expired lease on a short fixture, so it demonstrates a bounded recovery behavior and does not establish throughput or fault tolerance at deployment scale. Optional vector search can use pgvector when configured. The article’s main application experiments were local and do not establish a managed vector database benchmark.

### Artifact lifecycle

A transformation request specifies evidence scope and output controls. Model generation is queued by artifact and can report partial completion. At generation time the output carries its provider and citation map. The app persists differentiated artifact versions and handles edits as new versions. The review state is scoped to the selected version, so an earlier approval does not silently validate changed content. Supported exports include Markdown, JSON, plain text, HTML, Word, PDF, and PowerPoint. These exports carry the artifact content and appropriate provenance or review information. Rendering quality can depend on local fonts, which was material to the Hindi PDF probe.

The distinction between completion and correctness is operationally important. A job can complete while one requested artifact failed, fell back to the built-in evidence path, or offered a repeated normalized body. A successful export proves that a file was produced. It does not establish that the underlying artifact is sufficiently accurate, readable, or approved for an external publication channel.

## Intent-Aware Conversational Document Intelligence

![Conversation path from an authorized request to evidence selection, inference, and a final source-linked response.](conversation)

### Task planning and conversation state

Ask MORPH stores conversation turns under an account and the authorized source identifiers. Recent turns can reconstruct conversational references, while past citations can guide a request to inspect evidence or revise an earlier answer. A source set change is not silently applied to an existing thread. Editing or regenerating the last question creates a separate branch and leaves the original turns available. Current storage retains at most 40 turns in a conversation. Only a bounded subset is supplied to the local model or used as query context.

The planner distinguishes targeted factual questions, definitions, thesis questions, summaries, comparisons, revision requests, and selected compound or analytical operations. Lightweight lexical cues control the route. This avoids a separate classification model call on straightforward turns and keeps the routing logic inspectable. It also means that rare paraphrases may be missed. If the operator chooses a mode explicitly, the system uses that mode instead of the Auto selection. The browser identifies a configured model, offline translation, or the built-in evidence path. Available evidence and the requested mode determine whether an answer uses original source excerpts or illustrative reasoning.

The following pseudocode abstracts the implemented routing operations. The short-circuit branches are especially important because a date comparison or numeric table lookup does not benefit from an otherwise plausible generated paraphrase.

**Algorithm 1. Intent-aware evidence routing**

~~~
authorize the conversation and selected sources
infer mode, language, and task from the question
if General AI:
    use only general-mode history
else if the user requests previous evidence:
    return available authorized source references
else:
    choose scoped retrieval or sampled coverage
    reuse cited chunks for supported revisions
    use exact arithmetic or table rules when valid
    otherwise draft from bounded source context
resolve markers and check selected facts
return final answer, labelled fallback, or abstention
~~~

For a direct question about a deadline, a shared embedding direction or lexical match can prioritize a local evidence region. A whole-document summary asks for coverage of topic, example, and conclusion. For short documents, all selected chunks can enter context selection, within the adapter’s limits. For longer documents, sampled sections can generate intermediate notes that help select the original excerpts used for final synthesis. Section notes are derived text and never become source citations. This design handles an information-coverage difference that a single fixed top-$k$ policy cannot resolve on its own.

### Context, model profiles, and preview

The implementation can assign a distinct Ask model without changing the artifact profile. The final local setup uses Qwen3 1.7B for chat and Qwen2.5 1.5B for artifact generation. Earlier Ask runs used Qwen2.5. Ollama serves pretrained quantized models on the local machine. The compatible interface uses bounded prompts and output lengths. Chat disables model thinking for the selected Qwen3 profile and does not send reasoning traces to the browser. The system’s memory constraints come from both the available context and execution resources. A large model advertised to handle more tokens does not eliminate the need to choose evidence or bound calls. [@qwen3; @qwen25; @lost]

The browser can request incremental NDJSON responses. Status and first-content-token timing may arrive before the full response. Complete provisional rows are visibly labelled as draft material. The final event carries the parsed response with resolved citations and known limitations. The server cancels an active model request when the client disconnects. This separation allows responsive display without presenting unchecked partial output as a completed answer. A direct fallback or a pre-inference abstention has no model token latency, and a measured first-token event excludes retrieval before the model call.

## Retrieval, Claim Review, and Citation Checks

### Retrieval and context selection

Write $C_i$ for the ordered chunks of document $i$, and let a chunk be represented by

$$
c=(d,j,p,h,t),
$$

where $d$ is the document identifier, $j$ is the persistent chunk identifier, $p$ is its page, $h$ is the section label, and $t$ is its text. The tuple is a description of fields already stored by the application. Chunk position is used in document coverage and tie-breaking, while the stable identifiers are used to resolve evidence.

The default lexical retriever uses token matches and boosts for known question types, including dates, amounts, and other characteristic evidence. The optional semantic branch embeds a bounded set of chunks and ranks candidates by cosine similarity, or searches an optional vector index. For ranked branches $B$, the application’s fusion score is

$$
S(c)=\sum_{b\in B:\,c\in b}\frac{1}{60+r_b(c)}.
$$

Here $r_b(c)$ is the one-based position of $c$ in branch $b$. The constant 60 and one-based rank are taken directly from the fusion implementation. A chunk contributes only when a branch returns it. An embedding failure returns the lexical candidates, and hybrid retrieval is not necessarily invoked on every local request. If cosine ranking is applied to $m$ available vectors of dimension $d_e$, similarity calculation takes $O(md_e)$ arithmetic operations before ranking. This is a descriptive bound for ranking already computed vectors. It excludes embedding model cost, indexing, I/O, and token generation. [@rrf; @dpr; @nomic]

Targeted retrieval emphasizes relevant local passages, while the global path samples document position and may map over bounded sections. A follow-up can concatenate the current request with a relevant prior question and answer fragment. A revision can reuse earlier cited chunks instead of rerunning a broad search. These are materially different context policies. In particular, a question about the author’s central argument may use the conclusion even if the question contains too few of the article’s subject terms to rank its final page highly under exact matching.

### Claim-level rules

The review engine segments candidate text on line and sentence boundaries and splits certain compound statements with explicit predicates. It compares normalized terms, selected dates and quantities, and negation cues. A compact representation of the principal lexical support calculation is

$$
L(a,e)=\frac{|W(a)\cap W(e)|}{|W(a)|}, \qquad |W(a)|>0.
$$

Here $a$ is a candidate claim, $e$ is a source fact, and $W$ is the implementation’s set of lowercased word tokens after filtering. The denominator is the number of claim tokens. This asymmetric score measures recovery of the claim vocabulary in one candidate. It is capped at 0.5 for a detected difference in explicit conditions and the candidate is skipped for incompatible recognized values or polarity. The original implementation returns zero for an empty term set. It selects the best admissible evidence fact. The artifact reviewer uses thresholds of 0.60 and 0.22 for supported and partial labels. The standalone mode additionally identifies certain contradictions by comparing normalized comparable predicates and looking for inconsistent values, polarity, or aligned exceptions.

For generated artifacts, let $N$ be the number of evaluated claims, $N_s$ the supported count and $N_p$ the partial count. The UI’s same-script score, before rounding, is

$$
F_{\rm display}=100\frac{N_s+\tfrac12N_p}{N},\qquad N>0.
$$

The implemented empty-claim result is zero. This is a heuristic display score, separate from the exact label checks reported later. If a dominant-script comparison determines that relevant cited facts and the claim require bilingual review, the display omits its lexical score and citation coverage percentage. A high lexical score can coexist with a reversed relation, an unrecognized condition, or a numerical expression that falls outside the parser’s patterns.

**Algorithm 2. Source-grounded checking and attribution**

~~~
split the output into candidate claims
for each claim:
    resolve its marked source identifiers
    normalize recognized values and polarity
    rank admissible evidence by lexical overlap
    check supported contradictions where applicable
    mark cross-script claims for bilingual review
return claim labels, locations and eligible scores
~~~

### What a resolved citation establishes

The response parser accepts only recognized source markers in the selected evidence map. Resolution returns identifiers, page and section information, and an excerpt that can be inspected. Some chat paths check selected critical values against the associated cited passage rather than all retrieved passages together. The application can also abstain when an award or equation requested in a question does not have a plausible anchor in the available context. This guard rejects certain false premises, but absence in the context is not proof that a fact is absent from all pages, much less from the outside world.

The evidence viewer and verifier are complementary. The evidence viewer answers where a statement came from. The verifier tests several relationships between claim and source. Neither can prove that the source itself is accurate, that the extraction is complete, or that a statement interpreted in a different domain remains valid. This is especially important for combined-mode answers, where a hypothetical situation can be sound as an illustration even though it cannot be found in the cited passage.

## Multilingual and Multiformat Processing

### Cross-language evidence

The application consults the requested language and script cues to choose a bounded retrieval expansion. Where scripts differ and the local translator is available, it can translate a query and retain the original alongside the translation. The retrieval results still refer to the original chunks. This design reduces the risk that the translated search text becomes a citation or that a translation error silently rewrites the original question. It does not implement a fully multilingual embedding benchmark. Its advantage was tested on an English target document and a Hindi query, with validation based on the retrieved page.

For Hindi and targeted Assamese response paths, the application can use a cached NLLB model on CPU. The translation branch can preserve source markers outside the text sent to the translator. It then compares signatures built from the markers, recognized values, and selected polarity or restriction cues. In notation, let $x$ and $\hat{x}$ be the draft and its translation. Let $g_j(x)$ denote the signature for the passage attached to marker $j$. The intended test is that the collection of recognized signatures agrees before and after translation:

$$
\{(j,g_j(x))\}_{\rm multiset}
=\{(j,g_j(\hat{x}))\}_{\rm multiset}.
$$

This equation summarizes the implemented marker-associated signature comparison. It does not assert that every semantic element has a normalized representation. Plurality, register, idiomatic meaning, and a changed technical term can escape the checks. A known failure translated the verb describing a pilot program into an aviation sense. Script and value checks alone did not reveal that error. A later wording adjustment avoided that sense in the targeted rerun while some wording remained awkward. NLLB’s published multilingual performance and model distribution are attributed to its authors and maintainers, and the demo uses the licensed ONNX weights under their non-commercial terms. [@nllb; @nllbmodel]

### Evidence-linked generation

The 14 implemented types are Citizen Simplifier, Officer Brief, Executive Summary, FAQ Generator, WhatsApp Generator, Social Media Generator, Presentation Generator, Voice Script, Press Release, SMS / Alert, Infographic Content, Detailed Report, Key Facts / Statistics, and Action Checklist. The model route uses different instructions and framing for these formats. They share retrieval, marker parsing, storage, and export machinery. This design gives forms such as a briefing and a short alert separate output expectations without duplicating evidence identity.

Controlled output is a usability feature, yet a requested format can still collapse into the same prose as another format. The older runs showed repeated bodies after marker removal. Subsequent prompt and rendering changes addressed particular duplicate formats. A final full sweep provides the appropriate denominator for the recorded 14-format result. Targeted successful reruns help diagnose changes and are not substituted into old full runs. All result interpretation preserves that difference.

The retention of source markers during generation is checked separately from whether the body is useful for its stated audience. A structured presentation can render as a valid export while still failing to capture editorial priorities. Approval remains an explicit operator step, and this work includes no independent assessment of publication readiness for the generated texts.

## Experimental Methodology

### Design and datasets

This is a retrospective systems evaluation built from actual local runs. The implementation and evidence matrix links claims to source functions, fixtures, and recorded results. We aggregate original records without substituting missing observations. The earlier development fixtures were used to find and repair errors. The separate holdout included a library notice, additional sources for comparison and counting, and a Hindi source question. Later conversational probes add a synthetic multi-document fixture and one previously discussed public article. The data sources vary in difficulty and cannot be pooled as if they were exchangeable random samples. [@datasheets; @slowhunch]

| Evaluation | Material and count | Primary check |
|---|---|---|
| Development Q&A | 6 questions | Pattern and required-page/quote agreement |
| Separate Q&A holdout | 5 questions | Same joint checks |
| Standalone Verify | 7 development and 6 holdout cases | Exact label agreement |
| Conversation rubric | 15 article prompts and 8 linked turns | Provider, evidence location and qualitative inspection |
| Transformation | 14 formats per sweep on one notice | Returned, model route, distinct body, marker mapping |
| Recognition | Synthetic sheets, line crops and printed or handwritten pages | Normalized CER, WER and review indications |
| Multilingual response | Targeted Hindi and Assamese fixtures | Script, recognized values and citation links |

For source-grounded Q&A a fixture specifies an expected answer pattern and required page set. A correct result passes both the pattern and citation checks. Citations are checked for excerpt-to-chunk compatibility and required pages. For some questions the expected outcome is abstention, with no required page. When reporting retrieval coverage, answerable questions with specified pages supply the denominator. For model-labelled runs, arithmetic or abstention can still be executed by a built-in path. These counts therefore describe a configured application route rather than model-only accuracy.

In standalone Verify, the expected label must match the output. Compound inputs can require an ordered set of labels. The labels are fixture expectations for statements with known premises. They do not score all claims in an unconstrained generated document. Likewise, the real article and sequential memory runs provide qualitative and trace checks. A response labelled as a model output with real citations can still lack relevance or contain a factual fabrication. We report representative errors to demonstrate this gap.

### Recognition measurements

The OCR repository measurements use normalized text before computing edit distance. Let $\mathrm{ED}$ denote Levenshtein distance and let $r$ and $p$ denote reference and prediction. At character or word granularity, normalized error is

$$
E(r,p)=\frac{\mathrm{ED}(r,p)}{|r|}.
$$

Here the units in $r$ distinguish CER from WER. Unicode normalization and whitespace normalization precede segmentation. In general, insertion-heavy predictions can exceed 100 percent error. An empty result on a valid nonempty reference yields 100 percent error, as in the recorded timeouts. Historical line-crop results are means over lines. The page probes are reported individually, which avoids combining incompatible reading order policies or giving a small line the same interpretation as a full page. [@ocrd; @nayana; @lines; @hwd; @tessrepo]

### Configurations, latency, and comparability

The recorded workstation had an Intel Core i7-5500U and 16 GiB of total RAM by the runtime probe. At the time of one direct comparison approximately 2 GiB was free. The recorded Ollama runs used CPU inference on Windows. The chat and artifact model names are reported by the actual probes, and no third-party paid model was evaluated. Optional embedding and PostgreSQL paths are implementation features. We do not treat every fixture as an embedding-on or PostgreSQL-backed experiment unless the record confirms it.

Comparisons are restricted to shared questions, related fixtures, and clearly identified checkpoints. Per-question wall time is the recorded duration around the provider call in the corresponding benchmark. Summed per-case times are useful workload descriptors and are not statistical means across repeated sessions. The streaming probe reports time to first content token at the adapter, and it is a single observation. Cache state, background CPU load, and local model initialization affect both latency and OCR performance.

## Results and Comparative Analysis

### Questions, abstention, and claim labels

| Configuration | Built-in joint | Ollama-configured joint | Verify |
|---|---:|---:|---:|
| Development before repairs | {{dev_pre_builtin_success}}/6 | {{dev_pre_ollama_success}}/6 | {{dev_pre_verify}}/7 |
| Development after repairs | {{dev_post_builtin_success}}/6 | {{dev_post_ollama_success}}/6 | {{dev_post_verify}}/7 |
| Separate holdout, initial | {{hold_initial_builtin_success}}/5 | {{hold_initial_ollama_success}}/5 | {{hold_initial_verify}}/6 |
| Ask reconstruction baseline | {{ask_before_builtin_success}}/5 | {{ask_before_ollama_success}}/5 | {{ask_before_verify}}/6 |
| Ask reconstruction, Qwen2.5 | {{ask_after_builtin_success}}/5 | {{ask_after_ollama_success}}/5 | {{ask_after_verify}}/6 |
| Ask reconstruction, Qwen3 | {{ask_qwen3_builtin_success}}/5 | {{ask_qwen3_ollama_success}}/5 | {{ask_qwen3_verify}}/6 |

The development retrieval check increased from {{dev_pre_builtin_retrieval}}/5 answerable cases to {{dev_post_builtin_retrieval}}/5. Over all six questions, the joint score rose by three cases for the built-in route and two for the configured model route. This is evidence of repairs on a diagnostic set. Similar tasks were selected during development, and the increase should not be interpreted as an independent generalization estimate. On the separate five-question holdout the joint metric was already saturated in the initial run, so the later model or routing changes have no separation on that metric.

Verify presents a different picture. Six of seven development labels matched, with a weakness around a paraphrased eligibility exception. A targeted rule subsequently handled the explicitly aligned exception case. On the separate holdout, a compound statement first received a partially supported response. Splitting independently phrased predicates led to the two expected decisions in the later checkpoint. This targeted repair explains the change from {{hold_initial_verify}}/6 to {{ask_qwen3_verify}}/6. It does not demonstrate that arbitrary compound natural-language claims break down correctly.

A paired exact-count case used source rows from different pages and excluded other units. A standalone date and eligibility check retained the required evidence pages. The article provided a useful contrast because two false-premise questions appeared answerable from the form of the request. The formula question first received an irrelevant passage. The Nobel Prize question resulted in a fabricated year even though the source does not mention the award. The repaired rerun abstained on both and cited neither. This is a narrow, recorded stress test of unsupported lookup targets. It does not establish a complete open-world verification policy.

### Conversation, synthesis, and local responsiveness

A fresh deterministic replay exercised the checked-in conversation fixture with the current built-in provider. The joint answer-pattern and location check passed on {{replay_success}} of {{replay_fixture_count}} eligible cases. The limitations, Hindi, and Assamese prompts missed their expected answer patterns. The script accepted location checks on all eligible cases, but its predicate also accepts an empty citation list when no page is required. This replay provides a direct diagnostic of the baseline and uses a different case set from the five-question model comparison.

On the real article rubric, {{article_model}} of {{article_prompts}} replies were recorded as configured-model outputs. {{article_valid_locations}} replies had references that resolved to known pages and chunks, and {{article_no_cites}} had no citations. In the sequential conversation, {{memory_model}} of {{memory_prompts}} replies came from the configured model and {{memory_valid_locations}} had valid observed citation locations. These counts are descriptions of the logs, not semantic pass counts. The article described insight as accumulating over time, which made it useful for distinguishing a definition, the role of Darwin’s example, and a thesis or summary request. [@slowhunch]

One earlier summary response relied on copied excerpts and repeated the same general concept in different lines. The stronger live chat profile produced a coherent article summary using its own phrasing with three references on the imported page. An earlier reply to a question about Darwin’s example reproduced the article title. In a later response the model explained how the example illustrates observation followed by delayed interpretation. The latest application probes kept a cited source premise separate from a fictional checkout-design scenario. These are representative fixes and qualitative observations. The memory rubric still exposed repeated examples and superficial counterarguments on initial passes, and several later repairs have only targeted validation.

Outside the target article, the synthetic library case remained uneven. An early synthesis inferred an increase in visits from two bare counts, which did not establish a baseline trend. The revised validator rejects some such assertions when the cited text lacks an explicit trend. A compound prompt initially omitted the requirement to identify a measurement limitation. A targeted rerun produced three labelled parts and correctly stated that satisfaction was not measured. Neither result establishes completeness across arbitrary compound instructions or style constraints.

The sums of the same five recorded live Q&A durations were {{ask_before_ollama_seconds|1}} s before reconstruction, {{ask_after_ollama_seconds|1}} s in the revised Qwen2.5 run, and {{ask_qwen3_ollama_seconds|1}} s in the Qwen3 run. The single direct-versus-provider probe recorded {{direct_ms|s}} s and {{provider_ms|s}} s, respectively, with the same date in both responses. The streaming check recorded {{ttft|s}} s to the first content token and subsequently returned a source-linked final answer. Short factual cases can bypass generation entirely. These measurements lack replicated load conditions and do not support throughput or model-speed rankings.

### Artifact generation

![Full artifact sweeps. Bar counts use the same 14-format denominator per run, while the earlier grant and later library notices are different inputs.](artifact_runs)

| Full run | Model /14 | Distinct /14 | Mapped /14 | Time (s) |
|---|---:|---:|---:|---:|
| Development grant notice | {{art_dev_model}} | {{art_dev_distinct}} | {{art_dev_mapped}} | {{art_dev_seconds|1}} |
| Library S1 | {{art_initial_model}} | {{art_initial_distinct}} | {{art_initial_mapped}} | {{art_initial_seconds|1}} |
| Library S2 | {{art_stage_model}} | {{art_stage_distinct}} | {{art_stage_mapped}} | {{art_stage_seconds|1}} |
| Library S3 | {{art_before_social_model}} | {{art_before_social_distinct}} | {{art_before_social_mapped}} | {{art_before_social_seconds|1}} |
| Library S4 | {{art_final_model}} | {{art_final_distinct}} | {{art_final_mapped}} | {{art_final_seconds|1}} |

Each sweep returned 14 artifacts in its evaluation records. Earlier runs could contain a fallback and repeated normalized bodies. The grant run included four repeated bodies by its recorded equality rule. Library S1 still had a fallback and a repeated body. Two later complete library sweeps used the model for all artifacts and each included one duplicate. Targeted retests after individual changes provide specific comparison evidence, while the final S4 sweep measured {{art_final_distinct}} distinct normalized bodies on the same library fixture in a complete pass. A different normalized string can still convey essentially the same content. Distinct body count is a minimum format differentiation check, not a similarity-based assessment, and it cannot establish tone quality or editorial originality.

All recorded markers passed the sweep’s mapping check when reported in the table. This result indicates that the artifact pointed to known source facts. It does not establish that each assertion was separately entailed. There is no external LLM baseline or independent human rating. The appropriate interpretation is that the implementation produced the expected set of resolvable, structurally distinct drafts on the recorded final fixture.

### OCR and layout

![Measured page-level character and word error in resized German print and historical Hindi tests. The handwritten timeout is recorded as an empty extraction and thus has 100 percent error.](ocr_pages)

| Sample | CER (%) | WER (%) | Time (s) |
|---|---:|---:|---:|
| German print 0023 resized | {{full-page-ocr-resized_1_CER|pct}} | {{full-page-ocr-resized_1_WER|pct}} | {{full-page-ocr-resized_1_seconds|2}} |
| German print 0031 resized | {{full-page-ocr-resized_2_CER|pct}} | {{full-page-ocr-resized_2_WER|pct}} | {{full-page-ocr-resized_2_seconds|2}} |
| German print 0038 resized | {{full-page-ocr-resized_3_CER|pct}} | {{full-page-ocr-resized_3_WER|pct}} | {{full-page-ocr-resized_3_seconds|2}} |
| Hindi printed 1 | {{hindi-printed-pages_1_CER|pct}} | {{hindi-printed-pages_1_WER|pct}} | {{hindi-printed-pages_1_seconds|2}} |
| Hindi printed 5 | {{hindi-printed-pages_2_CER|pct}} | {{hindi-printed-pages_2_WER|pct}} | {{hindi-printed-pages_2_seconds|2}} |
| Hindi printed 7 | {{hindi-printed-pages_3_CER|pct}} | {{hindi-printed-pages_3_WER|pct}} | {{hindi-printed-pages_3_seconds|2}} |
| Hindi handwritten 0 | {{hindi-handwritten-pages_1_CER|pct}} | {{hindi-handwritten-pages_1_WER|pct}} | {{hindi-handwritten-pages_1_seconds|2}} |
| Hindi handwritten 82* | {{hindi-handwritten-pages_2_CER|pct}} | {{hindi-handwritten-pages_2_WER|pct}} | {{hindi-handwritten-pages_2_seconds|2}} |
| Hindi handwritten 190 | {{hindi-handwritten-pages_3_CER|pct}} | {{hindi-handwritten-pages_3_WER|pct}} | {{hindi-handwritten-pages_3_seconds|2}} |

*The handwritten row 82 timed out and had no recovered text.* The two remaining handwritten results also needed review. The Nayana printed comparison uses the dataset title and text regions in order, meaning mismatched region inclusion can affect the reported page error. For historical German print the original run timed out on page 0031 at {{full-page-ocr-baseline_2_seconds|2}} s. The resized run processed all three pages and all received warning indicators. The reduction in elapsed times is from unmatched CPU conditions and does not isolate resizing. Large character and word errors remained even when extraction completed.

The English public samples provide a narrow operating check. Phototest had zero normalized error and eurotext had {{eng_euro_cer|pct}} CER and {{eng_euro_wer|pct}} WER. In the historical crop benchmark the 12 Hindi lines averaged {{hi_lines_cer|pct}} CER and {{hi_lines_wer|pct}} WER. All three English lines matched their references. These results cannot be compared as a single language leaderboard because page and line tasks have different segmentation and reading-order demands. Current product support for Hindi OCR is explicitly excluded.

The original digital layout probe found {{layout_2_bands}} of seven expected bands and {{layout_2_cer|pct}} CER against a row-ordered reference. It retained both prose columns while mixing table cell associations. Later targeted fixtures tested aligned numeric tables, and the reconstruction recovered a notebook count of {{layout_recovered_notebooks}} tied to its source row. The early synthetic mixed-script scan matched all six lines. This complements the two- and three-column table probes by showing why a perfect synthetic result does not predict handwritten or historical-page quality.

### Multilingual preservation

The Hindi retrieval probe found the relevant English passage on page {{cross_language_page}} of a 12-chunk fixture after query translation. This is a successful location test over one known target. It does not establish bidirectional multilingual retrieval quality. A separate Hindi-source generation case produced Devanagari text with a labelled date. An English-to-Hindi model-direct case failed the actual-value requirement, motivating the local translation approach.

The English-to-Hindi artifact fixture checks a deadline, an amount, and an eligibility exclusion with expected citations. The isolated translation probe additionally covers a percentage, negation, and a restriction statement. The recorded warmed drafts took approximately {{hi_fast_warm_seconds|1}} s in Fast mode and {{hi_ollama_warm_seconds|1}} s in the shorter Ollama mode. The result illustrates that elapsed time depends on the length and complexity of the text given to the translator. These responses are diagnostic examples of selected token preservation. Unnatural phrasing and the previously documented verb-sense error preclude a broad conclusion of bilingual equivalence.

In Assamese, an isolated date response preserved 21 September 2026 and returned a citation to page {{assamese_page}}. This followed an earlier model response in the wrong language and a later reliability-gated response that abstained. The final exact-date route uses labelled offline translation. The fallback’s success on one date supports that limited work path. The record provides no independent Assamese fluency review, no long Assamese document synthesis result that meets a human quality threshold, and no evidence for general parity with English.

## Discussion and Threats to Validity

### Architectural interpretation

The results support three bounded design decisions. Explicit evidence routing can preserve source location through conversation and artifacts. Numeric, date, and marker checks can prevent some reproducible false answers. A separate chat profile can make a particular abstractive response possible without replacing the artifact model. These observations are compatible with the underlying models remaining fallible. The fact that one article summary became more natural does not make its new phrases valid by construction. Similarly, three configurations that all pass five question fixtures can behave quite differently when asked for a critique or a counterargument.

The design trades recall for control in some routes and control for usefulness in others. A strict unknown-target lookup can avoid inventing an award but can also reject a real fact stored in an unretrieved section. Broader retrieval can recover that evidence while exposing the generator to more distracting source content. A highly restrictive format can make parsing predictable yet induce repeated frames and shallow prose. The implemented split between documented premise and illustrative analysis provides a clearer disclosure boundary for usefulness outside explicit source facts.

The verified row and count examples also illustrate why a model-only approach is unnecessary for some tasks. Once a quantity and its row label are aligned, a deterministic read or sum can give a transparent answer more directly than probabilistic generation. These rules depend on trustworthy extraction and on recognizable units. They cannot repair a table whose original ordering was destroyed in OCR or a count whose references resolve to ambiguous categories.

### Internal and construct validity

Several repairs were designed using the same examples on which their improvement was later demonstrated. This development leakage limits conclusions even where a fixture was run after the fix. The five-question holdout has a ceiling effect. Its pass criterion measures recognized answer content and expected source linkage, with no independent annotation of every statement. Likewise, a citation may point to a known chunk even when only part of the answer is supported. Distinct artifact bodies are measured by exact normalized equality, so paraphrased duplicates can pass. Repeated historical runs are dependent observations on related prompts, files, and model configurations.

The application’s displayed support score measures vocabulary overlap after explicit value and polarity rules. It does not measure calibrated confidence or proof. The same concern applies to apparent script correctness. A reply in a target writing system may use the wrong sense, grammar, or language variety. Cross-language checks are sensitive to recognizable date, currency, and polarity forms, and translating a query may lose details before retrieval. The language results should motivate bilingual assessment rather than replace it.

| Threat | Likely effect | Scope of mitigation |
|---|---|---|
| Tuning on diagnostic fixtures | Inflated improvement on repaired cases | Separate the holdout and report all checkpoints. |
| Small synthetic sample | Weak external validity and ceiling effects | Retain denominators and named public probes. |
| Citation proxy | Overstates semantic support | Separate location, marker mapping, and entailment. |
| Reading-order mismatch | Alters OCR and downstream scores | Record reference normalization and page failures. |
| Resource and cache variability | Timing changes unrelated to algorithms | Report local conditions and single-run timing. |
| Language script proxies | Hidden semantic and idiomatic errors | Preserve bad examples and require bilingual review. |

### External validity and reproducibility

The records use Windows CPU inference and bounded synthetic documents. Some language and layout examples are public, but they do not estimate behavior for arbitrary scans, official archives, or noisy multilingual reports. Historical handwriting error was high. The PostgreSQL recovery probe gives limited operational evidence and leaves managed deployment, concurrent throughput, and pgvector performance outside the demonstrated results. The article sample was used during development, so its qualitative differences are valuable forensic evidence rather than an independent distribution-wide test. External proprietary systems were not measured as experimental baselines.

For reproduction, the accompanying evidence matrix maps each implementation claim to a module and a test or trace. The traceability file identifies metrics by source file and original line numbers. The figure and table build scripts operate on these recorded outputs and do not run model inference unless a separate benchmark is invoked. The experimental materials avoid redistributing private documents or entire third-party test corpora. The human authors should review source permissions, verify any institutional requirements, and confirm the final wording before submission. No institutional similarity score or independent linguistic acceptance is claimed.

### Next experiments

A useful next experiment would randomize retrieval variants over a larger held-out corpus with predeclared scoring and bilingual reviewers. Each evaluation unit should record the text of the claim, source span, entity or value at risk, and reviewer decision. Hybrid retrieval can then be measured against lexical-only retrieval within the same model, context cap, and documents. Separately measuring OCR-only error, downstream evidence recall, and final answer quality would quantify error propagation instead of attributing all failures to one component. Model and prompt ablations should repeat runs across warm and cold startup and report latency distributions. These studies would make it possible to estimate when an added check improves trustworthiness and when it merely increases abstention.

## Conclusion

MORPH implements evidence-linked document question answering, claim review, and multilingual multiformat drafting on a local model stack. The system keeps source locations available through a conversation and through the lifecycle of a generated artifact. Its evaluated repairs improved the development fixtures, retained the joint criterion on a small independent holdout, and produced all 14 distinct model-generated draft bodies in the final library sweep. The most informative failures were also reproducible. Early dialogue produced unsupported facts, OCR missed or reordered content, and translations could pass surface checks while changing meaning.

These outcomes support a bounded conclusion. Evidence identifiers and conservative checks improve the operator’s ability to inspect and reproduce selected outputs. The evidence does not establish universal factuality, robust Assamese fluency, general layout understanding, or throughput at scale. An independent semantic and linguistic evaluation is the next requirement before claims about broad reliability can be justified.
