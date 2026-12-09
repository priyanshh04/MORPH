import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { once } from "node:events";
import { parseUploadedContent } from "../packages/ai/document.js";
import { OUTPUT_TYPES } from "../packages/shared/config.js";

const data = await mkdtemp(path.join(os.tmpdir(), "morph-http-"));
let child;
async function start() {
  child = spawn(process.execPath, ["apps/api/server.js"], {
    env: { ...process.env, PORT: "0", NODE_ENV: "test", DATABASE_URL: "", USE_OPENAI: "false", SEED_DEMO: "false", MORPH_DATA_DIR: data },
    stdio: ["ignore", "pipe", "inherit"]
  });
  return new Promise((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error("MORPH startup timed out")), 30000);
    child.stdout.on("data", bytes => {
      output += bytes;
      const port = output.match(/running on port (\d+)/)?.[1];
      if (port) { clearTimeout(timer); resolve("http://127.0.0.1:" + port + "/api"); }
    });
    child.once("error", error => { clearTimeout(timer); reject(error); });
    child.once("exit", code => { clearTimeout(timer); reject(new Error("MORPH exited with code " + code)); });
  });
}

async function stop() {
  if (!child || child.exitCode !== null || child.signalCode) return;
  const exited = once(child, "exit");
  child.kill();
  await exited;
}

