import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { citedConversationChunks, planConversation, sampleDocumentEvidence } from "../packages/ai/conversation.js";
import { retrieve } from "../packages/ai/document.js";
import { createProvider, isThesisQuestion } from "../packages/ai/provider.js";

const fixture = JSON.parse(await readFile(new URL("./fixtures/ask-slow-hunch.json",import.meta.url),"utf8"));
const db = JSON.parse(await readFile("data/db.json","utf8"));
const doc = db.documents.find(item=>item.title?.includes(fixture.titleIncludes));
if (!doc) throw Error("Import the Slow Hunch article first.");
const chunks = db.document_chunks.filter(chunk=>chunk.documentId===doc.id);
const provider = createProvider();
const requested = new Set(process.argv.filter(arg=>arg.startsWith("--case=")).map(arg=>arg.slice(7)));
const memoryMode = process.argv.includes("--memory");
const cases = memoryMode ? fixture.memory.map((question,index)=>["turn-"+(index+1),question]) : fixture.cases;
const history = [];
for (const [id,question] of cases) {
  if (requested.size && !requested.has(id)) continue;
  const turns = memoryMode || id === "citations" ? history : [];
  const task = planConversation(question,turns,"auto",true);
  const previous = citedConversationChunks(chunks,turns.at(-1)?.citations);
  const exact = retrieve(chunks,task.query);
  const evidence = task.revision && previous.length ? previous :
    task.summary || task.analysis || isThesisQuestion(question) || ((task.language || task.application) && !exact.length)
      ? sampleDocumentEvidence(chunks) : exact;
  const start = performance.now();
  const result = task.citations
    ? {answer:previous.length ? "Previous source evidence." : "The previous answer did not cite a source.",
        citations:previous.length ? turns.at(-1).citations : [],provider:"local-source-engine"}
    : await provider.chat({question,evidence,history:turns,task,summaryRequest:task.summary,sourceTitles:{[doc.id]:doc.title}});
  const citations = result.citations || [];
  const citationLocationsValid = citations.every(item=>chunks.some(chunk=>chunk.id===item.chunkId&&chunk.page===item.page));
  console.log(JSON.stringify({id,question,mode:task.mode,answer:result.answer,provider:result.provider,model:result.model,
    milliseconds:Math.round(performance.now()-start),pageNumbers:citations.map(item=>item.page),citationLocationsValid,
    expectedAbstention:id==="formula"||id==="award" ? citations.length===0 && /could not verify/i.test(result.answer) : undefined}));
  history.push({question,answer:result.answer,citations,mode:task.mode,language:task.language});
}
