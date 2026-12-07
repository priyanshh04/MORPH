# Local model setup

MORPH provides a built-in source engine and optionally runs Qwen through a local Ollama API. It runs with JSON storage and does not require a paid provider.

## Check the current Windows setup

The configured API is normally http://127.0.0.1:11434. On this development machine the tested CPU instance uses port 11435. The workspace model status checks whether the configured instance is reachable and has the selected model.

```powershell
Invoke-RestMethod http://127.0.0.1:11435/api/tags
```

A portable Ollama executable can be invoked with its full path even when the PowerShell command is unavailable. On this machine it was installed under Documents/Playground/morph-local-ai/ollama, outside the project. Ollama expects the model directory configured at startup. The tested service used the sibling models directory and CPU mode because the local GPU runner crashed.

## Configure another local installation

Start Ollama and pull qwen2.5:1.5b for generation and nomic-embed-text for optional embedding retrieval. Use the Ollama example environment as a starting point or merge its settings into the existing local .env file.

| Variable | Typical local value |
| --- | --- |
| USE_OPENAI | true |
| OPENAI_API_KEY | Leave empty |
| MODEL_BASE_URL | http://127.0.0.1:11434/v1 |
| MODEL_NAME | qwen2.5:1.5b |
| EMBEDDING_MODEL | nomic-embed-text |
| MORPH_OLLAMA_STRUCTURED | true |
| ALLOW_EXTERNAL_TRANSLATION | false |

USE_OPENAI selects the compatible client interface. With the loopback base URL, requests go to Ollama. Use your actual port. Start MORPH with npm.cmd start and use the model status shown in its workspace. To test the active local .env configuration directly, run node --env-file=.env tests/local-model-smoke.js.

Model mode reports citation or inference failures. Fast mode explicitly uses the built-in source engine. Local generation is serial and laptop CPU latency depends on source size, output shape and model. See CAPSTONE-EVALUATION.md for observed benchmarks.

For offline OCR, set MORPH_OCR_LANG_PATH to a local language-pack directory. MORPH supports unpacked .traineddata files when all requested languages are present there, and otherwise uses the Tesseract compressed-pack convention. The runtime excludes Hindi OCR. Hindi support applies to selectable or pasted text. The OCR review warning applies independently of the local language model.

## Offline English-to-Hindi artifacts

Install npm dependencies with optional dependencies enabled. The Windows MORPH installation already has the local model cached. On a new machine, prepare it once with Internet access, then set `MORPH_LOCAL_HINDI=true` in the local `.env`.

```powershell
node --env-file-if-exists=.env tests/local-hindi-evaluation.js --download
node --env-file=.env tests/local-hindi-evaluation.js --live
```

The one-time download uses about 870 MB. Keep `ALLOW_EXTERNAL_TRANSLATION=false` for offline processing. The runtime uses the prepared local cache and keeps citation markers attached to their clauses. It checks script, recognized dates, amounts, percentages, negation and restriction markers. Those checks cannot establish semantic equivalence for every sentence.

The optional [NLLB-200 ONNX distribution](https://huggingface.co/Xenova/nllb-200-distilled-600M) is licensed CC BY-NC 4.0 and is enabled here for noncommercial capstone evaluation. A fresh install defaults to disabled.

For readable Hindi PDF exports, set `MORPH_PDF_FONT` to a TrueType font with Devanagari coverage. This Windows installation uses `C:/Windows/Fonts/Nirmala.ttf`.

## Ask MORPH conversational modes

Auto chooses Document for ordinary questions about a selected source, General AI for greetings or when no source is active, and Combined analysis for common application requests. The selector overrides Auto. General AI uses the configured model without document evidence. Hindi can use the prepared offline translator when MORPH_LOCAL_HINDI is enabled. Assamese script validation alone does not establish Assamese fluency.

The installed Qwen2.5 1.5B profile was evaluated on the current Windows CPU. See ASK_MORPH_DIAGNOSTIC_REPORT.md for measurements and test commands.

### Separate chat model

Use MORPH_ASK_MODEL to select an installed local Ollama model for chat while retaining MODEL_NAME for artifacts. This installation uses qwen3:1.7b for Ask MORPH after a live comparison, and qwen2.5:1.5b for artifacts. The chat adapter disables Qwen3 thinking for these requests and does not send reasoning tokens to the browser. Ollama is still accessed through the local endpoint.

The live streaming check is node tests/live-ask-stream.js. Each streamed final result contains resolved source citations and can carry first-token timing. The browser labels interim rows as draft material. Local Hindi and Assamese translation uses the existing NLLB cache. These modes are checked for script and selected source facts, and may abstain when the guard fails.