try {
  let base = await start();
  async function call(route, expected, { token, body } = {}) {
    const response = await fetch(base + route, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    const result = await response.json();
    assert.equal(response.status, expected, route + " " + JSON.stringify(result));
    return result;
  }
  async function user(name) {
    const result = await call("/auth/register", 201, { body: { email: name + "@example.test", password: "Fixture-Password-123" } });
    return result.token;
  }
  const token = await user("owner");
  const other = await user("other");
  await call("/documents/upload", 422, { token, body: { name:"empty.txt", content:"   " } });
  const source = "The Education Department announced a grant on 1 August 2026. Applications close on 20 September 2026. Eligible schools may apply for INR 50,000.";
  const { document } = await call("/documents/upload", 201, { token, body: { name:"notice.txt", content:source } });
  const {document:fileSource}=await call("/documents/upload",201,{token,body:{name:"original.txt",encoding:"base64",content:Buffer.from(source).toString("base64")}});
  await call("/documents/"+fileSource.id+"/original",404,{token:other});
  const {original}=await call("/documents/"+fileSource.id+"/original",200,{token});
  assert.equal(Buffer.from(original.content,"base64").toString(),source);
  async function waitForIngestion(payload) {
    const {jobId} = await call("/ingestion-jobs",202,{token,body:payload});
    const route = "/ingestion-jobs/" + jobId;
    await call(route,404,{token:other});
    for (let attempt=0;attempt<30;attempt++) {
      const result=await call(route,200,{token});
      if (["completed","failed"].includes(result.status)) return {route,result};
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.fail("Ingestion timeout");
  }
  const queued=await waitForIngestion({name:"queued.txt",encoding:"base64",content:Buffer.from(source).toString("base64")});
  assert.equal(queued.result.document.text,source);
  const rejected=await waitForIngestion({name:"empty.txt",encoding:"base64",content:Buffer.from("  ").toString("base64")});
  assert.equal(rejected.result.status,"failed");
  const degraded = await call("/documents/upload",201,{token,body:{name:"corrupted.txt",content:"Applications close on 20 September 2026. " + "�".repeat(30)}});
  assert.equal(degraded.document.status,"Needs review");
  assert.equal(degraded.facts.length,0);
  await call("/transformations",422,{token,body:{documentId:degraded.document.id,outputTypes:["Executive Summary"]}});
  await call("/ask",422,{token,body:{documentIds:[degraded.document.id],question:"When do applications close?"}});
  const detail = "/documents/" + document.id;
  await call(detail, 404, { token: other });
  assert.equal((await call(detail, 200, { token })).document.text, source);
  await call(detail + "/evidence", 404, {token:other});
  const evidence = await call(detail + "/evidence", 200, {token});
  assert.ok(evidence.chunks.length);
  const check = { text:"Applications close on 20 September 2026.", documentIds:[document.id] };
  await call("/verify", 404, {token:other,body:check});
  const verified = await call("/verify", 200, {token,body:check});
  assert.equal(verified.claims[0].status,"Supported");
  assert.equal(verified.claims[0].citation.documentId, document.id);
  const chatVerification = await call("/ask",200,{token,body:{documentIds:[document.id],
    question:"Verify whether Applications close on 20 September 2026."}});
  assert.match(chatVerification.answer,/Supported/);
  assert.ok(chatVerification.citations.length);
  const handoff = await call("/ask",200,{token,body:{documentIds:[document.id],question:"Generate an FAQ in Hindi."}});
  assert.deepEqual(handoff.action,{type:"prepare-transform",outputType:"FAQ Generator",language:"Hindi",documentId:document.id});
  const mismatch = await call("/verify", 200, {token,body:{...check,text:"Applications close on 21 September 2026."}});
  assert.equal(mismatch.claims[0].status,"Contradicted");
  const corrected = await call("/documents/upload", 201, { token, body: { name:"correction.txt", correctsDocumentId:document.id, encoding:"text", content:source.replace("20 September","21 September") } });
  assert.equal(corrected.document.correctsDocumentId, document.id);
  await call("/ask",404,{token:other,body:{documentIds:[document.id,corrected.document.id],question:"What is the deadline?"}});
  const answer = await call("/ask",200,{token,body:{documentIds:[document.id,corrected.document.id],question:"What is the deadline?"}});
  assert.ok(answer.citations.length);
  assert.ok(answer.conversationId);
  await call("/ask/conversations/" + answer.conversationId,404,{token:other});
  const saved = await call("/ask/conversations/" + answer.conversationId,200,{token});
  assert.equal(saved.conversation.turns.length,1);
  assert.ok(saved.conversation.turns[0].citations.length);
  const privateIndex = await call("/ask/conversations?source="+document.id,200,{token:other});
  assert.deepEqual(privateIndex.conversations,[]);
  const ownIndex = await call("/ask/conversations?source="+document.id,200,{token});
  assert.ok(ownIndex.conversations.some(item=>item.id===answer.conversationId));
  await call("/ask",409,{token,body:{documentIds:[document.id],conversationId:answer.conversationId,question:"Show the evidence from the previous answer."}});
  const follow = await call("/ask",200,{token,body:{documentIds:[document.id,corrected.document.id],
    conversationId:answer.conversationId,question:"Show the evidence from the previous answer."}});
  assert.equal(follow.conversationId,answer.conversationId);
  assert.match(follow.answer,/previous answer/);
  assert.deepEqual(follow.citations.map(item=>item.chunkId),answer.citations.map(item=>item.chunkId));
  const general = await call("/ask",200,{token,body:{mode:"general",question:"Hello."}});
  assert.equal(general.mode,"general");
  assert.equal(general.provider,"unavailable");
  assert.deepEqual(general.citations,[]);
  const streamResponse = await fetch(base+"/ask",{
    method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token,Accept:"application/x-ndjson"},
    body:JSON.stringify({question:"What is the deadline?",documentIds:[document.id]})
  });
  assert.match(streamResponse.headers.get("Content-Type"),/application\/x-ndjson/);
  const events = (await streamResponse.text()).trim().split("\n").map(line=>JSON.parse(line));
  assert.equal(events[0].type,"status");
  assert.equal(events.at(-1).type,"answer");
  assert.ok(events.at(-1).result.citations.length);
  const regenerated = await call("/ask",200,{token,body:{
    documentIds:[document.id,corrected.document.id],conversationId:answer.conversationId,
    question:"What is the application deadline?",forkLast:true
  }});
  assert.notEqual(regenerated.conversationId,answer.conversationId);
  const originalConversation = await call("/ask/conversations/"+answer.conversationId,200,{token});
  assert.equal(originalConversation.conversation.turns.length,2);
  const fork = await call("/ask/conversations/"+regenerated.conversationId,200,{token});
  assert.equal(fork.conversation.turns.length,2);
  assert.match(fork.conversation.turns.at(-1).question,/application deadline/);
  const summary = await call("/ask",200,{token,body:{documentIds:[document.id],question:"summarize it"}});
  assert.ok(summary.citations.length);
  assert.equal(summary.sources[0].id, document.id);
  assert.equal(summary.citations[0].documentTitle, document.title);
  const { outputs, failures } = await call("/transformations", 201, { token, body: { documentId:corrected.document.id, outputTypes:["Executive Summary","Presentation Generator"] } });
  assert.equal(outputs.length, 2);
  assert.deepEqual(failures, []);
  const { jobId } = await call("/generation-jobs", 202, { token, body: { documentId:document.id, outputTypes:["FAQ Generator","Officer Brief"], generationMode:"fast" } });
  await call("/generation-jobs/"+jobId, 404, { token:other });
  let job;
  for(let attempt=0;attempt<20;attempt++){
    job=await call("/generation-jobs/"+jobId,200,{token});
    if(job.status==="completed")break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(job.status,"completed");
  assert.deepEqual(job.items.map(item=>item.status),["completed","completed"]);
  assert.equal(job.outputs.length,2);
  assert.ok(job.outputs.every(item => item.generationMode === "fast" && item.provider === "local-source-engine"));
  const strict = await call("/transformations",200,{token,body:{documentId:document.id,outputTypes:["Executive Summary"],generationMode:"model"}});
  assert.equal(strict.outputs.length,0);
  assert.match(strict.failures[0].error,/configured model is unavailable/);
  const offline = await call("/transformations",201,{token,body:{
    documentId:document.id,outputTypes:OUTPUT_TYPES,generationMode:"model",allowSourceFallback:true
  }});
  assert.deepEqual(offline.failures,[]);
  assert.equal(new Set(offline.outputs.map(item=>item.content)).size,OUTPUT_TYPES.length);
  assert.deepEqual(offline.outputs.map(item=>item.outputType),OUTPUT_TYPES);
  assert.ok(offline.outputs.every(item=>item.provider==="local-source-engine" && item.generationWarning && item.citationMap.length));
  const output = outputs[0];
  const artifact = "/transformations/" + output.id;
  const exportRoute = "/exports/" + output.id;
  await call(exportRoute,409,{token,body:{format:"docx"}});
  await call(artifact+"/version",201,{token,body:{content:"Applications close on 21 September 2026."}});
  await call(artifact+"/review",409,{token,body:{status:"Approved",version:1}});
  await call(artifact+"/review",200,{token,body:{status:"Approved",version:2}});
  await stop();
  const dbFile = path.join(data, "db.json");
  const snapshot = JSON.parse(await readFile(dbFile,"utf8"));
  const interrupted = snapshot.generation_jobs.find(item => item.id === jobId);
  interrupted.status = "processing";
  interrupted.claimedAt = "2000-01-01T00:00:00.000Z";
  await writeFile(dbFile,JSON.stringify(snapshot));
  base = await start();
  let recovered;
  for (let attempt = 0; attempt < 35; attempt++) {
    recovered = await call("/generation-jobs/"+jobId,200,{token});
    if (recovered.status === "completed") break;
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  assert.equal(recovered.status,"completed");
  assert.equal(recovered.outputs.length,2);
  assert.equal((await call("/transformations",200,{token})).outputs.length,4+OUTPUT_TYPES.length);
  assert.equal((await call(queued.route,200,{token})).status,"completed");
  assert.equal((await call("/generation-jobs/"+jobId,200,{token})).outputs.length,2);
  const activity = await call("/jobs",200,{token});
  assert.ok(activity.jobs.some(item => item.id === jobId && item.status === "completed"));
  assert.deepEqual((await call("/jobs",200,{token:other})).jobs,[]);
  await call(artifact+"/versions",404,{token:other});
  const { versions } = await call(artifact+"/versions",200,{token});
  assert.deepEqual(versions.map(item=>item.version),[2,1]);
  for(const format of ["docx","pdf","pptx"]){
    const result=await call(exportRoute,200,{token,body:{format}});
    assert.equal(result.encoding,"base64");
    const parsed=await parseUploadedContent({name:result.filename,encoding:result.encoding,content:result.content});
    assert.match(parsed.text,/21 September 2026/,format);
  }
  console.log("MORPH HTTP tests passed.");
} finally {
  await stop();
  await rm(data, { recursive:true, force:true });
}
