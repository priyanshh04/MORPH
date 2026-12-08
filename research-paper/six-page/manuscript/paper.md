# MORPH: Evidence-Grounded Document Intelligence for Local Multilingual Conversation and Transformation

## Abstract

Transforming a document into a briefing, a public notice, or a conversational answer creates opportunities to change facts and lose their provenance. MORPH, a completed academic MVP, addresses this problem by sharing page-addressable evidence across question answering, claim review, and audience-specific drafting. The implementation combines intent-dependent retrieval, bounded conversation history, local language model inference, and checks for selected dates, quantities, and conditions. We evaluated the system using recorded fixture runs, an article-based dialogue set, artifact-generation sweeps, and optical character recognition diagnostics. On six development questions, the joint answer-and-citation count rose from 3 to 6 for the built-in route and from 4 to 6 for the Ollama-configured route. On a separate five-question holdout, all compared configurations passed the joint check. A final serial run on one library notice produced 14 model-generated drafts with distinct normalized bodies and resolvable citation markers in 327.6 s. Historical scans and targeted cross-language probes showed uneven recognition and translation quality. These findings characterize the feasibility and limits of exposing source evidence throughout a locally run document workflow.

**Index Terms:** claim verification, conversational question answering, document intelligence, multilingual natural language processing, retrieval-augmented generation, source attribution.

## Introduction

A single policy document may need to support an officer’s briefing, a plain-language notice, and answers to follow-up questions. Each use changes the form of the information presented to a reader. A change in form can also change a deadline, drop an eligibility exception, or attach a plausible answer to an unrelated passage. Evidence inspection matters at each step because a reader may act on the transformed text without seeing the source. Citation-oriented answer evaluation and atomic-fact scoring provide distinct ways to examine this problem. [@alce; @factscore]

MORPH, the Multiformat Output and Representation Processing Hub, is an independent academic capstone. Its implemented workspaces share evidence across three operations. Understand retrieves and explains a document through Ask MORPH. Verify reviews a supplied statement against the document. Transform produces audience-specific drafts and retains source links across revision and export. The study contributes this evidence-linked integration, a description of its implemented routing and verification rules, and a reconstruction of diagnostic results on a local CPU. The evaluation asks which source facts and links survived each operation and which failures remained observable under bounded tests.

## Related Work

### Evidence, context, and local models

Self-RAG uses learned reflection to select and critique retrieved evidence, while work on long-context use shows that presenting a passage to a model does not guarantee its effective use. ConvGQR studies how to reformulate a follow-up for retrieval when the current turn depends on earlier dialogue. These studies motivate task-sensitive evidence selection for bounded context windows. RAGAS further treats retrieval and generation as separate evaluation targets. [@selfrag; @lost; @convgqr; @ragas]

MIRACL supplies multilingual retrieval judgments, and NLLB studies translation across a broad language set. Their results motivate language-specific evaluation of both retrieval and output. OCRBench likewise demonstrates the need to evaluate text recognition on diverse inputs and tasks. MORPH uses Qwen2.5 and Qwen3 profiles for local generation and a Nomic embedding option. These model reports establish the components’ provenance. [@miracl; @nllb; @ocrbench; @qwen25; @qwen3; @nomic]

### Position of the Present Work

Recent retrieval and citation studies provide methods for answering from evidence and testing whether an answer is attributable. Editorial workflows also need to inspect the same passage when reviewing a claim, changing a language, or reformulating a document for another audience. MORPH addresses that integration problem with shared evidence identifiers across conversation, standalone review, and versioned transformation. Ask MORPH selects retrieval for specific questions, samples across a document for synthesis, and revisits cited passages when a follow-up depends on an earlier answer. Standalone review tests selected values and predicates, while translation routes check recognized fact signatures. The deployment uses separate small local models for chat and drafting on commodity hardware. The contribution lies in integrating and evaluating these mechanisms across the document lifecycle using existing pretrained models and retrieval methods.

## System Architecture and Methodology

### Source ingestion and routing

