import { citedConversationChunks, expandCrossLanguageQuery, planConversation, requestedArtifact, sampleDocumentEvidence } from "../../packages/ai/conversation.js";
import { readLinkSource } from "../../packages/ai/link-source.js";
import { searchPostgresVectors } from "../../packages/database/store.js";
import { compareFacts } from "../../packages/ai/comparison.js";
import { completeEvidenceExcerpt, createEmbedder } from "../../packages/ai/model.js";
import { retrieveHybrid } from "../../packages/ai/retrieval.js";
import { EXPORT_TYPES, renderExport } from "../../packages/shared/export.js";
import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG, OUTPUT_TYPES } from "../../packages/shared/config.js";
import { mutateDb, readDb, id, now, logAudit } from "../../packages/database/store.js";
import { analyzeDocument, chunkDocument, parseUploadedContent, retrieve } from "../../packages/ai/document.js";
import { createProvider, DemoAIProvider, isThesisQuestion, listTemplates } from "../../packages/ai/provider.js";
import { verifyOutput, verifySourceClaims } from "../../packages/ai/verification.js";
import { hashPassword, signToken, verifyPassword, verifyToken } from "./auth.js";
import { ensureSeedData } from "./seed.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const webDir = path.join(root, "apps", "web");
const provider = createProvider();
const fastProvider = new DemoAIProvider();
const embed = CONFIG.llmProvider === "openai" && process.env.EMBEDDING_MODEL ? createEmbedder({
  baseURL: CONFIG.modelBaseUrl, apiKey: CONFIG.openaiApiKey || "local-model",
  model: process.env.EMBEDDING_MODEL, timeout: CONFIG.aiTimeoutMs
}) : null;
const rate = new Map();

await ensureSeedData();
let workingJobs = false;
const jobTimer = setInterval(() => { void processJobs(); void processIngestionJobs(); }, 1500);
let workingIngestion = false;
jobTimer.unref();

const server = http.createServer(async (req, res) => {
  try {
    setSecurityHeaders(res);
    if (rateLimited(req)) return json(res, 429, { error: "Rate limit exceeded" });
    const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
    return await serveStatic(res, url.pathname);
  } catch (error) {
    console.error(error);
    if (res.headersSent) {
      if (!res.writableEnded && res.getHeader("Content-Type")?.startsWith("application/x-ndjson")) {
        res.end(JSON.stringify({type:"error",message:"Ask MORPH could not finish the answer."})+"\n");
      }
      return;
    }
    return json(res, error.message === "Payload too large" ? 413 : 500, {
      error: error.message === "Payload too large" ? error.message : "Internal server error"
    });
  }
});

