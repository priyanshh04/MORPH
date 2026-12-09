const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)],app=$("#app");
const OUTPUTS=["Citizen Simplifier","Officer Brief","Executive Summary","FAQ Generator","WhatsApp Generator","Social Media Generator","Presentation Generator","Voice Script","Press Release","SMS / Alert","Infographic Content","Detailed Report","Key Facts / Statistics","Action Checklist"];
const LANGUAGES=["English","Hindi","Hinglish","Tamil","Telugu","Bengali","Marathi","Gujarati","Kannada","Malayalam","Punjabi","Odia"];
const NAV=[["dashboard","Home"],["documents","My Documents"],["transform","Document Workspace"],["history","History"],["settings","Settings"]];
const CAPABILITIES=[["Document Ingestion","PDF, DOCX, TXT, Markdown and pasted source text."],["Document Intelligence","Claims, entities, dates, numbers, topics and review signals."],["Immune System","Scan source text for prompt-injection-style instructions."],["MORPH Studio","Fourteen source-grounded output formats with audience, tone, channel and language controls."],["Glass Box Traceability","Inspect source evidence attached to an artifact."],["Confidence & Ambiguity","Expose verification scores instead of silently guessing."],["Clearance / Redaction","Create a deterministic sanitized working copy."],["Bias Neutralizer","Create an objective working copy while retaining attribution."],["Ask MORPH","Ask questions against retrieved source chunks."],["Conflict Comparison","Compare two sources for changed information."],["Review & Approval","Approve or request revision before export."],["Versioning & Export","Save versions and export Markdown or JSON with provenance."]];
const draftEdits = new Map();
const state={token:localStorage.getItem("morph_token"),user:null,view:"dashboard",docs:[],outputs:[],analytics:{},activeDoc:null,chat:[],audit:JSON.parse(localStorage.getItem("morph_audit")||"[]"),review:JSON.parse(localStorage.getItem("morph_review")||"{}"),decoy:"",pendingFile:null};
boot();
async function api(path, options = {}) {
  const response = await fetch(path, {
    method: options.method || "GET",
    headers: { "Content-Type":"application/json", ...(state.token ? {Authorization:`Bearer ${state.token}`} : {}) },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => ({}));
    const error = Error(payload.error || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}
async function askStream(body,signal,onProgress) {
  const response = await fetch("/api/ask",{
    method:"POST",signal,headers:{"Content-Type":"application/json",Accept:"application/x-ndjson",
      Authorization:"Bearer "+state.token},body:JSON.stringify(body)
  });
  if (!response.ok) {
    const error = await response.json().catch(()=>({}));
    throw Error(error.error || "The question could not be sent.");
  }
  if (!response.headers.get("Content-Type")?.startsWith("application/x-ndjson")) return response.json();
  let pending = "";
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      pending += value;
      const lines = pending.split("\n");
      pending = lines.pop();
      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === "answer") return event.result;
        if (event.type === "error") throw Error(event.message);
        onProgress(event);
      }
    }
    throw Error("The connection closed before a final answer arrived.");
  } finally {
    await reader.cancel().catch(()=>{});
  }
}

