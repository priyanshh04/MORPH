import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { chunkDocument, retrieve } from "../packages/ai/document.js";
import { planConversation, sampleDocumentEvidence } from "../packages/ai/conversation.js";
import { createProvider, DemoAIProvider, isThesisQuestion } from "../packages/ai/provider.js";

const fixture = JSON.parse(await readFile(new URL("./fixtures/ask-conversation.json",import.meta.url),"utf8"));
const docs = new Map(fixture.documents.map(doc=>[doc.id,chunkDocument(doc.id,doc.pages.join("\n"),
  doc.pages.map((text,index)=>({page:index+1,text}))) ]));
const live = process.argv.includes("--live");
const provider = live ? createProvider() : new DemoAIProvider();
const selectedCases = new Set(process.argv.filter(arg=>arg.startsWith("--case=")).map(arg=>arg.slice(7)));
for (const row of fixture.cases) {
  if (selectedCases.size && !selectedCases.has(row.id)) continue;
  if (!live && row.mode === "general") continue;
  const chunks = row.docs.flatMap(id=>docs.get(id));
  const task = planConversation(row.question,[],row.mode,Boolean(chunks.length));
  const global = task.summary || task.analysis || task.language || (task.comparison && row.docs.length > 1) || isThesisQuestion(row.question);
  const evidence = global ? sampleDocumentEvidence(chunks) : retrieve(chunks,task.query);
  const started = performance.now();
  const result = await provider.chat({question:row.question,evidence,task,summaryRequest:task.summary});
  const answerMatch = row.abstain ? /could not verify|unavailable|not (?:stated|provided|available)/i.test(result.answer)
    : new RegExp(row.expected,"iu").test(result.answer);
  const citations = result.citations || [];
  const pages = citations.map(citation=>citation.page);
  const located = citations.every(citation=>chunks.some(chunk=>chunk.id===citation.chunkId && chunk.page===citation.page));
  console.log(JSON.stringify({id:row.id,mode:task.mode,provider:result.provider,model:result.model,
    milliseconds:Math.round(performance.now()-started),contextCharacters:evidence.reduce((sum,chunk)=>sum+chunk.text.length,0),
    answer:result.answer,pages,answerMatch,citationCheck:located && (!row.page || pages.includes(row.page)),review:row.review}));
}
