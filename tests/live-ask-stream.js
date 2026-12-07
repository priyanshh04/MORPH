import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const folder = await mkdtemp(path.join(os.tmpdir(),"morph-ask-stream-"));
const child = spawn(process.execPath,["--env-file=.env","apps/api/server.js"],{
  env:{...process.env,PORT:"0",NODE_ENV:"test",SEED_DEMO:"false",DATABASE_URL:"",EMBEDDING_MODEL:"",MORPH_DATA_DIR:folder},
  stdio:["ignore","pipe","inherit"]
});
try {
  const port = await new Promise((resolve,reject)=>{
    let buffer="";
    const timer = setTimeout(()=>reject(Error("App did not start.")),30000);
    child.stdout.on("data",bytes=>{
      buffer += bytes;
      const port = buffer.match(/running on port (\d+)/)?.[1];
      if(port){clearTimeout(timer);resolve(port);}
    });
    child.once("exit",code=>{clearTimeout(timer);reject(Error("App exited "+code));});
  });
  const base = "http://127.0.0.1:"+port+"/api";
  let token;
  const post = async (route,body,accept="application/json") => {
    const response = await fetch(base+route,{method:"POST",body:JSON.stringify(body),signal:AbortSignal.timeout(110000),
      headers:{"content-type":"application/json",accept,connection:"close",...(token&&{authorization:"Bearer "+token})}});
    assert.ok(response.ok,route+" returned "+response.status);
    return response;
  };
  token=(await (await post("/auth/register",{email:"stream-test@example.test",password:"Synthetic-Stream-123"})).json()).token;
  const {document}=await (await post("/documents/upload",{name:"notice.txt",
    content:"Library applications close on 21 September 2026. Residents must include proof of residence."})).json();
  const response=await post("/ask",{question:"When do library applications close?",documentIds:[document.id]},"application/x-ndjson");
  const events=(await response.text()).trim().split("\n").map(line=>JSON.parse(line));
  const result=events.at(-1).result;
  assert.ok(events.some(event=>event.type==="first-token" && event.milliseconds>=0));
  assert.equal(result.provider,"configured-llm");
  assert.match(result.answer,/21 September 2026/);
  assert.ok(result.citations.length);
  const kinds=events.map(item=>item.type);
  console.log(JSON.stringify({test:"stream-request",model:result.model,firstTokenMs:result.firstTokenMs,events:kinds,citations:result.citations.length}));
} finally {
  if (child.exitCode===null && !child.signalCode){const exited=once(child,"exit");child.kill();await exited;}
}
