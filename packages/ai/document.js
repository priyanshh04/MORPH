import { existsSync } from "node:fs";
import path from "node:path";
import { restorePdfTables, numericTableRow } from "./pdf-layout.js";
import { assessExtraction } from "./extraction-quality.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { extractOffice } from "./office.js";
import { id, now } from "../database/store.js";
import { PDFParse } from "pdf-parse";
import mammoth from "mammoth";
import { createWorker } from "tesseract.js";

const STOP = new Set("the and for with from this that have will are was were has into shall should would could about above below where which when what who whom your their there here been being through using under over such not its also than then them they our out use can may per via a an as is of to in on at by or be it if how why does did do these those whose document source information table contents page".split(" "));
const MAX_OCR_IMAGES = 20;
const IMAGE_TYPES = new Set(["png", "jpg", "jpeg", "webp"]);
const MAX_OCR_TEXT = 50000;

export function normalizeText(text = "") {
  const raw = String(text).replace(/\r/g, "").replace(/\u00a0/g, " ");
  const lines = raw.split("\n").map(cleanLine).filter(Boolean);
  return lines.join("\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").replace(/([^.!?:;])\n(?=[a-z])/g, "$1 ").trim();
}
function cleanLine(line) {
  let s = String(line).replace(/\s+/g, " ").trim(); if (!s) return "";
  const dots = (s.match(/[.·•_–—-]/g) || []).length; const nums = (s.match(/\b\d+(?:\.\d+)*\b/g) || []).length; const words = s.split(/\s+/).length;
  if (dots >= 5 && (dots / Math.max(1, s.length) > .08 || nums >= Math.max(1, Math.floor(words / 3)))) return "";
  if (/^(?:page|contents|table of contents|chapter)\s*(?:\d+)?$/i.test(s)) return "";
  if (/^(?:\d+\.){1,8}\s*$/.test(s)) return "";
  return s.replace(/[.·•_–—-]{3,}/g, " ").trim();
}

export async function parseUploadedContent({ name = "Pasted source", type = "text/plain", content = "", encoding = "text" }) {
  const ext = name.split(".").pop()?.toLowerCase(); const supported = (["pdf","docx","txt","md","markdown","csv","xlsx","pptx"].includes(ext) || IMAGE_TYPES.has(ext)) || type.includes("text"); let clean = ""; let parser = "text-extractor";
  let pageTexts;
  let nativePdfPages = 0;
  let recoveredPdfTables = 0;
  let ocrSections = [];
  const warnings = [];
  let ocrImageCount = 0;
  let ocrTextLength = 0;
  try {
    if (encoding === "base64") {
      const buffer = Buffer.from(String(content).replace(/^data:[^;]+;base64,/, ""), "base64");
      if (ext === "pdf") {
        const p = new PDFParse({ data: buffer });
        try {
          const parsed = await p.getText();
          pageTexts = parsed.pages.map(({ num, text }) => ({ page: num, text: normalizeText(text) }));
          nativePdfPages = pageTexts.filter(page => page.text).length;
          parser = "pdf-parse";
          recoveredPdfTables = await restorePdfTables(buffer,pageTexts,warnings);
          const ocr = await extractPdfImageText(p, pageTexts, warnings);
          ocrSections = ocr.sections;
          ocrImageCount = ocr.imageCount;
          ocrTextLength = ocr.text.length;
          if (ocr.text) {
            for (const page of pageTexts) {
              page.text = [page.text, ...ocr.sections.filter(section => section.page === page.page).map(section => section.text)].filter(Boolean).join("\n\n");
            }
            parser = "pdf-parse+ocr";
          }
          clean = pageTexts.map(page => page.text).filter(Boolean).join("\n\n");
        } finally {
          await p.destroy();
        }
      } else if (ext === "xlsx" || ext === "pptx") {
        pageTexts = await extractOffice(buffer, ext);
        clean = pageTexts.map(page => page.text).filter(Boolean).join("\n\n");
        parser = ext + "-xml";
      } else if (ext === "docx") { const parsed = await mammoth.extractRawText({ buffer }); clean = normalizeText(parsed.value || ""); parser = "mammoth-docx"; }
      else if (IMAGE_TYPES.has(ext)) {
        ocrImageCount = 1;
        ocrSections = await recognizeImages([{ data: buffer, page: 1 }], warnings);
        clean = ocrSections.map(section => section.text).join("\n");
        ocrTextLength = clean.length;
        parser = "tesseract";
      } else clean = normalizeText(buffer.toString("utf8"));
    } else clean = normalizeText(content);
  } catch (e) { throw new Error(`Could not parse ${ext || "document"}: ${e.message}`); }
  const emptyPages = pageTexts?.filter(page => !page.text).map(page => page.page) || (clean ? [] : [1]);
  const pageCount = pageTexts?.length || 1;
  const quality = { nativePdfPages, recoveredPdfTables, status: !clean ? "empty" : emptyPages.length || warnings.length ? "partial" : "complete", pagesProcessed: pageCount, pagesExtracted: pageCount - emptyPages.length, emptyPages, characterCount: clean.length, wordCount: clean.split(/\s+/).filter(Boolean).length, ocr: ocrSections.map(({ page, confidence }) => ({ page, confidence })), warnings };
  return { title: inferTitle(clean,name), text: clean, fileType: ext || "txt", supported, pages: pageTexts?.length || 1, pageTexts, metadata:{quality:assessExtraction(clean, quality),originalName:name,mimeType:type,parser,ocrImageCount,ocrTextLength,ocrEnabled:encoding === "base64" && (ext === "pdf" || IMAGE_TYPES.has(ext))} };
}

