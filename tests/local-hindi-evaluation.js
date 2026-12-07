import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { analyzeDocument, chunkDocument } from "../packages/ai/document.js";
import { getLocalHindiModel, LOCAL_HINDI_MODEL, translateLocalHindi } from "../packages/ai/local-translation.js";
import { hasGroundedCriticalValues, hasRequestedScript, preservesEvidenceTokens } from "../packages/ai/language-control.js";
import { createProvider, DemoAIProvider } from "../packages/ai/provider.js";

const started = performance.now();
await getLocalHindiModel({download:process.argv.includes("--download")});
if (process.argv.includes("--download")) {
  console.log("Prepared "+LOCAL_HINDI_MODEL);
  process.exit(0);
}

const text = [
  "Applications close on 21 September 2026.",
  "Eligible members may request INR 50,000.",
  "The council did not approve the plan.",
  "Membership is free only if applicants provide proof of residence.",
  "The rejection rate was 5 percent."
].map((sentence,index)=>sentence+" ["+(index+1)+"]").join("\n");
const hindi = await translateLocalHindi(text);
assert.ok(hasRequestedScript(hindi,"Hindi"));
assert.ok(preservesEvidenceTokens(text,hindi));
console.log(JSON.stringify({task:"translation",provider:LOCAL_HINDI_MODEL,criticalChecks:"passed",milliseconds:Math.round(performance.now()-started),hindi}));

process.env.MORPH_LOCAL_HINDI = "true";
process.env.ALLOW_EXTERNAL_TRANSLATION = "false";
const document = {id:"hindi-probe",title:"Membership application notice",pages:1,
  text:"Applications close on 21 September 2026. Eligible members may request INR 50,000. Private schools are not eligible."};
const chunks = chunkDocument(document.id,document.text);
const {facts} = analyzeDocument(document,chunks);
const providers = [["fast",new DemoAIProvider()]];
if (process.argv.includes("--live")) providers.push(["model",createProvider()]);
for (const [mode,provider] of providers) {
  const began = performance.now();
  const draft = await provider.transform({document,chunks,facts,outputType:"Executive Summary",audience:"Citizen",
    tone:"Simple",language:"Hindi",length:"Short",channel:"Website"});
  console.log(JSON.stringify({task:"transform",mode,provider:draft.provider,translationProvider:draft.translationProvider,
    language:draft.language,citations:draft.citationMap.length,usesDevanagari:hasRequestedScript(draft.content,"Hindi"),
    milliseconds:Math.round(performance.now()-began),content:draft.content}));
  assert.equal(draft.translationProvider,LOCAL_HINDI_MODEL);
  if (mode === "model") assert.equal(draft.provider,"configured-llm");
  assert.ok(hasRequestedScript(draft.content,"Hindi"));
  assert.match(draft.content,/21 सितंबर 2026|२१ सितंबर २०२६/);
  assert.ok(draft.citationMap.length);
  if (mode === "model") assert.ok(hasGroundedCriticalValues(draft.content,draft.citationMap));
  assert.match(draft.content, /50,000.*?\[1\]/u);
  assert.match(draft.content, /(?:नहीं|नही).*?\[3\]/u);
}
