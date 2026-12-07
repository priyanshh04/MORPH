import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const { MORPH_BASE_URL, MORPH_TEST_EMAIL, MORPH_TEST_PASSWORD } = process.env;
if (!MORPH_BASE_URL || !MORPH_TEST_EMAIL || !MORPH_TEST_PASSWORD) {
  throw new Error("Set MORPH_BASE_URL and credentials for a dedicated staging account using MORPH_TEST_EMAIL and MORPH_TEST_PASSWORD.");
}
const origin = new URL(MORPH_BASE_URL);
if (origin.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(origin.hostname)) {
  throw Error("Use HTTPS for a remote staging target.");
}
let token;
async function request(route, expected, body) {
  const res = await fetch(new URL("/api/" + route, origin), {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "error",
    signal: AbortSignal.timeout(120000)
  });
  assert.equal(res.status, expected, route);
  return res.json();
}
const health = await request("health", 200);
assert.equal(health.database, "postgres");
assert.equal(health.provider, "configured-llm-with-local-fallback");
token = (await request("auth/login", 200, { email: MORPH_TEST_EMAIL, password: MORPH_TEST_PASSWORD })).token;
const nonce = randomUUID();
const ids = [];
for (const [index, date] of ["21 September 2026", "24 September 2026"].entries()) {
  const { document } = await request("documents/upload", 201, {
    name: "staging-smoke-" + nonce + "-" + index + ".txt",
    content: "Synthetic notice " + (index + 1) + ". Applications close on " + date + ". Eligible schools may apply for INR 50,000."
  });
  ids.push(document.id);
}
const { jobId } = await request("generation-jobs", 202, { documentIds: ids, outputTypes: ["Executive Summary"] });
let state;
const deadline = Date.now() + 180000;
do {
  state = await request("generation-jobs/" + jobId, 200);
  if (state.status === "completed") break;
  await new Promise(resolve => setTimeout(resolve, 2000));
} while (Date.now() < deadline);
assert.equal(state.status, "completed");
const output = state.outputs?.[0];
assert.equal(output?.provider, "configured-llm", "Generation must use the configured inference endpoint");
assert.ok(output.citationMap.length);
const question = "What deadlines appear in the two notices?";
const first = await request("ask", 200, { documentIds: ids, question });
assert.equal(first.provider, "configured-llm");
const follow = await request("ask", 200, {
  documentIds: ids, question: "What is the later deadline?", history: [{ question, answer: first.answer }]
});
assert.equal(follow.provider, "configured-llm");
assert.ok(follow.citations.length);
assert.match(follow.answer, /24 September 2026/);
await request("transformations/" + output.id + "/review", 200, { status: "Approved", version: output.version });
const file = await request("exports/" + output.id, 200, { format: "pdf" });
assert.equal(Buffer.from(file.content, "base64").subarray(0, 5).toString(), "%PDF-");
console.log("Staging PostgreSQL, configured inference, queued generation, multi-source follow-up, and PDF export passed.");