async function extractPdfImageText(parser, pages, warnings) {
  const images = [];
  const scannedPages = pages.filter(page => !page.text).map(page => page.page);
  if (scannedPages.length > MAX_OCR_IMAGES) warnings.push("Some scanned pages exceed the OCR processing limit.");
  if (scannedPages.length) {
    try {
      const screenshots = await parser.getScreenshot({ partial: scannedPages.slice(0, MAX_OCR_IMAGES), desiredWidth: 1600, imageBuffer: true, imageDataUrl: false });
      images.push(...screenshots.pages.map(page => ({ data: page.data, page: page.pageNumber })));
    } catch {
      warnings.push("Scanned pages could not be rendered for OCR.");
    }
  }
  const digitalPages = pages.filter(page => page.text).map(page => page.page);
  if (digitalPages.length && images.length < MAX_OCR_IMAGES) {
    try {
      const result = await parser.getImage({ partial: digitalPages, imageThreshold: 120, imageBuffer: true, imageDataUrl: false });
      for (const page of result.pages) {
        for (const image of page.images) {
          if (images.length >= MAX_OCR_IMAGES) break;
          if (image.width >= 120 && image.height >= 80 && image.data?.length && image.data.length <= 12 * 1024 * 1024) {
            images.push({ data: image.data, page: page.pageNumber });
          }
        }
      }
    } catch {
      warnings.push("Embedded PDF images could not be extracted.");
    }
  }
  const sections = await recognizeImages(images, warnings);
  return { sections, imageCount: images.length, text: sections.map(section => section.text).join("\n") };
}