Fig. 1 shows the implemented evidence flow. Files, pasted text and explicit article links enter a common ingestion path. Native parsers retain page or section information when available. OCR produces text for supported image inputs and scanned pages, with quality and layout signals retained for review. Page chunks and extracted facts remain attached to their source record. A chunk is represented as

$$
c=(d,i,p,h,t),
$$

where $d$ identifies the document, $i$ identifies the chunk, $p$ records its page if available, $h$ records the section label, and $t$ is its text. The expression describes the indexed evidence fields, including the identifiers used to resolve a citation.

![Implemented MORPH workflow. The three workspaces share addressable evidence. Model use, validation, and translation depend on the selected route.](architecture)

Ask MORPH reads the current request, the authorized sources, the answer mode, the language setting, and a bounded history. A targeted question searches for matching passages. A summary or thesis request samples document sections to reduce overreliance on the highest-ranked passage. A citation explanation or revision can reuse the chunks cited earlier. A general-only request proceeds without document context. The model can stream a provisional preview. The final answer comes from the checked response path, which may use an exact deterministic answer, configured local generation, or a labelled fallback or abstention.

**Algorithm 1. Ask MORPH dispatch**

~~~
Plan the task from the request and recent turns.
If general mode, answer without source context.
Otherwise select evidence from authorized sources.
  Revision or citation lookup: reuse linked chunks.
  Summary or thesis: sample document positions.
  Targeted lookup: rank candidate passages.
Try an exact answer or invoke local generation.
Resolve returned markers to selected evidence.
Return checked reply, fallback or abstention.
~~~

The history serves two distinct purposes. It supplies context for interpreting a short follow-up and identifies previously cited passages that can answer a question about the prior response. It does not expand the scope beyond the authorized document set. Reusing a linked passage reduces unnecessary searching, while fresh retrieval remains important when a conversation shifts to another entity or issue.

### Retrieval and claim review

With embeddings enabled, the search combines lexical and semantic rankings using reciprocal rank fusion, a method examined in recent hybrid-retrieval work [@fusion]. For each candidate chunk $c$, the implemented score is

$$
S(c)=\sum_{\ell\in L:\,c\in\ell}\frac{1}{60+r_\ell(c)},
$$

where $L$ contains the lexical and semantic rankings and $r_\ell(c)$ is the one-based rank in list $\ell$. A chunk contributes only from lists containing it. The local cosine branch embeds a bounded candidate slice, and retrieval falls back to lexical ranking when embeddings are unavailable. This rule combines ranks from two signals without calibrating their raw score scales. It applies to targeted retrieval. Whole-document sampling serves a different purpose and follows document position.

For claim $a$ and source fact $e$, let $W(x)$ be the set of lowercased word tokens longer than three characters after citation markers are removed. The base score is

$$
u(a,e)=\frac{|W(a)\cap W(e)|}{|W(a)|},\quad |W(a)|>0.
$$

An empty claim term set scores zero. The artifact checker skips candidates with conflicting polarity or missing recognized claim values, including selected dates or amounts. It caps the score at 0.5 when extracted explicit conditions disagree. The best admissible score is labelled supported at 0.60 or above, partial from 0.22 to below 0.60, and unsupported below 0.22. The standalone Verify path can also label certain comparable claims contradictory. Fact and marker checks distinguish a real citation location from support for the associated sentence. Paraphrases, indirect contradictions, and meanings carried across scripts require stronger evidence than token overlap alone provides.

### Multilingual and multiformat processing

MORPH can expand a cross-language query with translation and resolve citations against the original source chunks. For supported translation routes it protects recognized signatures before accepting an output. A compact expression of the guard is

$$
\mathcal{M}(x)=\mathcal{M}(\hat{x}),
$$

where $x$ is the draft, $\hat{x}$ is the translated candidate, and $\mathcal{M}$ represents the multiset of normalized signatures. A signature associates the next citation marker with recognized values and flags for negation and explicit restrictions. Passage signatures with a marker, value, or flag are compared independently of their order. Expressions outside the recognizers’ coverage can still change meaning. Preserving a recognized number also says little about fluency or natural phrasing.