async function boot(){try{state.demoAvailable=(await api("/api/health")).demoAvailable}catch{}if(!state.token)return landing();try{state.user=(await api("/api/me")).user;await refresh();render()}catch(e){localStorage.removeItem("morph_token");state.token=null;landing()}}
async function refresh(){const[d,o,a]=await Promise.all([api("/api/documents"),api("/api/transformations"),api("/api/analytics")]);state.docs=d.documents||[];state.outputs=o.outputs||[];state.analytics=a||{};if(state.activeDoc&&!state.docs.some(x=>x.id===state.activeDoc.id))state.activeDoc=null}
function esc(v=""){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;"}[c]))}
function persist(){localStorage.setItem("morph_audit",JSON.stringify(state.audit.slice(-300)));localStorage.setItem("morph_review",JSON.stringify(state.review))}
function logEvent(action,detail=""){state.audit.push({action,detail,createdAt:new Date().toISOString()});persist()}
function toast(message){const e=$("#toast");if(!e)return;e.textContent=message;e.classList.add("show");clearTimeout(toast.t);toast.t=setTimeout(()=>e.classList.remove("show"),3000)}
function landing() {
  app.innerHTML = `<div class="landing welcome">
    <header class="topbar"><div class="brand"><span class="seal">M</span><b>MORPH</b></div>
      <div class="top-actions"><button class="ghost" data-action="register">Create account</button><button class="primary" data-action="login">Sign in</button></div></header>
    <main class="welcome-content"><header><h1>Verified multilingual<br>document intelligence</h1>
      <p>Read complex sources, check claims against the evidence, and turn documents into drafts for different audiences.</p>
      <button class="primary large" data-action="register">Create a workspace</button></header>
      <div class="capability-grid">
        <section><h2>Understand</h2><p>Ask questions and open the source pages behind the answers.</p></section>
        <section><h2>Verify</h2><p>Compare a claim with the selected source and inspect conflicts.</p></section>
        <section><h2>Transform</h2><p>Generate, review, and export drafts in the format you need.</p></section>
      </div></main></div>`;
  bindGlobal();
}
function authPage(register=false){app.innerHTML=`<main class="auth-page"><section class="panel auth-card"><div class="brand"><span class="seal">M</span><b>MORPH</b></div><div class="eyebrow">SECURE OPERATOR ACCESS</div><h1>${register?"Create operator account":"Sign in"}</h1><p class="muted">${register?"Create a workspace account for source-grounded transformation.":"Authenticate to enter the MORPH command center."}</p>${!register&&state.demoAvailable?`<div class="demo-credentials"><b>Demo Officer</b><span>Email: <code>officer@transformai.gov</code></span><span>Password: <code>Officer@123</code></span><button class="ghost" type="button" data-action="fill-demo">Use demo credentials</button></div>`:""}<form id="authForm">${register?'<label>Name<input name="name" maxlength="100" required></label>':""}<label>Email<input name="email" type="email" required></label><label>Password<input name="password" type="password" minlength="8" required></label><button class="primary full large" type="submit">${register?"Create Account":"Authenticate"} →</button><button class="ghost full" type="button" data-action="back">Back</button></form></section></main>`;bindGlobal()}
function render(){app.innerHTML=`<div class="app-shell"><aside class="sidebar"><div class="brand sidebar-brand"><span class="seal">M</span><div><b>MORPH</b><small>Document intelligence</small></div></div><nav class="nav">${NAV.map(([k,l])=>`<button data-nav="${k}" class="${state.view===k?"active":""}">${l}</button>`).join("")}</nav><section id="jobActivity" aria-live="polite"></section><div class="sidebar-source"><span>ACTIVE SOURCE</span><b>${esc(state.activeDoc?.title||"None loaded")}</b><small>${state.activeDoc?`${esc((state.activeDoc.fileType||"DOC").toUpperCase())} · ${state.activeDoc.pages||1} page(s)`:"New transformation"}</small></div><div class="user-box"><b>${esc(state.user?.name||"Operator")}</b><small>${esc(state.user?.role||"USER")} · ${esc(state.user?.email||"")}</small><button class="ghost full" data-action="logout">Sign out</button></div></aside><main class="main"><header class="main-top"><div><span class="crumb">MORPH / ${esc(pageTitle())}</span><h1>${esc(pageTitle())}</h1><p>${esc(pageSubtitle())}</p></div><div class="top-actions"><span class="session-badge">● VERIFIED SESSION</span><button class="primary" data-action="new">New document</button></div></header>${view()}</main></div>`;bindGlobal();if(state.view==="transform"){switchWorkspaceTab(state.workspaceTab||"outputs");void updateModelStatus()}void updateJobActivity()}
function pageTitle(){return({dashboard:"Home",transform:"Document Workspace",documents:"My Documents",history:"History",features:"Capabilities",analytics:"Operational Analytics",audit:"Audit & Provenance",settings:"System & Security"})[state.view]||"Command Center"}
function pageSubtitle(){return({dashboard:"Understand, verify and transform documents with source evidence.",transform:"Build, inspect and approve source-grounded communication artifacts.",documents:"Every analyzed source and its evidence profile.",history:"Versioned artifacts with factuality, citations and review state.",features:"Tier 1 capabilities plus safe deterministic tools available in this deployment.",analytics:"Usage, quality, language and source/output distribution.",audit:"Local operator events plus artifact provenance and verification history.",settings:"Runtime posture, authentication and safe deployment configuration."})[state.view]||""}
function view(){return({dashboard:homeOverview,transform:studio,documents,history:vault,features,analytics:analyticsView,audit:auditView,settings:settingsView}[state.view]||dashboard)()}
function metric(label,value,tag){return `<div class="metric-card"><span>${esc(tag)}</span><small>${esc(label)}</small><b>${esc(value)}</b></div>`}
function empty(title,text){return `<div class="empty"><div class="empty-mark">◇</div><b>${esc(title)}</b><small>${esc(text||"")}</small></div>`}
function dashboard(){const a=state.analytics||{};return `<section class="metric-grid">${metric("Sources processed",a.documentsProcessed||0,"SOURCE")}${metric("Transformations",a.transformationsGenerated||0,"OPS")}${metric("Artifacts",a.outputsGenerated||0,"OUTPUT")}${metric("Languages",a.languagesUsed||0,"I18N")}${metric("Avg factuality",`${a.averageFactualityScore||0}%`,"VERIFY")}</section><section class="dashboard-grid"><div class="panel"><div class="section-head"><div><div class="eyebrow">CORE PIPELINE</div><h2>Source → intelligence → action</h2></div><button class="ghost" data-action="new">Open MORPH Studio</button></div><div class="flow">${[["01","INGEST","PDF · DOCX · TXT · MD"],["02","UNDERSTAND","CLAIMS · ENTITIES · DATES"],["03","MORPH","14 OUTPUT FORMATS"],["04","VERIFY","FACTUALITY · CITATIONS"],["05","REVIEW","APPROVE · EXPORT"]].map(x=>`<div class="flow-step"><span>${x[0]}</span><b>${x[1]}</b><small>${x[2]}</small></div>`).join("")}</div></div><div class="panel"><div class="section-head"><div><div class="eyebrow">GUARDRAILS</div><h2>Operational status</h2></div><span class="status-pill ok">READY</span></div>${[["Immune pre-flight","Scan source text before ingest"],["Traceability","Citation map per artifact"],["Verification","Unsupported content surfaced"],["Review","Approval state before export"],["Provenance","Fingerprint on exports"]].map(x=>`<div class="status-row"><span class="check">✓</span><div><b>${x[0]}</b><small>${x[1]}</small></div><span class="status-pill ok">ON</span></div>`).join("")}</div></section><section class="panel"><div class="section-head"><div><div class="eyebrow">RECENT SOURCES</div><h2>Source library</h2></div><button class="ghost" data-nav="documents">View all →</button></div>${docTable(state.docs.slice(0,6))}</section>`}
function studio(){const d=state.activeDoc;return `<section class="studio-grid" data-workspace-tab="${esc(state.workspaceTab || "outputs")}"><section class="panel source-panel"><div class="section-head"><div><div class="eyebrow">01 / INGEST</div><h2>Source document</h2></div><span class="status-pill ${d?"ok":""}">${d?.metadata?.quality?.reviewRequired?"NEEDS REVIEW":d?"ANALYZED":"WAITING"}</span></div><button type="button" class="drop" id="drop"><b>Choose a file</b><small>or drop a PDF, Office document, text file, or image. OCR is available for English scans.</small></button><input id="fileInput" type="file" accept=".pdf,.docx,.txt,.md,.markdown,.csv,.xlsx,.pptx,.png,.jpg,.jpeg,.webp"><div class="row source-link"><input id="sourceUrl" type="url" placeholder="https://… article or PDF" aria-label="Public source URL"><button class="ghost" data-action="import-link">Import link</button></div><label class="field-label" for="sourceText">${d?"Extracted text":"Or paste source text"}</label><textarea id="sourceText" placeholder="Paste trusted source material here…">${esc(d?.text||"")}</textarea><div class="row"><input id="department" placeholder="Department" value="${esc(d?.department||"General")}"><button class="primary" data-action="analyze">${d?"Analyze Correction":"Analyze Source"} →</button></div>${d?sourceSummary(d)+`<button class="ghost full" data-action="view-evidence">Read extracted pages</button>`:'<div class="helper">Select a file or paste source material, then analyze it.</div>'}<details class="secondary-tools"><summary>Source tools</summary><div class="special-tools"><div class="tool-title">SOURCE SAFETY & DERIVED VIEWS</div><button data-action="immune">Immune Scan</button><button data-action="redact">Clearance Redaction</button><button data-action="bias">Bias Neutralizer</button><button data-action="decoy">Synthetic Decoy</button></div></details>${state.decoy?`<div class="decoy-box"><span class="status-pill warn">SANDBOX / SYNTHETIC ONLY</span><h3>Honey-Pot Decoy Preview</h3><pre>${esc(state.decoy)}</pre><button class="ghost" data-action="copy-decoy">Copy decoy</button></div>`:""}</section><section class="panel result-panel"><div class="result-tabs"><button data-tab="chat">Understand</button><button data-tab="verify">Verify</button><button data-tab="outputs">Transform</button></div><p id="modelStatus" class="helper" aria-live="polite"></p><details class="controls-panel" ${d&&!state.outputs.some(output=>output.documentIds?.includes(d.id))?"open":""}><summary>Generation settings</summary><div class="controls-body"><div class="form-grid">${select("audience",["Citizen","Officer","Executive","Student","Media","General Public"],"Citizen")}${select("tone",["Formal","Simple","Professional","Friendly","Urgent","Educational"],"Professional")}${select("length",["Short","Medium","Detailed"],"Medium")}${select("channel",["Website","WhatsApp","Email","Social Media","SMS","Presentation","Report","Voice"],"Website")}${select("language",LANGUAGES,"English","full")}<label class="full">Generation mode<select id="generationMode"><option value="model">Model · Ollama</option><option value="fast">Fast · Built-in engine</option></select></label></div><div class="control-title">Artifact formats <button class="text-link" data-action="toggle-outputs">Toggle all</button></div><div class="output-picker">${OUTPUTS.map((x,i)=>`<label class="output-option"><input type="checkbox" name="outputType" value="${esc(x)}" ${i<5?"checked":""}><span>${esc(x)}</span></label>`).join("")}</div><button class="primary large full" data-action="generate" ${d&&!d.metadata?.quality?.reviewRequired?"":"disabled"}>Generate drafts</button></div></details><div id="rightPane">${generated()}</div></section></section>`}
function sourceSummary(d){const i=d.intelligence||{},q=d.metadata?.quality;return `<div class="source-summary">${d.hasOriginal?`<button class="ghost" data-action="preview-original" data-id="${esc(d.id)}">Original file</button>`:""}<div class="eyebrow">ACTIVE SOURCE</div><b>${esc(d.title)}</b>${d.sourceUrl?`<small class="linked-origin">${esc(d.sourceUrl)}</small>`:""}<small>${esc((d.fileType||"TEXT").toUpperCase())} · ${i.wordCount||0} words · ${i.pages||d.pages||1} page(s)</small>${q?`<small>Extraction: ${esc(q.status==="complete"?"Text extracted":q.status)} · ${q.pagesExtracted}/${q.pagesProcessed} pages${q.ocr.length?` · OCR confidence: ${Math.round(Math.min(...q.ocr.map(item=>item.confidence)))}–${Math.round(Math.max(...q.ocr.map(item=>item.confidence)))}%`:""}</small>${q.ocr.length?`<small>Check OCR text against the original for exact wording.</small>`:""}${q.warnings.map(w=>`<small>${esc(w)}</small>`).join("")}`:""}<div class="mini-stats"><span><b>${i.claimCount||0}</b> claims</span><span><b>${i.entityCount||0}</b> entities</span><span><b>${i.citationCount||0}</b> citations</span></div></div>`}
function intelligence(d){const i=d.intelligence||{};const signals=(i.risks||[]).filter(text=>!/<\/?(?:script|form|html|input|style)\b|\bfunction\s*\(/i.test(text)).slice(0,3);return `<div class="intel"><div class="control-title">SOURCE INTELLIGENCE</div><div class="intel-grid"><div><span>WORDS</span><b>${i.wordCount||0}</b></div><div><span>CLAIMS</span><b>${i.claimCount||0}</b></div><div><span>ENTITIES</span><b>${i.entityCount||0}</b></div><div><span>PAGES</span><b>${i.pages||d.pages||1}</b></div></div><div class="chips">${(i.topics||[]).map(x=>`<span class="chip">${esc(x)}</span>`).join("")}</div>${signals.length?`<div class="risk-box"><b>REVIEW SIGNALS</b>${signals.map(x=>`<span>${esc(x.length>200?x.slice(0,197)+"…":x)}</span>`).join("")}</div>`:""}</div>`}
function select(name,items,value,cls=""){return `<label class="${cls}">${esc(name.toUpperCase())}<select id="${esc(name)}">${items.map(x=>`<option ${x===value?"selected":""}>${esc(x)}</option>`).join("")}</select></label>`}
function generated(){const drafts=state.outputs.filter(output=>output.documentIds?.includes(state.activeDoc?.id));const progress=state.generationProgress?.documentId===state.activeDoc?.id?state.generationProgress?.items:[];const status=progress?.length?`<section class="batch-progress" aria-live="polite"><h3>Batch progress</h3><ul>${progress.map(item=>`<li>${esc(item.outputType)} · ${esc(item.status)}${item.error?` — ${esc(item.error)}`:""}</li>`).join("")}</ul></section>`:"";const failures=(state.failedArtifacts||[]).filter(item=>item.request.documentId===state.activeDoc?.id);const retries=failures.map(item=>`<div class="status-row"><span>${esc(item.outputType)}: ${esc(item.error)}</span><button class="ghost" data-action="retry-artifact" data-id="${esc(item.id)}">Retry</button></div>`).join("");return (state.activeDoc?`<p class="active-evidence"><strong>Source:</strong> ${esc(state.activeDoc.title)}</p>`:"")+status+retries+(drafts.length?drafts.map(outputCard).join(""):empty("No artifacts yet","Generate verified artifacts from the active source."))}
function outputCard(output) {
  const id = esc(output.id);
  const review = output.review?.status || "Pending";
  const approved = review === "Approved";
  const action = (key,label,classes="ghost") => `<button class="${classes}" data-action="${key}" data-id="${id}">${label}</button>`;
  const downloads = [["md","Markdown"],["json","JSON"],["txt","Plain text"],["html","HTML"],["docx","Word"],["pdf","PDF"],["pptx","PowerPoint"]];
  const evidence = citationLinks(output.citationMap);
  return `<article class="output-card">
    <header class="output-head"><div><small class="artifact-type">${esc(output.outputType)}</small><h3>${esc(output.title)}</h3></div>
      <span class="review-pill ${approved?"is-approved":""}">${esc(review)}</span></header>
    <div class="output-meta"><span>${esc(output.language||"English")} · ${esc(output.channel||"Website")} · v${esc(output.version||1)}</span>
      <span title="Heuristic match against extracted evidence">${esc(evidenceLabel(output))}</span>
      ${output.generationWarning?`<span class="review-pill" title="${esc(output.generationWarning)}">Source draft</span>`:""}
      ${output.translationFallback?`<span class="review-pill" title="${esc(output.translationWarning||"The requested translation is unavailable.")}">Translation unavailable</span>`:""}</div>
    <label class="sr-only" for="draft-${id}">Edit ${esc(output.title)}</label>
    <textarea id="draft-${id}" class="content-editor" data-output="${id}">${esc(draftEdits.get(output.id) ?? output.content)}</textarea>
    <details class="artifact-evidence"><summary>Source evidence (${output.citationMap?.length||0})</summary>
      ${evidence || `<p>${esc(citationText(output))}</p>`}</details>
    <div class="artifact-toolbar">
      ${action("save","Save version")}${action("approve",approved?"Approved":"Approve","primary")}
      <details class="artifact-menu"><summary>More actions</summary><div>
        ${action("reverify","Re-verify")}${action("version-history","Version history")}${action("regenerate-output","Regenerate")}${action("revise","Request revision")}
      </div></details>
      <details class="artifact-menu"><summary>Download</summary>
        ${approved?`<div>${downloads.map(([format,label])=>action("export-"+format,label)).join("")}</div>`:`<p>Approve this version to enable downloads.</p>`}
      </details>
    </div></article>`;
}
function citationText(o){const map=o.citationMap||[];if(!map.length)return "Source-grounded output; verification completed against source facts.";return map.slice(0,6).map(c=>`[${c.citationId||c.id||"C"}] ${c.page?`page ${c.page}`:"source"}${c.section?` · ${c.section}`:""}`).join(" · ")}
function docTable(docs){if(!docs.length)return empty("No sources","Upload or paste a source in MORPH Studio.");return `<div class="table-wrap"><table class="table"><thead><tr><th>SOURCE</th><th>DEPARTMENT</th><th>STATUS</th><th></th></tr></thead><tbody>${docs.map(d=>`<tr><td><b>${esc(d.title)}</b>${d.sourceUrl?`<small class="linked-origin">${esc(d.sourceUrl)}</small>`:""}<small>${esc((d.fileType||"TEXT").toUpperCase())} · ${d.pages||1} page(s)</small></td><td>${esc(d.department||"General")}</td><td><span class="status-pill ok">${esc(d.status||"Analyzed")}</span></td><td><button class="link-btn" data-action="open-doc" data-id="${esc(d.id)}">Open</button></td></tr>`).join("")}</tbody></table></div>`}
function documents(){return `<section class="panel"><div class="section-head"><div><div class="eyebrow">SOURCE LIBRARY</div><h2>Analyzed sources</h2></div><button class="primary" data-action="new">New document</button></div>${docTable(state.docs)}</section>`}
function evidenceLabel(output) {
  return output.factualityScore === null ? "Bilingual review needed" : "Evidence match " + (output.factualityScore ?? 0) + "%";
}
function vault(){if(!state.outputs.length)return `<section class="panel">${empty("Output Vault is empty","Generate an artifact to create a versioned, verifiable output.")}</section>`;return `<section class="panel"><div class="section-head"><div><div class="eyebrow">OUTPUT VAULT</div><h2>Versioned artifacts</h2></div><span class="status-pill ok">${state.outputs.length} ARTIFACTS</span></div>${state.outputs.map(o=>`<div class="vault-row"><div><b>${esc(o.title)}</b><small>${esc(o.outputType)} · v${o.version||1} · ${esc(o.createdAt)}</small></div><span>${esc(evidenceLabel(o))}</span><button class="link-btn" data-action="inspect-output" data-id="${esc(o.id)}">Inspect</button></div>`).join("")}</section>`}
function features(){return `<section class="feature-grid">${CAPABILITIES.map(c=>`<article class="panel feature"><div class="eyebrow">CAPABILITY</div><h2>${esc(c[0])}</h2><p>${esc(c[1])}</p><span class="status-pill ok">AVAILABLE</span></article>`).join("")}</section>`}
function analyticsView(){const a=state.analytics||{};return `<section class="metric-grid">${metric("Sources processed",a.documentsProcessed||0,"SOURCE")}${metric("Transformations",a.transformationsGenerated||0,"OPS")}${metric("Artifacts",a.outputsGenerated||0,"OUTPUT")}${metric("Citation coverage",`${a.averageCitationCoverage||0}%`,"TRACE")}${metric("Avg factuality",`${a.averageFactualityScore||0}%`,"VERIFY")}</section><section class="panel"><div class="section-head"><div><div class="eyebrow">DISTRIBUTION</div><h2>Operational analytics</h2></div></div><div class="distribution"><div><h3>By output type</h3>${bars(a.byType)}</div><div><h3>By language</h3>${bars(a.byLanguage)}</div><div><h3>By department</h3>${bars(a.byDepartment)}</div></div></section>`}
function bars(obj={}){const entries=Object.entries(obj||{});if(!entries.length)return empty("No data","Generate artifacts to populate analytics.");const max=Math.max(...entries.map(([,v])=>Number(v)||0),1);return entries.slice(0,10).map(([k,v])=>`<div class="bar-row"><span>${esc(k)}</span><div><i style="width:${Math.max(4,(Number(v)||0)/max*100)}%"></i></div><b>${esc(v)}</b></div>`).join("")}
function auditView(){const rows=[...state.audit].reverse();return `<section class="panel"><div class="section-head"><div><div class="eyebrow">AUDIT TRAIL</div><h2>Operator activity</h2></div><button class="ghost" data-action="clear-audit">Clear local events</button></div>${rows.length?`<div class="audit-list">${rows.map(x=>`<div class="audit-row"><span>${esc(new Date(x.createdAt).toLocaleString())}</span><b>${esc(x.action)}</b><small>${esc(typeof x.detail==="string"?x.detail:JSON.stringify(x.detail||{}))}</small></div>`).join("")}</div>`:empty("No local events yet","Actions performed in this browser will appear here.")}<div class="provenance"><div class="eyebrow">ARTIFACT PROVENANCE</div><h2>Traceable outputs</h2>${state.outputs.length?state.outputs.map(o=>`<div class="prov-row"><b>${esc(o.title)}</b><span>v${o.version||1} · ${esc(evidenceLabel(o))}${o.citationCoverage === null ? "" : " · " + (o.citationCoverage || 0) + "% citation coverage"}</span><code>${fingerprint(o)}</code></div>`).join(""):empty("No artifacts","Generate an output to see provenance fingerprints.")}</div></section>`}
function settingsView(){return `<section class="settings-grid"><div class="panel"><div class="eyebrow">RUNTIME</div><h2>Deployment posture</h2><div class="setting-row"><span>API</span><b>/api/*</b></div><div class="setting-row"><span>Session</span><b>${state.user?"Authenticated":"Signed out"}</b></div><div class="setting-row"><span>Storage</span><b>Server database + browser audit cache</b></div><button class="ghost" data-action="health">Check server health</button></div><div class="panel"><div class="eyebrow">DEMO ACCESS</div><h2>Demo Officer</h2><p class="muted">Use the seeded officer account for presentations and local demonstrations.</p><div class="credential-box"><b>officer@transformai.gov</b><code>Officer@123</code></div></div></section>`}
function fingerprint(o){let s=`${o.id}|${o.version||1}|${o.title}|${o.content}`;let h=0;for(let i=0;i<s.length;i++)h=((h<<5)-h+s.charCodeAt(i))|0;return `MORPH-${Math.abs(h).toString(16).padStart(8,"0").toUpperCase()}`}
async function fileToBase64(file){return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>{const result=String(reader.result||"");resolve(result.split(",")[1]||result)};reader.onerror=()=>reject(new Error("Could not read the selected file."));reader.readAsDataURL(file)})}
async function analyze(){const btn=$("[data-action='analyze']"),file=$("#fileInput")?.files?.[0]||state.pendingFile,raw=$("#sourceText")?.value.trim()||"";if(!file&&!raw){toast("Select a document or paste source text first.");return}if(btn){btn.disabled=true;btn.textContent="Analyzing…"}try{let payload={name:file?.name||(state.activeDoc?"Corrected "+state.activeDoc.title+".txt":"Pasted source"),...(!file&&state.activeDoc?{correctsDocumentId:state.activeDoc.id}:{}),type:file?.type||"text/plain",department:$("#department")?.value.trim()||"General",encoding:"text",content:raw};if(file){payload.encoding="base64";payload.content=await fileToBase64(file)}const result=file&&/\.(pdf|png|jpe?g|webp)$/i.test(file.name)&&payload.content.length<8*1024*1024?await runIngestionJob(payload):await api("/api/documents/upload",{method:"POST",body:payload});state.activeDoc=result.document;state.pendingFile=null;logEvent("document.analyze",{documentId:result.document.id,name:result.document.name});await refresh();state.view="transform";render();toast(result.document.metadata?.quality?.reviewRequired?"Extraction needs review. Correct the text before using it.":"Source analyzed successfully.")}catch(e){toast(e.message)}finally{if(btn){btn.disabled=false;btn.textContent="Analyze Source →"}}}
async function generate(retry){const d=state.activeDoc;if(!d){toast("Analyze a source first.");return}const types=retry?[retry.outputType]:$$("input[name='outputType']:checked").map(x=>x.value);if(!types.length){toast("Select at least one output artifact.");return}const btn=$("[data-action='generate']");if(btn){btn.disabled=true;btn.textContent="Generating & verifying…"}try{const request=retry?{...retry.request,outputTypes:types}:{documentId:d.id,outputTypes:types,generationMode:$("#generationMode")?.value||"model",allowSourceFallback:true,audience:$("#audience")?.value,tone:$("#tone")?.value,length:$("#length")?.value,channel:$("#channel")?.value,language:$("#language")?.value};const r=await runGenerationJob(request,btn);state.failedArtifacts=[...(state.failedArtifacts||[]).filter(item=>item.id!==retry?.id),...(r.failures||[]).map(item=>({...item,id:crypto.randomUUID(),request}))];state.outputs=[...(r.outputs||[]),...state.outputs.filter(x=>!(r.outputs||[]).some(y=>y.id===x.id))];logEvent("transformation.generate",{documentId:d.id,count:(r.outputs||[]).length});render();toast(`${r.outputs.length} draft(s) ready${r.failures.length ? ", " + r.failures.length + " failed" : ""}.`)}catch(e){toast(e.message)}finally{if(btn){btn.disabled=false;btn.textContent="Generate & Verify Artifacts →"}}}
async function ask() {
  const input = $("#question"), box = $("#chatLog"), button = $("[data-action='ask']");
  const question = input?.value.trim(), source = state.activeDoc;
  if (!question || !box || !button || state.askPending) return;
  const ids = [source?.id, ...Array.from($("#chatSources")?.selectedOptions || [], option => option.value)].filter(Boolean).slice(0,8).sort();
  const key = ids.join("|");
  if (state.chatKey !== key) {
    state.chat = [];
    state.chatHistory = [];
    state.editLast = false;
    state.conversationId = sessionStorage.getItem(chatStorageKey(key));
    state.chatKey = key;
    box.replaceChildren();
  }
  const forkLast = Boolean(state.editLast && state.conversationId && state.chat.at(-2)?.role === "user");
  state.askPending = true;
  const controller = new AbortController();
  state.askController = controller;
  input.value = "";
  button.disabled = true;
  button.textContent = "Searching…";
  box.insertAdjacentHTML("beforeend", `<div class="msg user">${esc(question)}</div><p class="chat-status" role="status">Searching the selected sources…</p>`);
  try {
    const result = await askStream({question,documentIds:ids,conversationId:state.conversationId,
      mode:$("#askMode")?.value,responseLanguage:$("#askLanguage")?.value,forkLast},controller.signal,event=>{
      const progress = box.querySelector(".chat-status");
      if (!progress) return;
      if (event.type==="preview") progress.textContent = "Draft under review: " + event.text;
      else if (event.type==="first-token") progress.textContent = "Checking the generated answer…";
      else if (event.type==="status") progress.textContent = event.message;
    });
    if (state.chatKey !== key) return;
    if (forkLast) state.chat.splice(-2,2);
    state.editLast = false;
    state.conversationId = result.conversationId;
    if (result.conversationId) sessionStorage.setItem(chatStorageKey(key),result.conversationId);
    const answer = result.answer || "No answer returned.";
    const references = (result.citations || []).map(citation => `${citation.marker || ""} ${citation.documentTitle ? citation.documentTitle + " · " : ""}page ${citation.page || "?"}`).join(" · ");
    const modeLabel = {general:"General AI",combined:"Combined analysis",document:"Document"}[result.mode] || "Document";
    const origin = [result.model || (result.provider === "unavailable" ? "Answer unavailable" :
      result.provider === "local-translation" ? "Offline translation" : "Built-in evidence"),
      result.translationProvider].filter(Boolean).join(" · ");
    const label = modeLabel + " · " + origin + (result.provider === "mixed" ? " + built-in evidence" : "");
    state.chat.push({role:"user",text:question},{role:"ai",text:answer,references,label,citations:result.citations||[],action:result.action});
    if (box.isConnected && forkLast) showChat();
    else if (box.isConnected) box.insertAdjacentHTML("beforeend", `<div class="msg ai">${renderChatAnswer(answer)}<small>${esc([label,references].filter(Boolean).join(" · "))}</small>${citationLinks(result.citations)}${chatAction(result.action)}</div>`);
  } catch (error) {
    if (box.isConnected) {
      input.value = question;
      const message = controller.signal.aborted ? "Answer stopped." : error.message;
      box.insertAdjacentHTML("beforeend", `<p class="chat-error" role="alert">${esc(message)}</p>`);
    }
  } finally {
    box.querySelector(".chat-status")?.remove();
    state.askPending = false;
    state.askController = null;
    const activeButton = $("[data-action='ask']");
    if (activeButton) { activeButton.disabled = false; activeButton.textContent = "Ask"; }
  }
}
async function compare(){const ids=$$("#compareA,#compareB").map(x=>x.value);if(ids.length!==2||!ids[0]||!ids[1]||ids[0]===ids[1]){toast("Choose two different sources.");return}try{const r=await api("/api/documents/compare",{method:"POST",body:{documentIds:ids}});$("#compareResult").innerHTML=`<div class="compare-grid"><div><h3>Added / changed</h3>${listItems(r.addedClauses)}</div><div><h3>Removed / changed</h3>${listItems(r.removedClauses)}</div><div><h3>Changed numbers</h3>${compareValues(r.changedNumbers)}</div><div><h3>Changed dates</h3>${compareValues(r.changedDates)}</div></div>${(r.conflicts||[]).map(conflict=>`<details><summary>${esc(conflict.kinds.join(", "))}</summary><p>Source A, page ${esc(conflict.before.page)} · ${esc(conflict.before.claim)}</p><p>Source B, page ${esc(conflict.after.page)} · ${esc(conflict.after.claim)}</p>${citationLinks([conflict.before,conflict.after])}</details>`).join("")}`;logEvent("document.compare",{documents:ids})}catch(e){toast(e.message)}}
function compareValues(change){return "<h4>Source A only</h4>"+listItems(change?.fromA)+"<h4>Source B only</h4>"+listItems(change?.fromB)}
function listItems(xs=[]){return xs.length?`<ul>${xs.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:`<span class="muted">None detected.</span>`}
async function saveOutput(id){const o=state.outputs.find(x=>x.id===id),content=$(`.content-editor[data-output='${CSS.escape(id)}']`)?.value.trim();if(!o||!content)return;try{const r=await api(`/api/transformations/${id}/version`,{method:"POST",body:{content}});draftEdits.delete(id);o.content=content;o.version=r.version.version;o.review=null;o.factualityScore=r.version.factualityScore;o.citationCoverage=r.version.citationCoverage;logEvent("output.version",{outputId:id,version:o.version});render();toast("Version saved.")}catch(e){toast(e.message)}}
async function reverify(id){try{const r=await api(`/api/transformations/${id}/verify`,{method:"POST"});const o=state.outputs.find(x=>x.id===id);if(o){o.factualityScore=r.factualityScore;o.citationCoverage=r.citationCoverage}logEvent("output.reverify",{outputId:id});render();toast(evidenceLabel(r))}catch(e){toast(e.message)}}
async function exportOutput(id,format){try{const r=await api(`/api/exports/${id}`,{method:"POST",body:{format}});const blob=new Blob([r.encoding==="base64"?Uint8Array.from(atob(r.content),char=>char.charCodeAt(0)):r.content],{type:r.mimeType||"application/octet-stream"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=r.filename;a.click();URL.revokeObjectURL(a.href);logEvent("output.export",{outputId:id,format});toast(`Exported ${r.filename}`)}catch(e){toast(e.message)}}
async function reviewOutput(id,status){const o=state.outputs.find(x=>x.id===id);if(!o)return;const result=await api(`/api/transformations/${encodeURIComponent(id)}/review`,{method:"POST",body:{status,version:o.version}});o.review=result.review;render();toast(`Artifact marked ${status.toLowerCase()}.`)}
function chatAction(action) {
  if (action?.type !== "prepare-transform") return "";
  return '<button class="ghost" data-action="chat-transform" data-source="'+esc(action.documentId)+
    '" data-format="'+esc(action.outputType)+'" data-language="'+esc(action.language)+'">Open Transform</button>';
}

function renderChatAnswer(text) {
  const inline = value => esc(value).replace(/(\x60[^\x60\n]+\x60|\*\*[^*\n]+\*\*)/g, token =>
    token.startsWith("\x60") ? "<code>" + token.slice(1,-1) + "</code>" : "<strong>" + token.slice(2,-2) + "</strong>");
  const blocks = String(text).split(/(\x60\x60\x60[^\n]*\n[\s\S]*?\x60\x60\x60)/g);
  return blocks.map(block => {
    if (block.startsWith("\x60\x60\x60") && block.endsWith("\x60\x60\x60")) {
      return "<pre><code>" + esc(block.slice(block.indexOf("\n")+1,-3).trimEnd()) + "</code></pre>";
    }
    const lines = block.split("\n");
    const divider = lines.findIndex(line=>/^\s*\|?[\s:-]+(?:\|[\s:-]+)+\|?\s*$/.test(line) && line.includes("---"));
    if (divider > 0 && lines.slice(divider-1).every(line=>!line.trim() || line.includes("|"))) {
      const cells = value=>value.trim().replace(/^\||\|$/g,"").split("|").map(cell=>inline(cell.trim()));
      const headers = cells(lines[divider-1]);
      const rows = lines.slice(divider+1).filter(line=>line.trim()).map(cells);
      if (headers.length>1 && rows.length && rows.every(row=>row.length===headers.length)) {
        return lines.slice(0,divider-1).map(inline).join("\n") +
          '<div class="chat-table"><table><thead><tr><th>'+headers.join("</th><th>")+
          "</th></tr></thead><tbody>"+rows.map(row=>"<tr><td>"+row.join("</td><td>")+"</td></tr>").join("")+"</tbody></table></div>";
      }
    }
    return lines.map(line => {
      const heading = line.match(/^#{1,4}\s+(.+)$/);
      return heading ? '<strong class="chat-heading">'+inline(heading[1])+"</strong>" : inline(line);
    }).join("\n");
  }).join("");
}

async function loadRecentChats(select) {
  const source = state.activeDoc?.id;
  try {
    const {conversations} = await api("/api/ask/conversations"+(source ? "?source="+encodeURIComponent(source) : ""));
    if (!select.isConnected || state.activeDoc?.id !== source) return;
    select.replaceChildren(new Option("Choose a conversation",""));
    for (const item of conversations) select.append(new Option(item.title,item.id));
    select.value = state.conversationId || "";
  } catch {
    if (select.isConnected) select.replaceChildren(new Option("History unavailable",""));
  }
}

async function openConversation(id) {
  if (!id || state.askPending) return;
  const {conversation} = await api("/api/ask/conversations/"+encodeURIComponent(id));
  const activeId = state.activeDoc?.id;
  if (state.askPending || (activeId && !conversation.documentIds.includes(activeId))) return;
  state.chatKey = [...conversation.documentIds].sort().join("|");
  state.conversationId = conversation.id;
  state.editLast = false;
  state.chat = conversation.turns.flatMap(turn=>[
    {role:"user",text:turn.question},
    {role:"ai",text:turn.answer,label:turn.model || "Built-in evidence",citations:turn.citations,action:turn.action}
  ]);
  showChat();
  for (const option of $("#chatSources")?.options || []) option.selected = conversation.documentIds.includes(option.value);
  sessionStorage.setItem(chatStorageKey(state.chatKey),id);
}

function chatStorageKey(key) {
  return "morph_chat:" + (state.user?.id || "") + ":" + key;
}

async function restoreChat() {
  const key = state.activeDoc?.id || "";
  if (state.askPending || state.chatKey === key || (key && state.chatKey?.split("|").includes(key))) return;
  state.chat = [];
  state.chatKey = key;
  state.conversationId = sessionStorage.getItem(chatStorageKey(key));
  if (!state.conversationId) return;
  const id = state.conversationId;
  try {
    const {conversation} = await api("/api/ask/conversations/" + encodeURIComponent(id));
    if (state.askPending || state.chatKey !== key || state.conversationId !== id) return;
    state.chat = conversation.turns.flatMap(turn=>[
      {role:"user",text:turn.question},
      {role:"ai",text:turn.answer,label:turn.model || "Built-in evidence",citations:turn.citations,action:turn.action}
    ]);
    if ($("#chatLog")) showChat();
  } catch (error) {
    if (error.status === 404) {
      sessionStorage.removeItem(chatStorageKey(key));
      if (state.conversationId === id) state.conversationId = null;
    }
  }
}

function showChat(){const p=$("#rightPane");if(!p)return;p.innerHTML=`<div class="chat">${state.activeDoc?intelligence(state.activeDoc):""}<p class="active-evidence"><strong>Searching:</strong> ${esc(state.activeDoc?.title || "Choose a source to ask questions")}</p><details class="chat-sources"><summary>Include other sources</summary><select aria-label="Additional sources" id="chatSources" multiple>${state.docs.filter(d=>d.id!==state.activeDoc?.id).map(d=>`<option value="${esc(d.id)}">${esc(d.title)}</option>`).join("")}</select></details><div id="chatLog" aria-live="polite">${state.chat.map(m=>`<div class="msg ${m.role}">${m.role==="ai"?renderChatAnswer(m.text):esc(m.text)}${m.label?`<small>${esc([m.label,m.references].filter(Boolean).join(" · "))}</small>${citationLinks(m.citations)}${chatAction(m.action)}`:""}</div>`).join("")}</div><div class="chat-controls"><label>Answer mode <select id="askMode"><option value="auto">Auto</option><option value="document">Document</option><option value="general">General AI</option><option value="combined">Combined analysis</option></select></label><label>Answer language <select id="askLanguage"><option value="auto">Auto</option><option value="english">English</option><option value="hindi">Hindi</option><option value="assamese">Assamese</option><option value="hinglish">Hinglish</option></select></label><div><button class="ghost" data-action="new-chat">New chat</button> <button class="ghost" data-action="stop-chat">Stop</button> <button class="ghost" data-action="copy-answer">Copy answer</button> <button class="ghost" data-action="edit-question">Edit last question</button> <button class="ghost" data-action="regenerate-answer">Regenerate</button></div><label>Recent chats <select id="recentChats"><option value="">Loading conversations…</option></select></label></div><div class="chat-input"><input id="question" placeholder="Ask about the selected source"><button class="primary" data-action="ask">Ask</button></div></div>`;const input=$("#question");input?.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.isComposing){event.preventDefault();void ask()}});input?.focus();const recent=$("#recentChats");if(recent){recent.onchange=()=>openConversation(recent.value).catch(error=>toast(error.message));void loadRecentChats(recent)}void restoreChat()}
function showCompare(firstId = state.activeDoc?.id, secondId = "") {
  const pane = $("#rightPane");
  if (!pane) return;
  const options = selectedId => state.docs.map(source =>
    `<option value="${esc(source.id)}" ${selectedId===source.id?"selected":""}>${esc(source.title)}</option>`).join("");
  pane.innerHTML = `<section class="compare">
    <h3>Compare two documents</h3>
    <p class="helper">Choose the original as Source A and a revision or related document as Source B.</p>
    <div class="form-grid">
      <label>Source A · Original<select id="compareA"><option value="">Select source</option>${options(firstId)}</select></label>
      <label>Source B · Comparison<select id="compareB"><option value="">Select source</option>${options(secondId)}</select></label>
    </div>
    <details class="secondary-tools"><summary>Upload Source B</summary>
      <div class="row"><input id="compareFile" type="file" aria-label="Source B document" accept=".pdf,.docx,.txt,.md,.markdown,.csv,.xlsx,.pptx,.png,.jpg,.jpeg,.webp">
      <button class="ghost" data-action="upload-compare-source">Analyze and select B</button></div></details>
    <div class="card-actions"><button class="primary" data-action="compare">Compare sources</button></div>
    <div id="compareResult" class="compare-result" aria-live="polite"></div>
  </section>`;
}

async function uploadCompareSource(button) {
  const baseline = $("#compareA")?.value;
  const file = $("#compareFile")?.files[0];
  if (!file) { toast("Choose a file for Source B."); return; }
  button.disabled = true;
  button.textContent = "Analyzing…";
  try {
    const payload = {name:file.name,type:file.type,department:"General",encoding:"base64",content:await fileToBase64(file)};
    const useQueue = /\.(?:pdf|png|jpe?g|webp)$/i.test(file.name) && payload.content.length < 8*1024*1024;
    const result = useQueue ? await runIngestionJob(payload) : await api("/api/documents/upload", {method:"POST",body:payload});
    await refresh();
    if (button.isConnected) {
      showCompare(baseline, result.document.id);
      toast("Source B is ready for comparison.");
    }
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Analyze and select B";
  }
}
function bindGlobal(){document.oninput=event=>{const editor=event.target.closest?.(".content-editor[data-output]");if(editor)draftEdits.set(editor.dataset.output,editor.value)};document.onclick=async e=>{const nav=e.target.closest("[data-nav]");if(nav){state.view=nav.dataset.nav;render();return}const tab=e.target.closest("[data-tab]");if(tab){switchWorkspaceTab(tab.dataset.tab);return}const el=e.target.closest("[data-action]");if(!el)return;const action=el.dataset.action;try{if(action==="login")authPage(false);else if(action==="register")authPage(true);else if(action==="back")landing();else if(action==="fill-demo"){const f=$("#authForm");f.email.value="officer@transformai.gov";f.password.value="Officer@123";toast("Demo credentials filled.")}else if(action==="logout"){draftEdits.clear();localStorage.removeItem("morph_token");state.token=null;state.user=null;state.chat=[];state.chatKey=null;state.conversationId=null;state.askController?.abort();landing()}else if(action==="new"){state.workspaceTab="outputs";state.view="transform";state.activeDoc=null;state.pendingFile=null;state.decoy="";state.chat=[];state.chatHistory=[];state.chatKey=null;render()}else if(action==="view-evidence")await showEvidence(state.activeDoc?.id);else if(action==="evidence-chunk")await showEvidence(el.dataset.doc,el.dataset.chunk);else if(action==="verify-source")await verifySource(el);else if(action==="compare-sources")showCompare();else if(action==="upload-compare-source")await uploadCompareSource(el);else if(action==="import-link")await importLink(el);else if(action==="analyze")await analyze();else if(action==="generate")await generate();else if(action==="retry-artifact"){const retry=state.failedArtifacts?.find(item=>item.id===el.dataset.id);if(retry){el.disabled=true;try{await generate(retry)}finally{el.disabled=false}}}else if(action==="edit-question"||action==="regenerate-answer"){const last=state.chat.at(-2);const input=$("#question");if(!state.askPending&&last?.role==="user"&&input){state.editLast=true;input.value=last.text;input.focus();if(action==="regenerate-answer")await ask();}}else if(action==="copy-answer"){const answer=state.chat.filter(item=>item.role==="ai").at(-1);if(answer){await navigator.clipboard.writeText(answer.text);toast("Answer copied.")}}else if(action==="stop-chat"){state.askController?.abort()}else if(action==="new-chat"){if (!state.askPending){sessionStorage.removeItem(chatStorageKey(state.chatKey || ""));state.conversationId=null;state.editLast=false;state.chat=[];showChat()}}else if(action==="chat-transform"){
  if(state.activeDoc?.id===el.dataset.source){
    switchWorkspaceTab("outputs");
    $(".controls-panel").open=true;
    $$("input[name='outputType']").forEach(input=>{input.checked=input.value===el.dataset.format});
    if ([...$("#language").options].some(option=>option.value===el.dataset.language)) $("#language").value=el.dataset.language;
  }
}else if(action==="ask")await ask();else if(action==="compare")await compare();else if(action==="preview-original")await previewOriginal(el.dataset.id);else if(action==="open-doc"){state.activeDoc=(await api("/api/documents/"+encodeURIComponent(el.dataset.id))).document;state.view="transform";render()}else if(action==="inspect-output"){state.view="transform";render();setTimeout(()=>document.querySelector(`[data-output='${CSS.escape(el.dataset.id)}']`)?.scrollIntoView({behavior:"smooth",block:"center"}),50)}else if(action==="version-history")await showVersions(el.dataset.id);else if(action==="regenerate-output")await regenerateOutput(el.dataset.id);else if(action==="restore-version")await restoreVersion(el.dataset.id, Number(el.dataset.version));else if(action==="save")await saveOutput(el.dataset.id);else if(action==="reverify")await reverify(el.dataset.id);else if(action==="export-md")await exportOutput(el.dataset.id,"md");else if(["export-json","export-txt","export-html","export-docx","export-pdf","export-pptx"].includes(action))await exportOutput(el.dataset.id,action.slice(7));else if(action==="approve"&&draftEdits.has(el.dataset.id)){toast("Save your edits before approving this draft.")}else if(action==="approve")await reviewOutput(el.dataset.id,"Approved");else if(action==="revise")await reviewOutput(el.dataset.id,"Revision Requested");else if(action==="toggle-outputs"){const options=$$("input[name='outputType']");const selectAll=options.some(option=>!option.checked);options.forEach(option=>option.checked=selectAll)}else if(action==="immune"){const text=$("#sourceText")?.value||state.activeDoc?.text||"";const hits=(text.match(/ignore previous|system prompt|developer message|disregard instructions|jailbreak/gi)||[]);toast(hits.length?`Immune scan: ${hits.length} suspicious instruction(s) found.`:"Immune scan: no prompt-injection patterns detected.");logEvent("source.immune_scan",{hits:hits.length})}else if(action==="redact"){const t=$("#sourceText");if(t){t.value=t.value.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,"[REDACTED EMAIL]").replace(/\b\+?\d[\d\s().-]{8,}\d\b/g,"[REDACTED PHONE]");toast("Sanitized working copy prepared locally.");logEvent("source.redaction")}}else if(action==="bias"){const t=$("#sourceText");if(t){t.value=t.value.replace(/\b(obviously|clearly|undoubtedly|always|never)\b/gi,"[NEUTRAL]");toast("Objective working copy prepared locally.");logEvent("source.bias_neutralizer")}}else if(action==="decoy"){state.decoy="SYNTHETIC MORPH DECOY\nThis content is intentionally fabricated for sandbox testing.\nDo not treat it as a trusted source.";render();logEvent("source.synthetic_decoy")}else if(action==="copy-decoy"){await navigator.clipboard?.writeText(state.decoy);toast("Decoy copied.")}else if(action==="clear-audit"){state.audit=[];persist();render();toast("Local audit events cleared.")}else if(action==="health"){const r=await api("/api/health");toast(`Server healthy · provider: ${r.provider} · database: ${r.database}`)}}catch(err){toast(err.message||"Action failed")}};
const fileInput=$("#fileInput");if(fileInput)fileInput.onchange=()=>{state.pendingFile=fileInput.files?.[0]||null;if(state.pendingFile){const t=$("#sourceText");if(t)t.value="";toast(`${state.pendingFile.name} selected. Click Analyze Source.`)}};const drop=$("#drop");if(drop){drop.onclick=()=>fileInput?.click();drop.ondragover=e=>{e.preventDefault();drop.classList.add("active")};drop.ondragleave=()=>drop.classList.remove("active");drop.ondrop=e=>{e.preventDefault();drop.classList.remove("active");state.pendingFile=e.dataTransfer.files?.[0]||null;if(fileInput&&state.pendingFile){const dt=new DataTransfer();dt.items.add(state.pendingFile);fileInput.files=dt.files}toast(state.pendingFile?`${state.pendingFile.name} selected. Click Analyze Source.`:"No file selected.")}};const form=$("#authForm");if(form)form.onsubmit=async e=>{e.preventDefault();const fd=new FormData(form);const reg=!!fd.get("name");try{const r=await api(reg?"/api/auth/register":"/api/auth/login",{method:"POST",body:Object.fromEntries(fd.entries())});state.token=r.token;state.user=r.user;localStorage.setItem("morph_token",state.token);logEvent(reg?"auth.register":"auth.login",{email:r.user.email});await refresh();state.view="dashboard";render();toast("Authenticated successfully.")}catch(err){toast(err.message)}}}

async function showVersions(id) {
  const output = state.outputs.find(item => item.id === id);
  if (!output) return;
  const { versions } = await api("/api/transformations/" + encodeURIComponent(id) + "/versions");
  const dialog = document.createElement("dialog");
  dialog.innerHTML = '<form method="dialog"><button>Close</button></form><h2>Version history</h2>' +
    versions.map(version => `<details><summary>Version ${esc(version.version)} · ${esc(version.createdAt)}</summary><pre>${esc(version.content)}</pre><button data-action="restore-version" data-id="${esc(id)}" data-version="${esc(version.version)}">Restore as new version</button></details>`).join("");
  dialog.addEventListener("close", () => dialog.remove(), { once:true });
  dialog.versions = versions;
  document.body.append(dialog);
  dialog.showModal();
}

async function restoreVersion(id, requestedVersion) {
  const dialog = document.querySelector("dialog[open]");

  const version = dialog?.versions?.find(item => item.version === requestedVersion);
  if (!version) return;
  await api("/api/transformations/" + encodeURIComponent(id) + "/version", { method:"POST", body:{content:version.content} });
  dialog.close();
  await refresh();
  render();
  toast("Restored as a new version. Review before exporting.");
}

async function regenerateOutput(id) {
  const output = state.outputs.find(item => item.id === id);
  if (!output) return;
  const result = await runGenerationJob({
    documentId:output.documentIds[0], documentIds:output.documentIds, outputTypes:[output.outputType], generationMode:output.generationMode || "fast",
    allowSourceFallback:true, audience:output.audience,
    tone:output.tone, length:output.length, channel:output.channel, language:output.requestedLanguage || output.language
  });
  if (!result.outputs?.length) throw Error(result.failures?.[0]?.error || "Regeneration failed.");
  await refresh();
  render();
  toast("Regenerated as a new draft.");
}
async function readJobStatus(route, jobId) {
  try {
    return await api(route + encodeURIComponent(jobId), {signal:AbortSignal.timeout(10000)});
  } catch (error) {
    if (error.status >= 400 && error.status < 500 && error.status !== 429) throw error;
    await new Promise(resolve => setTimeout(resolve, 2000));
    return null;
  }
}

async function runGenerationJob(request, button) {
  const { jobId } = await api("/api/generation-jobs", { method:"POST", body:request });
  const deadline = Date.now() + 20 * 60 * 1000;
  while (Date.now() < deadline) {
    const result = await readJobStatus("/api/generation-jobs/", jobId);
    if (!result) {
      if (button?.isConnected) button.textContent = "Reconnecting…";
      continue;
    }
    const processed = result.items.filter(item => ["completed","failed"].includes(item.status)).length;
    const current = result.items.find(item => item.status === "processing");
    const completed = result.outputs || [];
    const known = new Set(state.outputs.map(output => output.id));
    state.outputs.unshift(...completed.filter(output => !known.has(output.id)));
    const changed = JSON.stringify(state.generationProgress?.items) !== JSON.stringify(result.items);
    state.generationProgress = { documentId: request.documentId, items: result.items };
    if (button?.isConnected) button.textContent = current ? (processed + "/" + result.items.length + " · " + current.outputType) : ("Processed " + processed + "/" + result.items.length);
    const pane = $("#rightPane");
    if (changed && pane && state.activeDoc?.id === request.documentId && $("[data-tab=outputs].active")) {
      const editor = pane.querySelector(".content-editor:focus");
      if (!editor) pane.innerHTML = generated();
    }
    if (result.status === "completed") return result;
    await new Promise(resolve => setTimeout(resolve, 1700));
  }
  throw Error("Generation is still running. Completed artifacts appear in the Output Vault after refreshing.");
}
async function previewOriginal(id) {
  const { original } = await api("/api/documents/" + encodeURIComponent(id) + "/original");
  const bytes = Uint8Array.from(atob(original.content.replace(/^data:[^;]+;base64,/, "")), character => character.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], {type:original.mimeType}));
  const link = document.createElement("a");
  link.href = url;
  if (original.mimeType === "application/octet-stream") link.download = original.name;
  else { link.target = "_blank"; link.rel = "noopener noreferrer"; }
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function runIngestionJob(payload) {
  const { jobId } = await api("/api/ingestion-jobs", { method:"POST", body:payload });
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    const result = await readJobStatus("/api/ingestion-jobs/", jobId);
    if (!result) continue;
    if (result.status === "completed") return result;
    if (result.status === "failed") throw Error(result.error);
    await new Promise(resolve => setTimeout(resolve, 1200));
  }
  throw Error("This upload is still processing. Check the Source Library after refreshing.");
}
let readingJobs = false;
let previousActiveJobs = new Set();

async function updateJobActivity() {
  if (!state.token || readingJobs || !$("#jobActivity")) return;
  readingJobs = true;
  const token = state.token;
  try {
    const { jobs } = await api("/api/jobs");
    if (state.token !== token) return;
    const active = new Set(jobs.filter(job => ["pending","processing"].includes(job.status)).map(job => job.id));
    const finished = jobs.some(job => previousActiveJobs.has(job.id) && !active.has(job.id) || job.documentId && !state.docs.some(doc => doc.id === job.documentId));
    const wasExpanded = $("#jobActivity details")?.open;
    previousActiveJobs = active;
    if (finished) {
      await refresh();
      if (state.token === token && state.view !== "transform") render();
      else if (state.token === token && state.workspaceTab === "outputs") {
        const pane = $("#rightPane");
        if (pane && !pane.contains(document.activeElement)) pane.innerHTML = generated();
      }
    }
    const panel = $("#jobActivity");
    if (!panel || !jobs.length) return;
    const expanded = wasExpanded ? " open" : "";
    panel.innerHTML = "<details" + expanded + "><summary>Jobs (" + active.size + " active)</summary>" + jobs.map(job => {
      const failed = job.items?.filter(item => item.status === "failed").length || 0;
      const status = job.status === "completed" && failed ? "completed with " + failed + " failed" : job.status;
      return "<p>" + esc(job.kind + " · " + status) + (job.error ? "<br>" + esc(job.error) : "") + "</p>";
    }).join("") + "</details>";
  } catch {
    // Existing job view remains available during transient connection failures.
  } finally {
    readingJobs = false;
  }
}
setInterval(() => { void updateJobActivity(); }, 4000);
async function importLink(button) {
  const url = $("#sourceUrl")?.value.trim();
  if (!url) { toast("Enter a public HTTPS article or PDF link."); return; }
  button.disabled = true;
  button.textContent = "Importing…";
  try {
    const { document } = await api("/api/documents/upload", {method:"POST",body:{url,department:$("#department")?.value}});
    state.activeDoc = document;
    state.pendingFile = null;
    state.chat = [];
    state.chatHistory = [];
    state.chatKey = null;
    await refresh();
    render();
    toast("Link imported and selected as the active source.");
  } catch (error) {
    toast(error.message);
  } finally {
    button.disabled = false;
    button.textContent = "Import link";
  }
}
function homeOverview() {
  return `<section class="panel project-intro"><h2>Verified multilingual document intelligence</h2>
    <p>One Source. Every Audience. Every Language.</p>
    <button class="primary" data-action="new">Open a document workspace</button>
    <div class="capability-grid">
      <section><h3>Understand</h3><p>Ask about the selected document and inspect its cited pages.</p></section>
      <section><h3>Verify</h3><p>Check whether a statement is consistent with the source.</p></section>
      <section><h3>Transform</h3><p>Generate, review, and export an audience-specific draft.</p></section>
    </div></section>`;
}

function switchWorkspaceTab(tab) {
  state.workspaceTab = tab;
  const workspace = $(".studio-grid");
  if (!workspace) return;
  workspace.dataset.workspaceTab = tab;
  $$("[data-tab]").forEach(button => {
    const selected = button.dataset.tab === tab;
    button.classList.toggle("active", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  if (tab === "chat") showChat();
  else if (tab === "verify") showVerify();
  else $("#rightPane").innerHTML = generated();
}

function showVerify() {
  $("#rightPane").innerHTML = `<section class="verify-pane"><h3>Check a claim</h3>
    <p class="helper">This check measures consistency with the selected source. Review each evidence match and its limits.</p>
    <p class="active-evidence"><strong>Source:</strong> ${esc(state.activeDoc?.title || "Choose or analyze a document")}</p>
    <label>Statement or passage<textarea id="verifyText" maxlength="16000" placeholder="Paste text to compare with your source"></textarea></label>
    <div class="card-actions"><button class="primary" data-action="verify-source" ${state.activeDoc?"":"disabled"}>Verify against source</button>
    <button class="ghost" data-action="compare-sources">Compare two documents</button></div>
    <div id="verifyReport" aria-live="polite"></div></section>`;
}

async function verifySource(button) {
  const text = $("#verifyText")?.value.trim();
  if (!text || !state.activeDoc) { toast("Choose a source and enter a claim."); return; }
  const target = $("#verifyReport");
  button.disabled = true;
  target.textContent = "Checking the selected source…";
  try {
    const report = await api("/api/verify", {method:"POST",body:{text,documentIds:[state.activeDoc.id]}});
    target.innerHTML = report.claims.length ? report.claims.map(item => `<article class="claim-result">
      <strong>${esc(item.status)}</strong><p>${esc(item.claim)}</p>
      ${item.corroboration?`<p>Supporting source text: ${esc(item.corroboration)}</p>`:""}${item.evidence?`<blockquote>${esc(item.evidence)}</blockquote><button class="ghost" data-action="evidence-chunk"
      data-doc="${esc(item.citation.documentId || state.activeDoc.id)}" data-chunk="${esc(item.citation.chunkId || "")}">Read evidence · page ${esc(item.citation.page)}</button>`:""}
    </article>`).join("") : "No checkable statements found.";
  } catch (error) { target.textContent = error.message; }
  finally { button.disabled = false; }
}

async function showEvidence(documentId, chunkId) {
  if (!documentId) return;
  const { document:source, chunks } = await api("/api/documents/" + encodeURIComponent(documentId) + "/evidence");
  const dialog = document.createElement("dialog");
  dialog.className = "evidence-dialog";
  dialog.innerHTML = `<form method="dialog"><button>Close</button></form><h2>${esc(source.title)}</h2>
    <label>Page or section <select>${chunks.map((chunk,index)=>`<option value="${index}" ${chunk.id===chunkId?"selected":""}>Page ${esc(chunk.page)} · ${esc(chunk.section)}</option>`).join("")}</select></label><pre></pre>`;
  const select = dialog.querySelector("select");
  const show = () => { dialog.querySelector("pre").textContent = chunks[Number(select.value)]?.text || "No extracted text is available."; };
  select.addEventListener("change", show);
  show();
  dialog.addEventListener("close", () => dialog.remove(), {once:true});
  document.body.append(dialog);
  dialog.showModal();
}
function citationLinks(citations = []) {
  return citations.filter(item => item.documentId).map(item =>
    `<button class="ghost citation-link" data-action="evidence-chunk" data-doc="${esc(item.documentId)}" data-chunk="${esc(item.chunkId || "")}">Read ${esc(item.marker || "evidence")} · page ${esc(item.page || "?")}</button>`
  ).join("");
}
async function updateModelStatus() {
  const element = $("#modelStatus");
  try {
    const status = await api("/api/model-status");
    if (element?.isConnected) element.textContent = status.message;
  } catch {
    if (element?.isConnected) element.textContent = "Model status could not be checked.";
  }
}