server.on("clientError", (error, socket) => {
  if (error.code === "ECONNRESET" || !socket.writable) {
    socket.destroy();
    return;
  }
  console.error("HTTP client error:", error.message);
  socket.end("HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
});

server.listen(CONFIG.port, "0.0.0.0", () => console.log(`MORPH running on port ${server.address().port}`));

async function handleApi(req, res, url) {
  const publicRoutes = ["/api/auth/login", "/api/auth/register", "/api/health"];
  const isPublic = publicRoutes.includes(url.pathname);
  const user = isPublic ? null : await requireUser(req, res);
  if (!isPublic && !user) return;
  if (req.method === "OPTIONS") return json(res, 204, {});
  if (req.method === "GET" && url.pathname === "/api/health") {
    return json(res, 200, { ok: true, provider: provider.name, demoAvailable: canSignIn({ id: "user_officer" }), database: CONFIG.databaseUrl ? "postgres" : "json" });
  }
  if (req.method === "POST" && url.pathname === "/api/auth/login") return login(req, res);
  if (req.method === "POST" && url.pathname === "/api/auth/register") return register(req, res);
  if (req.method === "GET" && url.pathname === "/api/me") return json(res, 200, { user });
  if (req.method === "GET" && url.pathname === "/api/templates") return json(res, 200, { templates: listTemplates() });
  if (req.method === "GET" && url.pathname === "/api/documents") return documents(res, user);
  if (req.method === "GET" && /^\/api\/documents\/[^/]+\/evidence$/.test(url.pathname)) return documentEvidence(res, user, url.pathname.split("/")[3]);
  if (req.method === "GET" && url.pathname === "/api/model-status") return modelStatus(res);
  if (req.method === "POST" && url.pathname === "/api/verify") return verifyAgainstSource(req, res, user);
  if (req.method === "GET" && /^\/api\/documents\/[^/]+\/original$/.test(url.pathname)) return originalDocument(res, user, url.pathname.split("/")[3]);
  if (req.method === "GET" && /^\/api\/documents\/[^/]+$/.test(url.pathname)) return documentDetail(res, user, url.pathname.split("/")[3]);
  if (req.method === "GET" && url.pathname === "/api/jobs") return listJobs(res, user);
  if (req.method === "POST" && url.pathname === "/api/ingestion-jobs") return scheduleIngestion(req, res, user);
  if (req.method === "GET" && /^\/api\/ingestion-jobs\/[^/]+$/.test(url.pathname)) return ingestionJob(res, user, url.pathname.split("/")[3]);
  if (req.method === "POST" && url.pathname === "/api/documents/upload") return upload(req, res, user);
  if (req.method === "POST" && url.pathname.match(/^\/api\/documents\/[^/]+\/chat$/)) return chat(req, res, user, url.pathname.split("/")[3]);
  if (req.method === "POST" && url.pathname === "/api/ask") return chat(req,res,user);
  if (req.method === "GET" && url.pathname === "/api/ask/conversations") {
    const state = await readDb();
    const sourceId = url.searchParams.get("source");
    const available = new Set(state.documents.filter(doc=>canAccess(user,doc.uploadedBy)).map(doc=>doc.id));
    const conversations = state.conversations.filter(item=>item.userId===user.id &&
      (sourceId ? item.documentIds.includes(sourceId) : item.documentIds.length===0) &&
      item.documentIds.every(id=>available.has(id)))
      .sort((a,b)=>String(b.turns.at(-1)?.createdAt).localeCompare(String(a.turns.at(-1)?.createdAt)))
      .slice(0,20)
      .map(item=>({id:item.id,title:item.turns[0]?.question.slice(0,100) || "Conversation"}));
    return json(res,200,{conversations});
  }
  if (req.method === "GET" && url.pathname.startsWith("/api/ask/conversations/")) {
    const conversationId = url.pathname.split("/").at(-1);
    const state = await readDb();
    const conversation = state.conversations.find(item=>item.id===conversationId && item.userId===user.id);
    if (!conversation || conversation.documentIds.some(sourceId=>!state.documents.some(doc=>doc.id===sourceId && canAccess(user,doc.uploadedBy)))) {
      return json(res,404,{error:"Conversation not found."});
    }
    return json(res,200,{conversation});
  }
  if (req.method === "POST" && url.pathname === "/api/documents/compare") return compare(req, res, user);
  if (req.method === "GET" && url.pathname === "/api/transformations") return outputs(res, user);
  if (req.method === "POST" && url.pathname === "/api/generation-jobs") return transform(req, res, user, true);
  if (req.method === "GET" && /^\/api\/generation-jobs\/[^/]+$/.test(url.pathname)) return generationJob(res, user, url.pathname.split("/")[3]);
  if (req.method === "POST" && url.pathname === "/api/transformations") return transform(req, res, user);
  if (req.method === "POST" && url.pathname.match(/^\/api\/transformations\/[^/]+\/verify$/)) return reverify(req, res, user, url.pathname.split("/")[3]);
  if (req.method === "POST" && url.pathname.match(/^\/api\/transformations\/[^/]+\/version$/)) return versionOutput(req, res, user, url.pathname.split("/")[3]);
  if (req.method === "GET" && /^\/api\/transformations\/[^/]+\/versions$/.test(url.pathname)) return listVersions(res, user, url.pathname.split("/")[3]);
  if (req.method === "POST" && /^\/api\/transformations\/[^/]+\/review$/.test(url.pathname)) return reviewOutput(req, res, user, url.pathname.split("/")[3]);
  if (req.method === "POST" && url.pathname.match(/^\/api\/exports\/[^/]+$/)) return exportOutput(req, res, user, url.pathname.split("/")[3]);
  if (req.method === "GET" && url.pathname === "/api/analytics") return analytics(res, user);
  return json(res, 404, { error: "Not found" });
}

async function login(req, res) {
  const body = await bodyJson(req);
  const db = await readDb();
  const email = String(body.email || "").trim().toLowerCase();
  const user = db.users.find((u) => u.email.toLowerCase() === email);
  if (!user || !canSignIn(user) || !verifyPassword(body.password || "", user.passwordHash)) return json(res, 401, { error: "Invalid credentials" });
  const token = signToken({ sub: user.id, role: user.role, email: user.email });
  await logAudit(user.id, "login");
  return json(res, 200, { token, user: safeUser(user) });
}

async function register(req, res) {
  const body = await bodyJson(req);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8) {
    return json(res, 400, { error: "A valid email and a password of at least 8 characters are required" });
  }
  const created = await mutateDb((db) => {
    if (db.users.some((u) => u.email.toLowerCase() === email)) return null;
    const user = { id: id("user"), name: String(body.name || "MORPH User").trim().slice(0, 100), email, role: "USER", passwordHash: hashPassword(password), createdAt: now() };
    db.users.push(user);
    return user;
  });
  if (!created) return json(res, 409, { error: "User already exists" });
  return json(res, 201, { token: signToken({ sub: created.id, role: created.role, email: created.email }), user: safeUser(created) });
}

async function documents(res, user) {
  const db = await readDb();
  const visible = db.documents.filter((d) => canAccess(user, d.uploadedBy));
  return json(res, 200, { documents: visible.map((d) => ({ ...d, text: d.text.slice(0, 4000) })) });
}

async function documentDetail(res, user, documentId) {
  const db = await readDb();
  const document = db.documents.find(item => item.id === documentId);
  if (!document || !canAccess(user, document.uploadedBy)) return json(res, 404, { error: "Document not found" });
  return json(res, 200, { document });
}

async function modelStatus(res) {
  if (provider.name === "local-source-engine") return json(res, 200, { state:"limited", message:"Built-in evidence mode" });
  const base = CONFIG.modelBaseUrl ? new URL(CONFIG.modelBaseUrl) : null;
  if (!base || !["127.0.0.1","localhost","[::1]"].includes(base.hostname) || process.env.MORPH_OLLAMA_STRUCTURED !== "true") {
    return json(res, 200, { state:"configured", message:"Model configured" });
  }
  try {
    const response = await fetch(new URL("/api/tags",base), {signal:AbortSignal.timeout(1500), redirect:"error"});
    if (!response.ok) throw Error("Ollama health check failed");
    const { models } = await response.json();
    const installed = name => {
      const tag = name.includes(":") ? name : name + ":latest";
      return models.some(item=>item.name===tag || item.model===tag);
    };
    const askModel = provider.chatModelName || CONFIG.modelName;
    const missing = [...new Set([askModel,CONFIG.modelName])].filter(name=>!installed(name));
    const message = missing.length ? "Missing in Ollama: "+missing.join(", ") : "Ollama ready · Ask "+askModel;
    return json(res,200,{state:missing.length?"unavailable":"ready",message,askModel,artifactModel:CONFIG.modelName});
  } catch {
    return json(res, 200, { state:"unavailable", message:"Ollama is unreachable. Start the local model server or use built-in mode." });
  }
}

async function documentEvidence(res, user, documentId) {
  const db = await readDb();
  const document = db.documents.find(item => item.id === documentId);
  if (!document || !canAccess(user, document.uploadedBy)) return json(res, 404, { error:"Document not found" });
  const chunks = db.document_chunks.filter(chunk => chunk.documentId === document.id)
    .map(({id,page,section,text}) => ({id,page,section,text}));
  return json(res, 200, { document: { id:document.id, title:document.title, sourceUrl:document.sourceUrl }, chunks });
}

