import assert from "node:assert/strict";
import { createProvider } from "../packages/ai/provider.js";
import { createEmbedder } from "../packages/ai/model.js";
import { CONFIG } from "../packages/shared/config.js";

assert.ok(CONFIG.modelBaseUrl, "Configure the local inference endpoint first.");
assert.equal(CONFIG.openaiApiKey, "", "The keyless profile must leave OPENAI_API_KEY empty.");
const provider = createProvider();
const source = "Eligible schools may apply for INR 50,000 by 21 September 2026.";
const facts = [{ id:"fixture-fact", documentId:"fixture", chunkId:"fixture-chunk", page:1, claim:source }];
const draft = await provider.transform({
  document:{ id:"fixture", title:"Synthetic school grant notice" }, facts,
  outputType:"Executive Summary", audience:"Citizen", tone:"Simple", length:"Short", language:"English"
});
assert.equal(draft.provider, "configured-llm", "Generation fell back to the local template engine.");
assert.ok(draft.citationMap.length);
const evidence = [{ id:"fixture-chunk", documentId:"fixture", page:1, text:source }];
const first = await provider.chat({ question:"Who may apply?", evidence });
assert.equal(first.provider, "configured-llm");
const follow = await provider.chat({
  question:"What is their application deadline?", evidence, history:[{ question:"Who may apply?", answer:first.answer }]
});
assert.equal(follow.provider, "configured-llm");
assert.match(follow.answer, /21 September 2026/);
const embed = createEmbedder({ baseURL:CONFIG.modelBaseUrl, apiKey:"local-model", model:process.env.EMBEDDING_MODEL, timeout:CONFIG.aiTimeoutMs });
const [vector] = await embed([source]);
assert.ok(vector.length && vector.every(Number.isFinite));
console.log("Keyless live inference passed generation, follow-up Q&A and " + vector.length + "-dimension embeddings.");
