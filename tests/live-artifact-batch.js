import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { OUTPUT_TYPES } from "../packages/shared/config.js";

const savedSourceTitle = process.argv[2];
let source = {
  title: "Library service update",
  text: "The Millbrook Library reading room will close on 12 January 2027 for maintenance. Online renewals will remain available during the closure. The library will reopen on 19 January 2027. Members may renew books using their library card number. The returns desk will remain open on weekdays. The work covers 24 desks and 3 reading areas."
};
if (savedSourceTitle) {
  const database = JSON.parse(await readFile(path.join(process.env.MORPH_DATA_DIR || "data","db.json"),"utf8"));
  source = database.documents.find(document => document.title.toLowerCase().includes(savedSourceTitle.toLowerCase()));
  assert.ok(source,"The specified saved source was not found.");
}

const store = await mkdtemp(path.join(os.tmpdir(),"morph-live-batch-"));
const server = spawn(process.execPath,["apps/api/server.js"],{
  env:{...process.env,PORT:"0",NODE_ENV:"test",DATABASE_URL:"",MORPH_DATA_DIR:store,SEED_DEMO:"false"},
  stdio:["ignore","pipe","inherit"]
});
const exited = once(server,"exit");
try {
  const port = await new Promise((resolve,reject)=>{
    let buffer = "";
    const timeout = setTimeout(()=>reject(Error("MORPH startup timed out.")),30000);
    server.stdout.on("data",chunk=>{
      buffer += chunk;
      const match = buffer.match(/running on port (\d+)/);
      if (match) { clearTimeout(timeout); resolve(match[1]); }
    });
    server.once("error",error=>{clearTimeout(timeout);reject(error);});
    server.once("exit",code=>{clearTimeout(timeout);reject(Error("MORPH exited with code "+code));});
  });
  let token;
  async function call(route,status,body) {
    const response = await fetch("http://127.0.0.1:"+port+"/api"+route,{
      method:body ? "POST" : "GET",
      headers:{"Content-Type":"application/json",...(token ? {Authorization:"Bearer "+token} : {})},
      body:body ? JSON.stringify(body) : undefined,
      signal:AbortSignal.timeout(60000)
    });
    const result = await response.json();
    assert.equal(response.status,status,result.error || route);
    return result;
  }
  ({token} = await call("/auth/register",201,{email:"batch@example.test",password:"Fixture-Password-123"}));
  const {document} = await call("/documents/upload",201,{name:source.title+".txt",content:source.text});
  const {jobId} = await call("/generation-jobs",202,{
    documentId:document.id,outputTypes:OUTPUT_TYPES,generationMode:"model",allowSourceFallback:true,language:"English"
  });
  let job, processed = 0;
  const deadline = Date.now()+23*60*1000;
  do {
    try {
      job = await call("/generation-jobs/"+jobId,200);
    } catch (error) {
      if (!(error instanceof TypeError) && error.name !== "TimeoutError") throw error;
      if (server.exitCode !== null || server.signalCode) throw error;
      await delay(1500);
      continue;
    }
    const finished = job.items.filter(item=>["completed","failed"].includes(item.status));
    for (const item of finished.slice(processed)) {
      const artifact = job.outputs.find(output=>output.id===item.outputId);
      console.log(item.outputType+" | "+(artifact?.provider || item.status)+(artifact?.generationWarning || item.error ? " | "+(artifact?.generationWarning || item.error) : ""));
    }
    processed = finished.length;
    if (job.status !== "completed") await delay(1200);
  } while (job?.status !== "completed" && Date.now()<deadline);
  assert.equal(job.status,"completed");
  assert.deepEqual(job.failures,[]);
  assert.deepEqual(job.outputs.map(output=>output.outputType),OUTPUT_TYPES);
  assert.equal(new Set(job.outputs.map(output=>output.content.trim())).size,OUTPUT_TYPES.length);
  for (const output of job.outputs) {
    assert.equal(output.language,"English");
    assert.ok(output.content.trim(),output.outputType);
    assert.deepEqual(
      new Set(output.content.match(/\[\d+\]/g)),
      new Set(output.citationMap.map(citation=>citation.marker)),
      output.outputType
    );
    assert.ok(output.citationMap.length && output.citationMap.every(citation=>citation.documentId===document.id && citation.chunkId),output.outputType);
  }
  const modelCount = job.outputs.filter(output=>output.provider==="configured-llm").length;
  assert.ok(modelCount,"All artifacts fell back to source drafts. Check the live model.");
  console.log(OUTPUT_TYPES.length+" distinct cited artifacts passed ("+modelCount+" from the live model).");
} finally {
  if (server.exitCode===null && server.signalCode===null) { server.kill(); await exited; }
  await rm(store,{recursive:true,force:true});
}