async function verifyAgainstSource(req, res, user) {
  const body = await bodyJson(req);
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text || text.length > 16000) return json(res, 400, { error:"Enter between 1 and 16,000 characters to verify." });
  const db = await readDb();
  const ids = [...new Set(Array.isArray(body.documentIds) ? body.documentIds.slice(0,8) : [])];
  if (!ids.length) return json(res, 400, { error:"Choose a source document." });
  const sources = db.documents.filter(doc => ids.includes(doc.id));
  if (sources.length !== ids.length || sources.some(doc => !canAccess(user, doc.uploadedBy))) {
    return json(res, 404, { error:"Document not found" });
  }
  const facts = db.document_facts.filter(fact => ids.includes(fact.documentId));
  if (sources.some(source => source.metadata?.quality?.reviewRequired)) return json(res, 422, {error:"Correct the extracted text before verifying against this source."});
  const report = verifySourceClaims(text, facts);
  return json(res, 200, { method:"source-consistency-heuristic", sources:sources.map(({id,title})=>({id,title})), claims:report.claims });
}

async function originalDocument(res, user, documentId) {
  const db = await readDb();
  const document = db.documents.find(item => item.id === documentId);
  if (!document || !canAccess(user, document.uploadedBy)) return json(res, 404, { error: "Document not found" });
  const original = db.document_originals.find(item => item.documentId === documentId);
  if (!original) return json(res, 404, { error: "No original file is available" });
  return json(res, 200, { original });
}