Transform combines a requested artifact type with language, audience, tone, length, and output conventions. The fourteen types include executive summaries, advisories, professional posts, slides and video-script packages. A package contains a script and supporting scene material. Drafts retain citation mappings, and review and export operate on the current artifact version. Source-aware prompting shares the evidence representation with Ask MORPH while allowing format-specific organization and editorial requirements.

## Experimental Setup

Table I gives the runtime roles and benchmark scope. Records were obtained from local development and holdout fixtures, an imported public essay, multilingual probes, and OCR samples. The timing probe reported a Windows workstation with an Intel Core i7-5500U and about 16 GiB RAM. The recorded profile names identify the installed Ollama models by tag. Exact quantization, model digests, cold-start state, and resource utilization were not pinned across all runs.

| Component | Recorded implementation or evaluation role |
|---|---|
| Baseline | Built-in evidence route with no model calls |
| Ollama drafting | Qwen2.5 1.5B configured for artifact generation |
| Ollama conversation | Qwen2.5 1.5B and later Qwen3 1.7B for targeted comparisons |
| Embedding and translation | Optional Nomic embeddings and local NLLB-derived translation |
| Test material | Six development questions, five separate holdout questions, and seven development and six holdout Verify cases |

A Q&A case passed when its expected answer pattern and required citation locations or quote checks matched. An abstention fixture required the absence of unsupported information as specified by its rubric. Verify required agreement with the expected label or ordered labels. Dialogue probes recorded model use and whether observed citations resolved. Each artifact sweep recorded the provider, exact normalized-body uniqueness, and marker resolution over fourteen outputs. The timing analysis sums serial calls or reports a labelled single probe. These metrics answer different questions about behavior.

The OCR benchmark compares normalized recovered text with the corresponding normalized transcription. Its error at granularity $g$ is

$$
E_g=\frac{S_g+D_g+I_g}{N_g},
$$

where $g$ indexes characters for CER or words for WER, $S_g$, $D_g$, and $I_g$ count substitutions, deletions, and insertions under an edit alignment, and $N_g$ is the nonzero reference length. The records retain timed-out pages as empty extractions. Recognition conditions and datasets differ across the printed, handwritten, and digitally constructed samples.

## Results and Discussion

### Answers, attribution, and Verify

Fig. 2 compares the same six development questions before and after targeted repairs. The built-in route improved from 3/6 to 6/6, and the configured route from 4/6 to 6/6. The built-in retriever found the required page in 4/5 answerable cases before changes and in 5/5 afterward. These observations demonstrate success on the diagnostic set used to find the failures. Table II reports the separate holdout. Its answer score had already reached 5/5 under both routes in the initial run, so the fixture could neither distinguish the later model profiles nor estimate a general error rate. Standalone Verify scored 6/7 on development cases. On holdout it initially scored 5/6. A later run handled the compound statement whose expected predicates required separate labels and scored 6/6.

![Joint answer-and-citation passes on the same six development questions before and after targeted repairs. This is a development-set comparison.](development)

| Checkpoint | Built-in Q&A | Ollama Q&A | Verify |
|---|---:|---:|---:|
| Initial synthetic holdout | 5/5 | 5/5 | 5/6 |
| Later Qwen2.5 run | 5/5 | 5/5 | 6/6 |
| Later Qwen3 run | 5/5 | 5/5 | 6/6 |

In the public-essay rubric, 10/15 responses used the configured model and contained references resolving to known passages. Five had no citations. In eight linked turns, seven had resolved references. A summary initially repeated source fragments, whereas a later Qwen3 probe synthesized the essay’s argument and supplied three markers. An initial false-premise answer invented an award year. Targeted reruns abstained on that question and a second unsupported lookup. A separate built-in replay passed 7/10 eligible fixture cases, missing the expected pattern for a limitations question and for two multilingual prompts. A location check can pass an empty citation list when the fixture requires no page. None of these location counts independently adjudicates semantic support.

### Recognition, cross-language facts, and output quality