async function recognizeImages(images, warnings) {
  if (!images.length) return [];
  let worker;
  let timer;
  const sections = [];
  let remaining = MAX_OCR_TEXT;
  let expired = false;
  let rejectWorker;
  const workerFailure = new Promise((_, reject) => { rejectWorker = reject; });
  const work = async () => {
    const languages = activeOcrLanguages(process.env.MORPH_OCR_LANGS);
    const langPath = process.env.MORPH_OCR_LANG_PATH;
    const rawPacks = langPath && languages.split("+").every(language =>
      /^[a-z0-9_]+$/i.test(language) && existsSync(path.join(langPath,language + ".traineddata")));
    worker = await createWorker(languages, undefined, {
      ...(langPath ? { langPath, ...(rawPacks ? { gzip:false } : {}) } : {}),
      errorHandler: error => rejectWorker(new Error(String(error)))
    });
    if (expired) { await worker.terminate(); return; }
    for (const image of images) {
      if (expired || remaining <= 0) break;
      try {
        const bytes = await prepareOcrImage(Buffer.from(image.data));
        let result = await worker.recognize(bytes);
        if (result.data.confidence < 75) {
          const bitmap = await loadImage(bytes);
          if (bitmap.height > bitmap.width && (bitmap.height / bitmap.width > 2 || result.data.confidence < 45) && bitmap.height * bitmap.width < 12000000) {
            for (const angle of [-Math.PI / 2, Math.PI / 2]) {
              if (expired) break;
              const canvas = createCanvas(bitmap.height, bitmap.width);
              const context = canvas.getContext("2d");
              context.translate(canvas.width / 2, canvas.height / 2);
              context.rotate(angle);
              context.drawImage(bitmap, -bitmap.width / 2, -bitmap.height / 2);
              const candidate = await worker.recognize(canvas.toBuffer("image/png"));
              if (candidate.data.confidence > result.data.confidence && candidate.data.text.trim().length >= 8) result = candidate;
              if (result.data.confidence >= 85) break;
            }
          }
        }
        if (expired) break;
        const text = normalizeText(result.data.text).slice(0, remaining);
        if (text) sections.push({ page: image.page, text, confidence: result.data.confidence });
        else warnings.push("OCR found no readable text on page " + image.page + ".");
        remaining -= text.length;
      } catch {
        if (!expired) warnings.push("OCR failed on page " + image.page + ".");
      }
    }
  };
  try {
    await Promise.race([work(), workerFailure, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error("OCR timed out")), 60000);
    })]);
  } catch {
    expired = true;
    warnings.push("OCR could not finish. Check the image quality and OCR language configuration.");
  } finally {
    clearTimeout(timer);
    if (worker) await worker.terminate();

  }
  return sections;
}
async function prepareOcrImage(bytes) {
  let bitmap;
  try { bitmap = await loadImage(bytes); }
  catch { return bytes; }
  const maxDimension = 2600;
  const edge = Math.max(bitmap.height, bitmap.width);
  if (edge <= maxDimension) return bytes;
  const scale = maxDimension / edge;
  const canvas = createCanvas(Math.max(1,Math.round(bitmap.width*scale)),Math.max(1,Math.round(bitmap.height*scale)));
  const context = canvas.getContext("2d");
  context.fillStyle = "white";
  context.fillRect(0,0,canvas.width,canvas.height);
  context.drawImage(bitmap,0,0,canvas.width,canvas.height);
  return canvas.toBuffer("image/png");
}