const previewTypes = { pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", txt: "text/plain", md: "text/plain", markdown: "text/plain", csv: "text/plain" };

async function upload(req, res, user) {
  const body = await bodyJson(req, CONFIG.maxUploadMb * 1.5);
  let source = { ...body, sourceUrl: undefined };
  if (typeof body.url === "string" && body.url.trim()) {
    try { source = { ...await readLinkSource(body.url.trim()), department:body.department }; }
    catch (error) { return json(res, 422, { error: error instanceof TypeError ? "Enter a valid public HTTPS URL." : error.message }); }
  }
  const { code, ...result } = await ingest(source, user);
  return json(res, code, result);
}

async function ingest(body, user, jobId, lease) {
  if (!body.name && !body.content) return { code: 400, error: "Document name or content is required" };
  let parentDocument;
  if (body.correctsDocumentId) {
    const db = await readDb();
    parentDocument = db.documents.find(item => item.id === body.correctsDocumentId);
    if (!parentDocument || !canAccess(user, parentDocument.uploadedBy)) return { code: 404, error: "Document not found" };
    if (body.encoding !== "text") return { code: 400, error: "A correction requires edited text" };
  }
  let parsed;
  try { parsed = await parseUploadedContent(body); }
  catch { return { code: 422, error: "The source could not be parsed. Check the file type and integrity." }; }
  if (!parsed.supported) return { code: 415, error: `Unsupported file type: ${parsed.fileType}` };
  if (!parsed.text) return { code: 422, error: "No usable text was found in the source." };
  const doc = { id: id("doc"), title: parsed.title, name: body.name || parsed.title, text: parsed.text, fileType: parsed.fileType, pages: parsed.pages, department: String(body.department || "General").slice(0, 100), uploadedBy: user.id, metadata: parsed.metadata, createdAt: now(), status: "Analyzed" };
  const keepOriginal = body.encoding === "base64" && typeof body.content === "string" && body.content.length <= 8 * 1024 * 1024;
  doc.hasOriginal = keepOriginal;
  if (parentDocument) {
    doc.correctsDocumentId = parentDocument.id;
    doc.metadata.operatorCorrected = true;
  }
  if (body.sourceUrl) doc.sourceUrl = body.sourceUrl;
  const needsReview = doc.metadata.quality.reviewRequired;
  if (needsReview) doc.status = "Needs review";
  const chunks = chunkDocument(doc.id, doc.text, parsed.pageTexts);
  const analysis = analyzeDocument(doc, chunks);
  doc.intelligence = analysis.intelligence;
  await mutateDb((db) => {
    if (keepOriginal) db.document_originals.push({ id: id("original"), documentId: doc.id, name: doc.name, content: body.content, mimeType: Object.hasOwn(previewTypes, doc.fileType) ? previewTypes[doc.fileType] : "application/octet-stream" });
    if (jobId) {
      const job = db.ingestion_jobs.find(item => item.id === jobId);
      assertLease(job, lease);
      Object.assign(job, { status: "completed", documentId: doc.id, finishedAt: now() });
      delete job.request;
    }
    db.documents.push(doc); db.document_chunks.push(...chunks); db.document_facts.push(...(needsReview ? [] : analysis.facts)); db.document_entities.push(...analysis.entities);
    db.usage_analytics.push({ id: id("metric"), type: "document_uploaded", userId: user.id, department: doc.department, createdAt: now() });
  });
  await logAudit(user.id, "document.upload", { documentId: doc.id, fileType: doc.fileType });
  return { code: 201, document: doc, chunks, facts: needsReview ? [] : analysis.facts, entities: analysis.entities };
}

async function scheduleIngestion(req, res, user) {
  const body = await bodyJson(req, Math.min(CONFIG.maxUploadMb * 1.5, 12));
  if (body.encoding !== "base64" || typeof body.content !== "string" || !body.content) return json(res, 400, { error: "A file is required" });
  const job = await mutateDb(state => {
    if (state.ingestion_jobs.some(item => item.userId === user.id && ["pending", "processing"].includes(item.status))) return null;
    const queued = { id: id("ingest"), userId: user.id, status: "pending", createdAt: now(), request: { ...body, sourceUrl: undefined } };
    state.ingestion_jobs.push(queued);
    return queued;
  });
  if (!job) return json(res, 429, { error: "Wait for the current upload to finish." });
  void processIngestionJobs();
  return json(res, 202, { jobId: job.id });
}

async function listJobs(res, user) {
  const state = await readDb();
  const jobs = [
    ...state.ingestion_jobs.filter(job => job.userId === user.id)
      .map(({ id, status, createdAt, documentId, error }) => ({ id, status, createdAt, documentId, error, kind: "Ingestion" })),
    ...state.generation_jobs.filter(job => job.userId === user.id)
      .map(({ id, status, createdAt, items }) => ({ id, status, createdAt, items, kind: "Generation" }))
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return json(res, 200, { jobs: jobs.filter((job, index) => index < 12 || ["pending", "processing"].includes(job.status)) });
}

async function ingestionJob(res, user, jobId) {
  const db = await readDb();
  const job = db.ingestion_jobs.find(item => item.id === jobId && item.userId === user.id);
  if (!job) return json(res, 404, { error: "Ingestion job not found" });
  const document = db.documents.find(item => item.id === job.documentId);
  return json(res, 200, { status: job.status, error: job.error, document });
}

async function processIngestionJobs() {
  if (workingIngestion) return;
  workingIngestion = true;
  const eligible = item => item.status === "pending" || item.status === "processing" && Date.now() - Date.parse(item.claimedAt) > 10 * 60 * 1000;
  try {
    const snapshot = await readDb();
    if (!snapshot.ingestion_jobs.some(eligible)) return;
    const job = await mutateDb(db => {
      const next = db.ingestion_jobs.find(eligible);
      if (next) Object.assign(next, { status: "processing", claimedAt: now(), lease: id("lease") });
      return next;
    });
    if (!job) return;
    const user = snapshot.users.find(item => item.id === job.userId);
    const result = user && canSignIn(user) ? await ingest(job.request, user, job.id, job.lease) : { error: "Source owner is unavailable." };
    if (result.error) await mutateDb(db => {
      const current = db.ingestion_jobs.find(item => item.id === job.id);
      assertLease(current, job.lease);
      Object.assign(current, { status: "failed", error: result.error, finishedAt: now() });
      delete current.request;
    });
  } catch (error) {
    console.error("Ingestion queue error", error.message);
  } finally {
    workingIngestion = false;
  }
}

async function transform(req, res, user, background = false) {
  const body = await bodyJson(req);
  const db = await readDb();
  const ids = Array.isArray(body.documentIds) ? body.documentIds : [body.documentId];
  const requestedIds = [...new Set(ids.filter(Boolean))];
  if (!requestedIds.length) return json(res, 400, { error: "documentId or documentIds is required" });
  const docs = db.documents.filter((d) => requestedIds.includes(d.id));
  if (docs.length !== requestedIds.length || docs.some((d) => !canAccess(user, d.uploadedBy))) return json(res, 404, { error: "Document not found" });
  if (docs.some(doc => doc.metadata?.quality?.reviewRequired)) return json(res, 422, {error:"Correct the extracted text before generating from this source."});
  const requestedTypes = Array.isArray(body.outputTypes) ? body.outputTypes : [body.outputType || "Citizen Simplifier"];
  const outputTypes = [...new Set(requestedTypes)].filter((type) => OUTPUT_TYPES.includes(type));
  if (!outputTypes.length) return json(res, 400, { error: "No supported output type was requested" });
  if (background) {
    const job = await mutateDb(state => {
      const active = state.generation_jobs.filter(item => item.userId === user.id && ["pending", "processing"].includes(item.status));
      if (active.length >= 3) return null;
      const queued = { id: id("job"), userId: user.id, documentIds: requestedIds, status: "pending", createdAt: now(),
        request: { generationMode: body.generationMode, allowSourceFallback: body.allowSourceFallback === true,
          audience: body.audience, tone: body.tone, length: body.length, channel: body.channel, language: body.language },
        items: outputTypes.map(outputType => ({ outputType, status: "pending" })) };
      state.generation_jobs.push(queued);
      return queued;
    });
    if (!job) return json(res, 429, { error: "Wait for an active generation job to finish." });
    void processJobs();
    return json(res, 202, { jobId: job.id });
  }

  const { outputs, failures } = await generateArtifacts(db, docs, outputTypes, body, user);
  return json(res, outputs.length ? 201 : 200, { outputs, failures });
}

async function generateArtifacts(db, docs, outputTypes, body, user, jobId, lease) {
  const outputs = [];
  const failures = [];
  const generationMode = body.generationMode === "fast" ? "fast" : "model";
  const generator = generationMode === "fast" ? fastProvider : provider;
  const facts = db.document_facts.filter((f) => docs.some((d) => d.id === f.documentId));
  const chunks = db.document_chunks.filter((c) => docs.some((d) => d.id === c.documentId));
  const merged = { ...docs[0], title: docs.map((d) => d.title).join(" + "), text: docs.map((d) => d.text).join("\n\n") };
  let modelIssue;
  for (const outputType of outputTypes) {
    try {
      if (jobId) await setJobItem(jobId, outputType, { status: "processing" }, lease);
      const ai = await generator.transform({ document: merged, facts, chunks, outputType, audience: body.audience || "Citizen", tone: body.tone || "Professional", length: body.length || "Medium", channel: body.channel || "Website", language: body.language || "English", skipModel: Boolean(modelIssue) });
      if (["model-unavailable","model-timeout"].includes(ai.generationIssue)) modelIssue ||= ai.generationIssue;
      const strictModel = body.generationMode === "model" && body.allowSourceFallback !== true;
      const sourceFallback = generationMode === "model" && ai.provider !== "configured-llm";
      const issue = ai.generationIssue === "model-unavailable" ? modelIssue : ai.generationIssue;
      const messages = {
        "no-evidence": "No citable facts were found in this source. Check the extracted text and analyze it again.",
        "model-unavailable": "The configured model is unavailable. Check that Ollama is running and the configured model is present.",
        "model-timeout": "The configured model timed out during this batch.",
        "invalid-model-draft": "The model response did not meet the artifact format or source citation checks.",
        "language-unavailable": "The requested language could not be generated while preserving source facts."
      };
      if (!ai.citationMap?.length || strictModel && (sourceFallback || ai.translationFallback)) {
        const failure = { outputType, status: "failed", error: !ai.citationMap?.length ? messages["no-evidence"] :
          messages[ai.translationFallback ? "language-unavailable" : issue] || "The artifact could not be generated." };
        if (jobId) await setJobItem(jobId, outputType, failure, lease);
        failures.push(failure);
        continue;
      }
      const verification = verifyOutput(ai.content, facts, ai.citationMap || []);
      const output = { id: id("out"), transformationId: id("tr"), documentIds: docs.map((d) => d.id), title: ai.title, outputType, generationMode, audience: body.audience || "Citizen", tone: body.tone || "Professional", length: body.length || "Medium", language: ai.language || "English", requestedLanguage: body.language || "English", translationProvider: ai.translationProvider, translationFallback: ai.translationFallback === true, translationWarning: ai.translationWarning, channel: body.channel || "Website", content: ai.content, provider: ai.provider, model: ai.model, citationMap: ai.citationMap, factualityScore: verification.factualityScore, citationCoverage: verification.citationCoverage, createdBy: user.id, createdAt: now(), version: 1, demo: ai.provider === "demo" };
      if (sourceFallback) output.generationWarning = messages[issue] || "Created a draft directly from source evidence.";
      await mutateDb((wdb) => {
        wdb.transformations.push({ id: output.transformationId, documentIds: output.documentIds, requestedBy: user.id, outputType, createdAt: now() });
        if (jobId) {
          const current = wdb.generation_jobs.find(job => job.id === jobId);
          assertLease(current, lease);
          const item = current.items.find(item => item.outputType === outputType);
          Object.assign(item, { status: "completed", outputId: output.id });
        }
        wdb.generated_outputs.push(output); wdb.transformation_versions.push({ id: id("ver"), outputId: output.id, version: 1, content: output.content, createdBy: user.id, createdAt: now() });
        wdb.verification_results.push({ id: id("verify"), outputId: output.id, ...verification, createdAt: now() });
        wdb.usage_analytics.push({ id: id("metric"), type: "output_generated", userId: user.id, department: docs[0].department, outputType, language: output.language, factualityScore: output.factualityScore, citationCoverage: output.citationCoverage, createdAt: now() });
      });
      outputs.push({ ...output, verification });
    } catch (error) {
      console.error("Artifact generation failed", { outputType, message: error.message });
      const failure = { outputType, status: "failed", error: "Generation failed. Try this artifact again." };
      if (jobId) await setJobItem(jobId, outputType, failure, lease);
      failures.push(failure);
    }
  }
  await logAudit(user.id, "transformation.create", { count: outputs.length });
  return { outputs, failures };
}

async function generationJob(res, user, jobId) {
  const state = await readDb();
  const job = state.generation_jobs.find(item => item.id === jobId && item.userId === user.id);
  if (!job) return json(res, 404, { error: "Generation job not found" });
  const outputIds = new Set(job.items.map(item => item.outputId).filter(Boolean));
  const outputs = state.generated_outputs.filter(item => outputIds.has(item.id));
  return json(res, 200, { status: job.status, items: job.items, outputs, failures: job.items.filter(item => item.status === "failed") });
}

function assertLease(job, lease) {
  if (!job || job.status !== "processing" || job.lease !== lease) throw new Error("Job lease expired");
}

async function setJobItem(jobId, outputType, fields, lease) {
  await mutateDb(state => {
    const job = state.generation_jobs.find(item => item.id === jobId);
    assertLease(job, lease);
    job.claimedAt = now();
    Object.assign(job.items.find(item => item.outputType === outputType), fields);
  });
}

async function processJobs() {
  if (workingJobs) return;
  workingJobs = true;
  try {
    const snapshot = await readDb();
    const eligible = job => job.status === "pending" || job.status === "processing" && Date.now() - Date.parse(job.claimedAt) > 15 * 60 * 1000;
    if (!snapshot.generation_jobs.some(eligible)) return;
    const job = await mutateDb(state => {
      const interrupted = state.generation_jobs.filter(item => eligible(item) && Date.now() - Date.parse(item.createdAt) > 60 * 60 * 1000);
      for (const item of interrupted) {
        item.status = "completed";
        item.finishedAt = now();
        for (const artifact of item.items) if (["pending", "processing"].includes(artifact.status)) {
          Object.assign(artifact, { status: "failed", error: "This interrupted batch expired. Start a new batch to retry." });
        }
      }
      const next = state.generation_jobs.find(eligible);
      if (next) { next.status = "processing"; next.claimedAt = now(); next.lease = id("lease"); }
      return next;
    });
    if (!job) return;
    const state = await readDb();
    const docs = state.documents.filter(item => job.documentIds.includes(item.id));
    const user = state.users.find(item => item.id === job.userId);
    const pending = job.items.filter(item => ["pending", "processing"].includes(item.status));
    if (user && canSignIn(user) && docs.length === job.documentIds.length && docs.every(doc => canAccess(user, doc.uploadedBy))) {
      await generateArtifacts(state, docs, pending.map(item => item.outputType), job.request, user, job.id, job.lease);
    } else {
      for (const item of pending) await setJobItem(job.id, item.outputType, { status: "failed", error: "Source access is no longer available." }, job.lease);
    }
    await mutateDb(db => {
      const current = db.generation_jobs.find(item => item.id === job.id);
      assertLease(current, job.lease);
      current.status = "completed";
      current.finishedAt = now();
    });
  } catch (error) {
    console.error("Generation queue error", error.message);
  } finally {
    workingJobs = false;
  }
}

async function chat(req, res, user, documentId) {
  const body = await bodyJson(req);
  const stop = new AbortController();
  res.once("close",()=>{ if (!res.writableEnded) stop.abort(); });
  const db = await readDb();
  const ids = documentId ? [documentId] : [...new Set(Array.isArray(body.documentIds) ? body.documentIds.slice(0, 8) : [])];
  const previous = body.conversationId && db.conversations.find(item=>item.id===body.conversationId && item.userId===user.id);
  if (body.conversationId && !previous) return json(res,404,{error:"Conversation not found."});
  if (previous && (ids.length !== previous.documentIds.length || ids.some(sourceId=>!previous.documentIds.includes(sourceId)))) {
    return json(res,409,{error:"Start a new conversation after changing sources."});
  }
  const sources = db.documents.filter(document => ids.includes(document.id));
  if (sources.length !== ids.length || sources.some(source => !canAccess(user, source.uploadedBy))) return json(res, 404, { error: "Document not found" });
  if (sources.some(source => source.metadata?.quality?.reviewRequired)) return json(res, 422, {error:"Correct the extracted text before asking about this source."});
  const question = String(body.question || "").trim().slice(0, 2000);
  if (!question) return json(res, 400, { error: "Question is required" });
  const history = (Array.isArray(body.history) ? body.history.slice(-4) : []).filter(item => typeof item?.question === "string" && typeof item?.answer === "string")
    .map(item => ({ question: item.question.slice(0, 900), answer: item.answer.slice(0, 1500) }));
  const forkLast = body.forkLast === true && Boolean(previous?.turns.length);
  const turns = forkLast ? previous.turns.slice(0,-1) : previous?.turns || history;
  const task = planConversation(question,turns,body.mode,Boolean(ids.length));
  if (["english","hindi","assamese","hinglish"].includes(body.responseLanguage)) {
    task.language = body.responseLanguage;
    task.overrideLanguage = body.responseLanguage;
  }
  if (task.mode !== "general" && !ids.length) return json(res,400,{error:"Choose a source for document or combined mode."});
  const chunks = db.document_chunks.filter(chunk => ids.includes(chunk.documentId));
  const query = task.mode === "general" || task.summary ? task.query :
    await expandCrossLanguageQuery(task.query,chunks,task.language,stop.signal);
  const localModel = !!CONFIG.modelBaseUrl && !CONFIG.openaiApiKey;
  const exactEvidence = retrieve(chunks, query);
  const preferEvidence = localModel && workingJobs;
  const {summary:summaryRequest} = task;
  const summaryEvidence = chunks.length <= 6 ? chunks : sampleDocumentEvidence(chunks,summaryRequest ? 12 : 6).slice(0,24);
  const lastEvidence = citedConversationChunks(chunks,turns.at(-1)?.citations);
  const evidence = task.mode === "general" ? [] : task.revision && lastEvidence.length ? lastEvidence :
    task.scopedSummary && exactEvidence.length ? exactEvidence :
    summaryRequest || task.analysis || task.application || (task.language && !exactEvidence.length) || (task.comparison && ids.length > 1) || isThesisQuestion(question) ? summaryEvidence : localModel && (preferEvidence || exactEvidence.length) ? exactEvidence : await retrieveHybrid({ chunks, question: query, lexical: retrieve, embed, embedChunks: embed ? chunks => cachedEmbeddings(chunks) : null, vectorSearch: (chunks, query, vectors, limit) => searchPostgresVectors({ chunks, query, vectors, limit, model: embeddingModelKey(), dimensions: Number(process.env.MORPH_VECTOR_DIMENSIONS || 0) }) });
  const sourceTitles = Object.fromEntries(sources.filter(source=>source.sourceUrl).map(source=>[source.id,source.title]));
  const priorTurn = turns.at(-1);
  if (stop.signal.aborted || res.destroyed) return;
  const stream = req.headers.accept?.split(",").some(value=>value.trim()==="application/x-ndjson");
  const send = event=>{ if (!res.destroyed && !res.writableEnded) res.write(JSON.stringify(event)+"\n"); };
  if (stream) res.writeHead(200,{"Content-Type":"application/x-ndjson; charset=utf-8","Cache-Control":"no-store"});
  if (stream) send({type:"status",message:"Preparing the answer…"});
  let firstTokenMs;
  const onProgress = stream ? event=>{
    if (event.type==="first-token" && firstTokenMs===undefined) firstTokenMs=event.milliseconds;
    send(event);
  } : undefined;
  const claim = task.mode === "document" && question.match(/^verify (?:this claim|whether|that)\s*:?\s*(.+)$/i)?.[1];
  const facts = claim ? db.document_facts.filter(fact=>ids.includes(fact.documentId)) : [];
  const verification = claim ? verifySourceClaims(claim,facts) : null;
  const artifact = task.mode !== "general" && ids.length === 1 ? requestedArtifact(question) : null;
  const language = {hindi:"Hindi",english:"English",hinglish:"Hinglish"}[task.language] || "English";
  const answer = artifact && task.language === "assamese"
    ? {answer:"Assamese is not available for artifact generation. Choose another output language in Transform.",provider:"local-source-engine",citations:[]}
    : artifact
    ? {answer:"Open Transform to review the draft settings, then select Generate drafts.",provider:"local-source-engine",citations:[],
      action:{type:"prepare-transform",outputType:artifact,language,documentId:ids[0]}}
    : task.citations && lastEvidence.length
    ? {answer:"These are the source passages cited in my previous answer.\n\n" +
      priorTurn.citations.slice(0,4).map(citation=>{
        const excerpt = completeEvidenceExcerpt(citation.source || "",450);
        return (excerpt || "Open the source to read the full passage.")+" "+citation.marker;
      }).join("\n\n"),provider:"local-source-engine",citations:priorTurn.citations}
    : verification?.claims.length ? chatVerification(verification.claims)
    : await provider.chat({ question,evidence,history:turns.slice(-4),preferEvidence,summaryRequest,sourceTitles,task,signal:stop.signal,onProgress });
  if (stop.signal.aborted) return;
  const conversationId = forkLast ? id("chat") : previous?.id || id("chat");
  const turn = {question,answer:answer.answer,citations:answer.citations || [],language:task.language,
    mode:task.mode,provider:answer.provider,model:answer.model,translationProvider:answer.translationProvider,action:answer.action,createdAt:now()};
  await mutateDb(state=>{
    const saved = state.conversations.find(item=>item.id===conversationId && item.userId===user.id);
    if (saved) saved.turns = [...saved.turns,turn].slice(-40);
    else state.conversations.push({id:conversationId,userId:user.id,documentIds:ids,createdAt:now(),turns:forkLast ? [...turns,turn].slice(-40) : [turn]});
  });
  await logAudit(user.id, "document.chat", { documentIds: ids });
  const result = {...answer,conversationId,mode:task.mode,firstTokenMs,
    sources:sources.map(({id,title,sourceUrl})=>({id,title,sourceUrl})),
    citations:(answer.citations || []).map(citation=>({...citation,documentTitle:sources.find(source=>source.id===citation.documentId)?.title}))};
  if (!stream) return json(res,200,result);
  send({type:"answer",result});
  return res.end();
}

function chatVerification(claims) {
  const citations = [];
  const lines = claims.map(claim=>{
    const marker = claim.citation?.chunkId ? "["+(citations.length+1)+"]" : "";
    if (marker) citations.push({...claim.citation,marker,source:claim.evidence || ""});
    return claim.status + " — " + claim.claim + (marker ? " " + marker : "");
  });
  return {answer:lines.join("\n"),citations,provider:"local-source-engine"};
}

function embeddingModelKey() {
  return (CONFIG.modelBaseUrl || "default") + "|" + process.env.EMBEDDING_MODEL;
}

async function cachedEmbeddings(chunks) {
  const model = embeddingModelKey();
  const stored = new Map(chunks.filter(chunk => chunk.embedding?.model === model)
    .map(chunk => [chunk.id, chunk.embedding.values]));
  const missing = chunks.filter(chunk => !stored.has(chunk.id));
  const created = new Map();
  for (let offset = 0; offset < missing.length; offset += 25) {
    const batch = missing.slice(offset, offset + 25);
    const vectors = await embed(batch.map(chunk => chunk.text));
    if (vectors.length !== batch.length || vectors.some(vector => !Array.isArray(vector) || !vector.length || !vector.every(Number.isFinite))) {
      throw new Error("Invalid chunk embeddings");
    }
    batch.forEach((chunk, index) => created.set(chunk.id, vectors[index]));
  }
  if (created.size) await mutateDb(db => {
    for (const chunk of db.document_chunks) if (created.has(chunk.id)) {
      chunk.embedding = { model, values: created.get(chunk.id) };
    }
  });
  return chunks.map(chunk => stored.get(chunk.id) || created.get(chunk.id));
}

async function compare(req, res, user) {
  const body = await bodyJson(req); const db = await readDb(); const [a, b] = Array.isArray(body.documentIds) ? body.documentIds : [];
  if (!a || !b || a === b) return json(res, 400, { error: "Two different documentIds are required" });
  const docs = db.documents.filter((d) => d.id === a || d.id === b);
  if (docs.length !== 2 || docs.some((d) => !canAccess(user, d.uploadedBy))) return json(res, 404, { error: "Document not found" });
  const factsA = db.document_facts.filter(fact => fact.documentId === a);
  const factsB = db.document_facts.filter(fact => fact.documentId === b);
  return json(res, 200, compareFacts(factsA, factsB));
}

async function outputs(res, user) {
  const db = await readDb();
  const visible = db.generated_outputs.filter((o) => canAccess(user, o.createdBy));
  const outputIds = new Set(visible.map((o) => o.id));
  return json(res, 200, { outputs: visible.slice().reverse(), verification: db.verification_results.filter((v) => outputIds.has(v.outputId)) });
}

async function reverify(req, res, user, outputId) {
  const db = await readDb(); const output = db.generated_outputs.find((o) => o.id === outputId);
  if (!output || !canAccess(user, output.createdBy)) return json(res, 404, { error: "Output not found" });
  const facts = db.document_facts.filter((f) => output.documentIds.includes(f.documentId));
  const verification = verifyOutput(output.content, facts, output.citationMap || []);
  await mutateDb(wdb => {
    const current = wdb.generated_outputs.find(item => item.id === outputId);
    if (current?.version === output.version) {
      current.factualityScore = verification.factualityScore;
      current.citationCoverage = verification.citationCoverage;
    }
    wdb.verification_results.push({ id:id("verify"), outputId, version:output.version, ...verification, createdAt:now() });
  });
  return json(res, 200, verification);
}

async function listVersions(res, user, outputId) {
  const db = await readDb();
  const output = db.generated_outputs.find(item => item.id === outputId);
  if (!output || !canAccess(user, output.createdBy)) return json(res, 404, { error: "Output not found" });
  const versions = db.transformation_versions.filter(item => item.outputId === outputId)
    .sort((a, b) => b.version - a.version);
  return json(res, 200, { versions });
}

async function versionOutput(req, res, user, outputId) {
  const body = await bodyJson(req); const content = String(body.content || "").trim();
  if (!content) return json(res, 400, { error: "Content is required" });
  if (content.length > 100000) return json(res, 413, { error: "Content is too large" });
  const version = await mutateDb((db) => {
    const out = db.generated_outputs.find((o) => o.id === outputId);
    if (!out || !canAccess(user, out.createdBy)) return null;
    out.version += 1;
    out.content = content;
    out.updatedAt = now();
    out.review = null;
    const facts = db.document_facts.filter(fact => out.documentIds.includes(fact.documentId));
    const verification = verifyOutput(content, facts, out.citationMap || []);
    out.factualityScore = verification.factualityScore;
    out.citationCoverage = verification.citationCoverage;
    db.verification_results.push({ id: id("verify"), outputId, version: out.version, ...verification, createdAt: now() });
    const ver = { id: id("ver"), outputId, version: out.version, content: out.content, createdBy: user.id, createdAt: now() };
    db.transformation_versions.push(ver); return { ...ver, factualityScore: out.factualityScore, citationCoverage: out.citationCoverage };
  });
  if (!version) return json(res, 404, { error: "Output not found" });
  await logAudit(user.id, "transformation.version", { outputId, version: version.version });
  return json(res, 201, { version });
}

async function reviewOutput(req, res, user, outputId) {
  const { status, version } = await bodyJson(req);
  if (!["Approved", "Revision Requested"].includes(status) || !Number.isInteger(version)) {
    return json(res, 400, { error: "A valid review status and version are required" });
  }
  const result = await mutateDb(db => {
    const output = db.generated_outputs.find(item => item.id === outputId);
    if (!output || !canAccess(user, output.createdBy)) return { code: 404, error: "Output not found" };
    if (output.version !== version) return { code: 409, error: "The output has changed. Refresh before reviewing." };
    output.review = { status, version, reviewedBy: user.id, reviewedAt: now() };
    db.audit_logs.push({ id: id("audit"), userId: user.id, action: "output.review", details: { outputId, status, version }, createdAt: now() });
    return { code: 200, review: output.review };
  });
  return json(res, result.code, result.error ? { error: result.error } : { review: result.review });
}

async function exportOutput(req, res, user, outputId) {
  const body = await bodyJson(req).catch(() => ({})); const db = await readDb(); const out = db.generated_outputs.find((o) => o.id === outputId);
  if (!out || !canAccess(user, out.createdBy)) return json(res, 404, { error: "Output not found" });
  if (out.review?.status !== "Approved" || out.review.version !== out.version) return json(res, 409, { error: "Approve the current version before exporting." });
  const format = body.format ?? "md";
  if (!Object.hasOwn(EXPORT_TYPES, format)) return json(res, 400, { error: "Unsupported export format" });
  const filename = `${out.outputType.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-${outputId}.${format}`;
  const content = await renderExport(out, format);
  await logAudit(user.id, "output.export", { outputId, format });
  return json(res, 200, { filename, format, content: Buffer.isBuffer(content) ? content.toString("base64") : content, encoding: Buffer.isBuffer(content) ? "base64" : "text", mimeType: EXPORT_TYPES[format] });
}

async function analytics(res, user) {
  const db = await readDb();
  const outputs = db.generated_outputs.filter((o) => canAccess(user, o.createdBy));
  const documents = db.documents.filter((d) => canAccess(user, d.uploadedBy));
  const transformations = db.transformations.filter((t) => canAccess(user, t.requestedBy));
  const avg = key => {
    const scores = outputs.map(output=>output[key]).filter(Number.isFinite);
    return Math.round(scores.reduce((sum,score)=>sum+score,0) / Math.max(1,scores.length));
  };
  return json(res, 200, { documentsProcessed: documents.length, transformationsGenerated: transformations.length || outputs.length, outputsGenerated: outputs.length, languagesUsed: [...new Set(outputs.map((o) => o.language))].length, averageFactualityScore: avg("factualityScore"), averageCitationCoverage: avg("citationCoverage"), byType: group(outputs, "outputType"), byLanguage: group(outputs, "language"), byDepartment: group(documents, "department"), monthlyUsage: group(outputs.map((o) => ({ month: o.createdAt.slice(0, 7) })), "month") });
}

async function requireUser(req, res) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, ""); const payload = verifyToken(token);
  if (!payload) { json(res, 401, { error: "Authentication required" }); return null; }
  const db = await readDb(); const user = db.users.find((u) => u.id === payload.sub);
  if (!user || !canSignIn(user)) { json(res, 401, { error: "User session is no longer valid" }); return null; }
  return safeUser(user);
}

