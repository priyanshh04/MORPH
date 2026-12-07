import { createCanvas } from "@napi-rs/canvas";
import PDFDocument from "pdfkit";
import { once } from "node:events";
import assert from "node:assert/strict";
import { DemoAIProvider } from "../packages/ai/provider.js";
import { parseUploadedContent, analyzeDocument, chunkDocument, retrieve } from "../packages/ai/document.js";
import { performance } from "node:perf_hooks";

process.env.MORPH_OCR_LANGS ||= "eng";
function normalize(text) {
  return text.normalize("NFC").replace(/\s+/gu," ").trim();
}
function distance(left,right) {
  let row=Array.from({length:right.length+1},(_,i)=>i);
  for (const [i,value] of left.entries()) {
    const next=[i+1];
    for (const [j,target] of right.entries()) next.push(Math.min(row[j+1]+1,next[j]+1,row[j]+Number(value!==target)));
    row=next;
  }
  return row[right.length];
}
async function formatPDF(draw) {
  const pdf=new PDFDocument({size:"A4",margin:40});
  const bytes=[];
  pdf.on("data",part=>bytes.push(part));
  draw(pdf);
  pdf.end();
  await once(pdf,"end");
  return Buffer.concat(bytes);
}
async function run(name, bytes, reference, bands) {
  const start=performance.now();
  const result=await parseUploadedContent({name,encoding:"base64",content:bytes.toString("base64")});
  const expected=normalize(reference), actual=normalize(result.text);
  const offsets=bands.map(band=>actual.indexOf(normalize(band)));
  console.log(JSON.stringify({name, pages:result.pages, cer:Number((distance([...expected],[...actual])/expected.length).toFixed(4)),
    expectedOrder:offsets.every((value,index)=>value>=0 && (index===0||value>offsets[index-1])),
    exactBandsFound:offsets.filter(offset=>offset>=0).length, bands:bands.length, quality:result.metadata.quality.status,recoveredTables:result.metadata.quality.recoveredPdfTables,
    ocr:result.metadata.quality.ocr, milliseconds:Math.round(performance.now()-start)}));
  return result;
}

const labels=[
  "Community Library Notice",
  "Registration opens on Monday.",
  "The library opens Monday through Friday.",
  "Registration costs INR 250.",
  "Please bring your membership card.",
  "Applications close on 18 March 2027."
];
const canvas=createCanvas(1240,1754), ctx=canvas.getContext("2d");
ctx.fillStyle="#ffffff";ctx.fillRect(0,0,canvas.width,canvas.height);
ctx.fillStyle="#191919";ctx.font="42px Arial";
labels.forEach((line,index)=>ctx.fillText(line,85,150+95*index));
const scan=await formatPDF(pdf=>pdf.image(canvas.toBuffer("image/png"),0,0,{width:595}));
await run("english-scan-page.pdf",scan,labels.join("\n"),labels);

const columns=["North region office","North applications open Monday.","South region office","South applications open Tuesday.","Inventory item | Quantity","Notebooks | 24","Pens | 37"];
const digital=await formatPDF(pdf=>{
  pdf.fontSize(13);
  pdf.text(columns[0],40,60,{width:240}).text(columns[1],40,84,{width:240});
  pdf.text(columns[2],315,60,{width:240}).text(columns[3],315,84,{width:240});
  ["Inventory item","Notebooks","Pens"].forEach((text,index)=>pdf.text(text,40,170+index*24,{width:240}));
  ["Quantity","24","37"].forEach((text,index)=>pdf.text(text,315,170+index*24,{width:140}));
});
const parsed = await run("columns-and-table.pdf",digital,columns.join("\n"),columns);
assert.equal(parsed.metadata.quality.recoveredPdfTables,1);
const doc = { id:"layout-fixture", ...parsed };
const chunks = chunkDocument(doc.id,doc.text,doc.pageTexts);
const row = analyzeDocument(doc,chunks).facts.find(fact=>fact.claim==="Notebooks | 24");
assert.equal(row?.page,1);
const question = "How many notebooks are there?";
const answer = await new DemoAIProvider().chat({question,evidence:retrieve(chunks,question)});
assert.match(answer.answer,/Notebooks: 24/);
assert.equal(answer.citations[0].chunkId,row.chunkId);
console.log(JSON.stringify({tableQuestion:question,answer:answer.answer,citedPage:answer.citations[0].page}));

const threeColumns = ["Resource | Quantity | Location","Guides | 54 | North shelf","Maps | 16 | West shelf","Folders | 28 | East shelf"];
const threeColumnPdf = await formatPDF(pdf=>{
  const columns = [["Resource","Guides","Maps","Folders"],["Quantity","54","16","28"],["Location","North shelf","West shelf","East shelf"]];
  columns.forEach((column,index)=>column.forEach((value,row)=>pdf.text(value,45+index*155,65+row*23,{width:148})));
});
const three = await run("three-column-stock.pdf",threeColumnPdf,threeColumns.join("\n"),threeColumns);
assert.equal(three.metadata.quality.recoveredPdfTables,1);
assert.equal(normalize(three.text),normalize(threeColumns.join("\n")));
const stockChunks = chunkDocument("stock-fixture",three.text,three.pageTexts);
const stockQuestion = "How many guides are there?";
const stockAnswer = await new DemoAIProvider().chat({question:stockQuestion,evidence:retrieve(stockChunks,stockQuestion)});
assert.match(stockAnswer.answer,/Guides: 54/);
assert.ok(stockAnswer.citations[0].source.includes("Guides | 54 | North shelf"));
console.log(JSON.stringify({tableQuestion:stockQuestion,answer:stockAnswer.answer,citedPage:stockAnswer.citations[0].page}));