function inferTitle(text,name){const first=text.split("\n").map(x=>x.trim()).find(Boolean);return first&&first.length<160?first.replace(/^#+\s*/,""):name.replace(/\.[^.]+$/,"");}

export function chunkDocument(documentId, text, pageTexts = [{ page: 1, text }]) {
  const chunks = [];
  for (const { page, section, text: pageText } of pageTexts) {
    const blocks = normalizeText(pageText).split("\n");
    const sentences = blocks.some(numericTableRow) ? blocks.flatMap(line => numericTableRow(line) ? [line] : splitSentences(line)) : splitSentences(blocks.join("\n"));
    let buffer = "";
    for (const sentence of sentences) {
      if (numericTableRow(sentence)) {
        if (buffer) chunks.push(makeChunk(documentId,chunks.length,page,buffer,section));
        chunks.push(makeChunk(documentId,chunks.length,page,sentence,section || "Table"));
        buffer = "";
        continue;
      }
      const candidate = buffer ? `${buffer} ${sentence}` : sentence;
      if (buffer && candidate.length > 1100) {
        chunks.push(makeChunk(documentId, chunks.length, page, buffer, section));
        buffer = sentence;
      } else {
        buffer = candidate;
      }
    }
    if (buffer) chunks.push(makeChunk(documentId, chunks.length, page, buffer, section));
  }
  return chunks;
}
function splitSentences(block){return String(block).replace(/\s+/g," ").trim().split(/(?<=[.!?])\s+(?=[A-Z0-9])/).filter(Boolean);}
function makeChunk(documentId,index,page,text,section){return{id:id("chunk"),documentId,index,page,section:section||detectSection(text,index),text,createdAt:now()};}
function detectSection(text,i){if(i===0)return"Title / Overview";if(/eligib|qualif|beneficiar|applicant|customer|buyer|audience/i.test(text))return"Audience / Eligibility";if(/deadline|close|last date|submit|apply|due|by \d/i.test(text))return"Dates / Deadlines";if(/budget|INR|₹|\$|€|£|amount|fund|benefit|revenue|sales|profit|price|cost/i.test(text))return"Financial / Metrics";if(/risk|alert|emergency|urgent|warning|hazard|suspend|closed/i.test(text))return"Risk / Advisory";return"Source Section";}

export function analyzeDocument(doc,chunks){const text=normalizeText(doc.text);const tableRows=chunks.filter(chunk=>numericTableRow(chunk.text)).map(chunk=>chunk.text);const prose=tableRows.length?text.split("\n").filter(line=>!numericTableRow(line)).join("\n"):text;const sentences=[...tableRows,...splitSentences(prose).map(s=>s.trim()).filter(isUsableClaim)];const facts=rankClaims(sentences).slice(0,60).map((claim,idx)=>{const owning=findBestChunk(claim,chunks);return{id:id("fact"),documentId:doc.id,claim,citationId:`C${idx+1}`,page:owning?.page||1,section:owning?.section||"Source",chunkId:owning?.id,confidence:factConfidence(claim),createdAt:now()};});const entities=extractEntities(text,doc.id);const dates=uniqueMatches(text,/\b(?:\d{1,2}\s+)?(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+20\d{2}\b|\b\d{1,2}[/-]\d{1,2}[/-]20\d{2}\b|\b(?:19|20)\d{2}\b/gi);const numbers=uniqueMatches(text,/(?:(?:INR|USD|EUR|GBP|₹|\$|€|£)\s?[-+]?\d[\d,]*(?:\.\d+)?(?:\s?(?:crore|lakh|million|billion|thousand))?|\b[-+]?\d[\d,]*(?:\.\d+)?\s?(?:crore|lakh|million|billion|thousand|%|days|units?|items?|orders?|sales|reviews?|stars?)\b)/gi);return{facts,entities,intelligence:{wordCount:text.split(/\s+/).filter(Boolean).length,pages:doc.pages,detectedLanguage:/[\u0900-\u097F]/.test(text)?"Hindi / Indic":"English",claimCount:facts.length,entityCount:entities.length,citationCount:(text.match(/\[\d+\]/g)||[]).length||Math.min(5,facts.length),topics:topTerms(text).slice(0,12),dates,numbers,risks:facts.filter(f=>/risk|urgent|alert|emergency|must|deadline|suspended|closed/i.test(f.claim)).slice(0,8).map(f=>f.claim)}};}
function isUsableClaim(s){const t=String(s).replace(/\s+/g," ").trim();return t.length>=20&&t.length<=1200&&!/^[\d\s.,:;\-–—]+$/.test(t)&&!/^\s*(?:table of contents|contents|page|chapter)\b/i.test(t)&&!/\.\.\.\s*\d+$/i.test(t);}
function rankClaims(sentences){const seen=new Set();return sentences.map((s,i)=>({s,i,score:claimScore(s)})).sort((a,b)=>b.score-a.score||a.i-b.i).filter(x=>{const k=normalizeText(x.s);if(seen.has(k))return false;seen.add(k);return true;}).map(x=>x.s);}
function claimScore(s){let n=5;if(/\b(?:19|20)\d{2}\b|\d[/-]\d|\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/i.test(s))n+=5;if(/INR|USD|EUR|GBP|₹|\$|€|£|crore|lakh|%|amount|budget|benefit|fund|revenue|sales|profit|price|cost|rating|score/i.test(s))n+=5;if(/must|shall|required|eligible|apply|submit|deadline|budget|launched|released|sold|purchased/i.test(s))n+=5;if(/\.\.\.|·|•/.test(s))n-=20;return n;}
function factConfidence(s){return /\d|must|shall|eligible|deadline|budget|launched|released|sold|price|rating/i.test(s)?0.95:0.88;}
function findBestChunk(claim,chunks){const terms=tokenize(claim);let best=chunks[0],bestScore=-1;for(const chunk of chunks){const ct=tokenize(chunk.text);const n=[...terms].reduce((sum,t)=>sum+(ct.has(t)?1:0),0);if(n>bestScore){bestScore=n;best=chunk;}}return best;}
function extractEntities(text,documentId){const m=[...text.matchAll(/\b(?:[A-Z][a-z]+|[A-Z]{2,})(?:\s+(?:[A-Z][a-z]+|[A-Z]{2,})){0,5}\b/g)].map(x=>x[0]).filter(x=>x.length>2&&!/^(The|This|That|When|What|Where|Which|Issued|Section|Source|Table|Contents)$/.test(x));return[...new Set(m)].slice(0,40).map(name=>({id:id("entity"),documentId,name,type:classifyEntity(name),createdAt:now()}));}
function classifyEntity(name){if(/Department|Ministry|Authority|Organisation|Organization|Company|Inc|Ltd/i.test(name))return"Organization";if(/India|District|Block|State|City|Country|Coastal/i.test(name))return"Location";return"Entity";}
function tokenize(text){return new Set((String(text).toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)||[]).filter(x=>x.length>1&&!STOP.has(x)));}
function topTerms(text){const c={};for(const w of String(text).toLowerCase().match(/[a-z]{4,}/g)||[])if(!STOP.has(w))c[w]=(c[w]||0)+1;return Object.entries(c).sort((a,b)=>b[1]-a[1]).map(([w])=>w);}
function uniqueMatches(text,re){re.lastIndex=0;return[...new Set(String(text).match(re)||[])];}
function unique(a){return[...new Set(a)];}

export function retrieve(chunks,question,limit=10){const q=tokenize(question);const raw=String(question).toLowerCase();const intent=/\bhow many\b|\bnumber of\b|\bcount of\b|\btotal number\b/.test(raw)?"count":/\b(?:total|sum|combined|altogether|aggregate)\b/.test(raw)?"sum":/\b(?:when|date|year|released|release|launched|started|introduced|announced|premiered)\b/.test(raw)?"date":/\b(?:how much|amount|budget|revenue|sales|profit|income|price|cost|value)\b/.test(raw)?"amount":/\b(?:deadline|last date|closing|close|due|apply|submit)\b/.test(raw)?"deadline":/\b(?:eligible|eligibility|qualif|beneficiar|audience|customer|buyer|who can)\b/.test(raw)?"eligibility":"general";const scored=chunks.map(chunk=>{const hay=chunk.text.toLowerCase();const terms=tokenize(hay);let score=0;for(const t of q){if(terms.has(t))score+=5;else if(hay.includes(t))score+=1;}if(intent==="count"&&/\b(?:total|number|count|there are|consists|comprises|includes)\b/i.test(hay))score+=18;if(intent==="sum"&&/\b(?:total|sum|combined|altogether|aggregate)\b/i.test(hay))score+=15;if(intent==="date"&&/\b(?:19|20)\d{2}\b|January|February|March|April|May|June|July|August|September|October|November|December|released|launched|introduced|premiered/i.test(hay))score+=15;if(intent==="amount"&&/INR|USD|EUR|GBP|₹|\$|€|£|revenue|sales|profit|income|amount|budget|price|cost|value/i.test(hay))score+=15;if(intent==="deadline"&&/deadline|close|last date|apply|submit|due|by\b/i.test(hay))score+=15;if(intent==="eligibility"&&/eligible|eligibility|qualif|beneficiar|audience|customer|buyer/i.test(hay))score+=15;return{...chunk,score};}).sort((a,b)=>b.score-a.score||a.index-b.index);return scored.filter(x=>x.score>0).slice(0,limit);}

export function activeOcrLanguages(configured = "eng") {
  const enabled = configured.split("+").map(language=>language.trim().toLowerCase())
    .filter(language=>/^[a-z0-9_]+$/.test(language) && language !== "hin" && language !== "devanagari");
  return [...new Set(enabled)].join("+") || "eng";
}