Table III gives page-level OCR results for three resized historical German pages and the timed-out Hindi handwriting sample. A nonempty German extraction still received a review signal on every page. The Hindi timeout contributed 100% error as an empty extraction. Hindi OCR was disabled in the current runtime. Ask MORPH and artifact drafting still support Hindi text. A synthetic layout rerun recovered a count of 24 from a reconstructed table row with a page citation. The result diagnoses one reading-order failure on a controlled layout.

| Sample | CER | WER | Time (s) |
|---|---:|---:|---:|
| German print 0023 | {{full-page-ocr-resized_1_CER|pct}} | {{full-page-ocr-resized_1_WER|pct}} | {{full-page-ocr-resized_1_seconds|2}} |
| German print 0031 | {{full-page-ocr-resized_2_CER|pct}} | {{full-page-ocr-resized_2_WER|pct}} | {{full-page-ocr-resized_2_seconds|2}} |
| German print 0038 | {{full-page-ocr-resized_3_CER|pct}} | {{full-page-ocr-resized_3_WER|pct}} | {{full-page-ocr-resized_3_seconds|2}} |
| Hindi handwriting 82 | {{hindi-handwritten-pages_2_CER|pct}} | {{hindi-handwritten-pages_2_WER|pct}} | {{hindi-handwritten-pages_2_seconds|2}} |

A translated Hindi query retrieved the required English deadline passage on page 11 in one targeted probe. An Assamese date response preserved 21 September 2026 and cited the relevant page after earlier wrong-language and abstention outcomes. The English-to-Hindi drafting exercise retained a deadline, amount, and exclusion in the recorded final examples. These results demonstrate preservation of selected evidence and facts. Judges fluent in the target languages did not independently score the outputs.

The initial library sweep returned 14 drafts, of which 13 came from the configured model and 13 had distinct normalized bodies. The final sweep on the same notice returned 14 model drafts, 14 distinct bodies and 14 outputs with resolvable markers in 327.6 s over serial requests. Exact uniqueness neither measures semantic diversity nor verifies every claim that accompanies a marker. The corresponding artifact strengths were successful completion and retained reference links on that fixture.

### Timing and limitations

Across five holdout prompts, elapsed time fell by 15.2 s between the initial checkpoint and the revised Qwen2.5 configuration, from 58.5 to 43.3 s. The Qwen3 checkpoint took 40.0 s in total. These are pipeline timings. Uncontrolled model warm state and other configuration changes limit attribution of the observed differences. One separate streaming case showed its first content at 7.75 s. Exact extraction can bypass inference, so these measurements do not establish a latency distribution for a mixed workload.

The study uses small, partly synthetic datasets and repair-driven reruns. The lexical checker is sensitive to paraphrase, and the local model sometimes produces shallow interpretations or unsupported inferences. Recognition depends on page layout and scan quality. There were no blinded editorial ratings across the fourteen types, independent citation-entailment judgments, or controlled comparisons that isolate the effect of dense retrieval. Results therefore characterize bounded fixtures on recorded local configurations, with hardware and language coverage limiting transfer.

The evidence record can reduce the effort of investigating those failures. A reviewer can distinguish a missing passage from a present passage that the generator misinterprets. An artifact citation can also be resolved independently of deciding whether the cited sentence entails the generated claim. For a stronger test of those distinctions, the next evaluation needs a locked document set and separate labels for passage retrieval, factual support, and fitness for the requested output. Using paired runs on the same prompts would help attribute changes to retrieval, generation, or validation.

## Conclusion

MORPH implements a shared source-evidence workflow for conversational document understanding, standalone claim review, and multilingual, multiformat transformation. Its main contribution is the integration of auditable source locations, task-specific context selection, limited value and condition checks, and versioned drafts on a local system. The recorded development runs improved joint answer-and-citation success, the small separate holdout exposed a ceiling in the answer metric, and a targeted verification repair recovered a previously missed compound case. The final library-notice sweep demonstrated complete draft generation with distinct normalized bodies and resolvable markers. Historical OCR and multilingual examples also exposed gaps that conservative checks cannot close. Together, these results support evaluating document assistants at the level of evidence, claims, and outputs. Independent evidence adjudication and controlled multilingual comparisons are the most direct extensions of this study.
