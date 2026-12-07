import { readFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import { analyzeDocument, chunkDocument, retrieve } from "../packages/ai/document.js";
import { createProvider, DemoAIProvider } from "../packages/ai/provider.js";
import { verifySourceClaims } from "../packages/ai/verification.js";
import { OUTPUT_TYPES } from "../packages/shared/config.js";

const holdout = process.argv.includes("--holdout");
const fixtureName = holdout ? "evaluation-holdout.json" : "evaluation.json";
const fixture = JSON.parse(await readFile(new URL("./fixtures/" + fixtureName,import.meta.url),"utf8"));
const documents = new Map(fixture.documents.map(item => {
  const text = item.pages.join("\n\n");
  const doc = { id:item.id, title:item.title, text, pages:item.pages.length };
  const chunks = chunkDocument(doc.id,text,item.pages.map((text,index)=>({page:index+1,text})));
  return [doc.id,{ doc, chunks, facts:analyzeDocument(doc,chunks).facts }];
}));
const live = process.argv.includes("--live");
const qaOnly = process.argv.includes("--qa-only");
const configured = live ? createProvider() : null;
if (live && configured.name !== "configured-llm-with-local-fallback") throw Error("Configure a real local model before running --live.");
const rows = [];
function record(row) {
  rows.push(row);
  console.log(JSON.stringify(row));
}
for (const test of fixture.claims) {
  const statuses = verifySourceClaims(test.text,documents.get(test.doc).facts).claims.map(claim=>claim.status);
  const actual = statuses.length === 1 ? statuses[0] : statuses;
  const expected = test.expectedClaims || test.status;
  record({task:"verify",text:test.text,expected,actual,pass:JSON.stringify(actual)===JSON.stringify(expected)});
}
for (const test of fixture.questions) {
  const { chunks } = documents.get(test.doc);
  const evidence = retrieve(chunks,test.question);
  const retrieved = [...new Set(evidence.map(chunk=>chunk.page))];
  for (const [mode,provider] of [["built-in",new DemoAIProvider()], ...(live?[["ollama",configured]]:[])]) {
    const start=performance.now();
    const result=await provider.chat({question:test.question,evidence});
    const cited=[...new Set((result.citations||[]).map(item=>item.page))];
    const quoteMatchesSource=(result.citations||[]).every(item=>evidence.some(chunk=>chunk.page===item.page && chunk.text.replace(/\s+/g," ").includes(item.source.replace(/\s+/g," ").trim())));
    const expectedAnswer=test.abstain ? /could not verify|not (?:found|stated|provided)|no information/i.test(result.answer) : new RegExp(test.answer,"iu").test(result.answer);
    record({task:"ask",id:test.id,mode,provider:result.provider||"none", retrieved,cited,
      expectedPages:test.pages,retrievalHit:test.pages.every(page=>retrieved.includes(page)),
      answerMatch:expectedAnswer,citationMatch:quoteMatchesSource && (test.abstain ? !cited.length : test.pages.every(page=>cited.includes(page))),
      milliseconds:Math.round(performance.now()-start)});
  }
}
const { doc, facts, chunks }=documents.get(fixture.documents[0].id);
const seen=new Set();
for(const outputType of qaOnly ? [] : OUTPUT_TYPES){
  const start=performance.now();
  const result=await (configured || new DemoAIProvider()).transform({document:doc,facts,chunks,outputType,audience:"Citizen",tone:"Simple",length:"Short",channel:"Website",language:"English"});
  const body=result.content.replace(/\[\d+\]/g,"").trim().toLowerCase();
  const duplicates=seen.has(body);
  seen.add(body);
  const markers=[...new Set(result.content.match(/\[\d+\]/g)||[])];
  const markerMapMatches=markers.length>0 && markers.every(marker=>result.citationMap.some(item=>item.marker===marker && facts.some(fact=>fact.id===item.factId)));
  record({task:"transform",outputType,provider:result.provider,duplicates,markerMapMatches,milliseconds:Math.round(performance.now()-start)});
}
if(live && !qaOnly){
 const {doc,facts,chunks}=documents.get("hindi");
 const result=await configured.transform({document:doc,facts,chunks,outputType:"Executive Summary",audience:"Citizen",tone:"Simple",length:"Short",language:"Hindi",channel:"Website"});
 record({task:"multilingual",language:"Hindi",provider:result.provider,usesDevanagari:/[\u0900-\u097f]/.test(result.content),datesMentioned:(holdout ? /१८ मार्च २०२७|18 मार्च 2027/ : /२१ सितंबर २०२६|21 सितंबर 2026/).test(result.content),hasCitations:result.citationMap.length>0});
}

if (process.argv.includes("--strict")) {
  const failed = rows.filter(row => {
    switch (row.task) {
      case "verify": return !row.pass;
      case "ask": return !row.answerMatch || !row.citationMatch;
      case "transform": return row.duplicates || !row.markerMapMatches || (live && row.provider !== "configured-llm");
      case "multilingual": return !row.usesDevanagari || !row.datesMentioned || !row.hasCitations || row.provider !== "configured-llm";
      default: return true;
    }
  });
  if (failed.length) {
    console.error("Capstone acceptance failed for " + failed.length + " recorded case(s).");
    process.exitCode = 1;
  }
}