function canSignIn(user) {
  if (user.id !== "user_admin" && user.id !== "user_officer") return true;
  return !CONFIG.isProduction && String(process.env.SEED_DEMO ?? "true").toLowerCase() === "true";
}

function canAccess(user, ownerId) { return user && (user.role === "ADMIN" || user.id === ownerId); }
function safeUser(user) { const { passwordHash, ...safe } = user; return safe; }

async function bodyJson(req, maxMb = 2) {
  let data = "";
  for await (const chunk of req) {
    data += chunk;
    if (Buffer.byteLength(data) > maxMb * 1024 * 1024) throw new Error("Payload too large");
  }
  try { return data ? JSON.parse(data) : {}; } catch { throw new Error("Invalid JSON payload"); }
}

async function serveStatic(res, pathname) {
  const clean = pathname === "/" ? "/index.html" : pathname;
  const target = path.normalize(path.join(webDir, clean));
  if (target !== webDir && !target.startsWith(`${webDir}${path.sep}`)) return json(res, 403, { error: "Forbidden" });
  try {
    const bytes = await readFile(target);
    const type = target.endsWith(".css") ? "text/css" : target.endsWith(".js") ? "text/javascript" : "text/html";
    res.writeHead(200, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": target.endsWith("index.html") ? "no-cache" : "public, max-age=3600" });
    return res.end(bytes);
  } catch {
    const html = await readFile(path.join(webDir, "index.html"));
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }); return res.end(html);
  }
}

function json(res, status, payload) {
  if (res.headersSent) return;
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(status === 204 ? "" : JSON.stringify(payload));
}

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("X-Frame-Options", "DENY"); res.setHeader("Referrer-Policy", "same-origin");
  res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
}

function rateLimited(req) {
  const key = req.socket.remoteAddress || "local";
  const bucket = rate.get(key) || { count: 0, at: Date.now() };
  if (Date.now() - bucket.at > 60_000) Object.assign(bucket, { count: 0, at: Date.now() });
  bucket.count += 1;
  rate.set(key, bucket);
  if (rate.size > 10000) {
    const cutoff = Date.now() - 60_000;
    for (const [address, entry] of rate) if (entry.at < cutoff) rate.delete(address);
  }
  return bucket.count > 240;
}

function group(items, key) { return items.reduce((acc, item) => { const label = item[key] || "Unknown"; acc[label] = (acc[label] || 0) + 1; return acc; }, {}); }
