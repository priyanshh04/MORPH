import { activeOcrLanguages } from "../packages/ai/document.js";
import { restoreNumericTableRows } from "../packages/ai/pdf-layout.js";
import { frameArtifact } from "../packages/ai/model.js";
import { verifySourceClaims } from "../packages/ai/verification.js";
import { assessExtraction } from "../packages/ai/extraction-quality.js";
import { preservesEvidenceTokens, hasRequestedScript, hasGroundedCriticalValues } from "../packages/ai/language-control.js";
import { isPublicAddress, extractArticle } from "../packages/ai/link-source.js";
import { completeEvidenceExcerpt, readStructuredDraft } from "../packages/ai/model.js";
import { compareFacts } from "../packages/ai/comparison.js";
import JSZip from "jszip";
import { retrieveHybrid } from "../packages/ai/retrieval.js";
import { renderExport } from "../packages/shared/export.js";
import { OUTPUT_TYPES } from "../packages/shared/config.js";
import assert from "node:assert/strict";
import { analyzeDocument, chunkDocument, parseUploadedContent, retrieve } from "../packages/ai/document.js";
import { planConversation, requestedListLength, splitCompoundQuestion } from "../packages/ai/conversation.js";
import { createProvider, DemoAIProvider } from "../packages/ai/provider.js";
import { verifyOutput } from "../packages/ai/verification.js";
import { hashPassword, verifyPassword, signToken, verifyToken } from "../apps/api/auth.js";

const sample = "Welfare Notification 2026\nThe Department of Social Welfare launched the Suraksha Benefit Scheme on 1 August 2026. Eligible households with annual income below INR 2,50,000 may apply. Applications close on 20 September 2026. [1] Section: Eligibility.";
const parsed = await parseUploadedContent({ name: "sample.txt", content: sample });
assert.equal(parsed.fileType, "txt");
const empty = await parseUploadedContent({ name: "weather-alert.txt", content: "   " });
assert.equal(empty.text, "", "Empty uploads must never produce sample content");
assert.ok(parsed.text.includes("Suraksha"));
const doc = { id: "doc_test", ...parsed };
const chunks = chunkDocument(doc.id, doc.text);
assert.ok(chunks.length >= 1);
const analysis = analyzeDocument(doc, chunks);
assert.ok(analysis.facts.length >= 3);
assert.ok(analysis.entities.some((e) => e.name.includes("Department")));
assert.ok(analysis.intelligence.dates.includes("1 August 2026"));
assert.ok(analysis.intelligence.numbers.some((n) => n.includes("2,50,000")));
const evidence = retrieve(chunks, "What is the deadline?", 2);
assert.ok(evidence.length > 0);
const provider = createProvider();
const output = await provider.transform({ document: doc, facts: analysis.facts, chunks, outputType: "Citizen Simplifier", audience: "Citizen", tone: "Simple", length: "Medium", channel: "Website", language: "English" });
assert.ok(output.content.includes("[1]"));
const verification = verifyOutput(output.content, analysis.facts);
assert.ok(verification.factualityScore >= 70);
assert.ok(verification.citationCoverage >= 50);
const bad = verifyOutput("The scheme gives free cars to all citizens.", analysis.facts);
assert.ok(bad.unsupported >= 1);
const hindi = await provider.transform({ document: doc, facts: analysis.facts, chunks, outputType: "WhatsApp Generator", audience: "Citizen", tone: "Friendly", length: "Short", channel: "WhatsApp", language: "Hindi" });
assert.ok(hindi.content.includes("INR 2,50,000"));
const originalFetch = globalThis.fetch;
const originalWarn = console.warn;
const originalTranslationSetting = process.env.ALLOW_EXTERNAL_TRANSLATION;
try {
  let transmissionAttempts = 0;
  globalThis.fetch = async () => { transmissionAttempts++; throw new Error("Offline test"); };
  delete process.env.ALLOW_EXTERNAL_TRANSLATION;
  const argumentsForTranslation = { document: doc, facts: analysis.facts, chunks, outputType: "WhatsApp Generator", audience: "Citizen", tone: "Friendly", length: "Short", channel: "WhatsApp", language: "Hindi" };
  assert.equal((await provider.transform(argumentsForTranslation)).translationFallback, true);
  assert.equal(transmissionAttempts, 0);
  process.env.ALLOW_EXTERNAL_TRANSLATION = "true";
  console.warn = () => {};
  const fallback = await provider.transform({ document: doc, facts: analysis.facts, chunks, outputType: "WhatsApp Generator", audience: "Citizen", tone: "Friendly", length: "Short", channel: "WhatsApp", language: "Hindi" });
  assert.equal(fallback.translationFallback, true);
  assert.equal(fallback.language, "English");
  assert.equal(fallback.content, hindi.content);
  assert.ok(transmissionAttempts > 0);
} finally {
  globalThis.fetch = originalFetch;
  console.warn = originalWarn;
  if (originalTranslationSetting === undefined) delete process.env.ALLOW_EXTERNAL_TRANSLATION;
  else process.env.ALLOW_EXTERNAL_TRANSLATION = originalTranslationSetting;
}
const pages = [
  { page: 1, text: "Applications close on 20 September 2026." },
  { page: 2, text: "" },
  { page: 3, text: "Eligible applicants receive a grant of INR 50,000." }
];
const pagedChunks = chunkDocument("paged", "", pages);
assert.deepEqual(pagedChunks.map(chunk => chunk.page), [1, 3]);
const pagedFacts = analyzeDocument({ id: "paged", text: pages.map(page => page.text).join("\n"), pages: 3 }, pagedChunks).facts;
const grant = pagedFacts.find(fact => fact.claim.includes("50,000"));
assert.equal(grant?.page, 3);
assert.equal(grant?.chunkId, pagedChunks[1].id);
const rendered = new Set();
for (const outputType of OUTPUT_TYPES) {
  const artifact = await provider.transform({ document: doc, facts: analysis.facts, chunks, outputType, audience: "Citizen", tone: "Professional", length: "Medium", channel: "Website", language: "English" });
  assert.match(artifact.content, /\[\d+\]/, outputType);
  assert.ok(artifact.citationMap.length, outputType);
  rendered.add(artifact.content);
}
assert.equal(rendered.size, OUTPUT_TYPES.length);
const grantFacts = [{ id: "grant", claim: "Eligible schools may apply for a grant of INR 50,000." }];
const citationMap = [{ marker: "[1]", factId: "grant" }];
assert.equal(verifyOutput("Eligible schools may apply for a grant of INR 50,001. [1]", grantFacts, citationMap).unsupported, 1);
assert.equal(verifyOutput("Eligible schools may not apply for a grant of INR 50,000. [1]", grantFacts, citationMap).unsupported, 1);
assert.equal(verifyOutput("Eligible schools may apply for a grant of INR 50,000. [999]", grantFacts, citationMap).citationCoverage, 0);
const exportFixture = { title: "Notice", content: "<script>alert(1)</script>", version: 2, factualityScore: 20, citationCoverage: 0 };
assert.ok(renderExport(exportFixture, "html").includes("&lt;script&gt;"));
assert.ok(!renderExport(exportFixture, "html").includes("<script>"));
assert.deepEqual(JSON.parse(renderExport(exportFixture, "json")), exportFixture);
assert.match(renderExport(exportFixture, "txt"), /Version 2/);
const modelArgs = { document: doc, facts: analysis.facts, chunks, outputType: "Executive Summary", audience: "Citizen", language: "English" };
const modeled = new DemoAIProvider(async (_instructions, payload) => payload.evidence[0].source + " [1]");
assert.equal((await modeled.transform(modelArgs)).provider, "configured-llm");
assert.equal((await modeled.chat({ question: "What is stated?", evidence: chunks })).provider, "configured-llm");
const definitionEvidence = [
  {id:"commentary",documentId:"example",page:2,text:"Ideas take years to develop."},
  {id:"definition",documentId:"example",page:1,text:"It was an idea that gradually took shape as patterns emerged. It was a Slow Hunch."}
];
const definitionProvider = new DemoAIProvider(async (instructions,payload) => {
  assert.match(instructions,/Start with a plain-language sentence/);
  assert.equal(payload.evidence[0].chunkId,"definition");
  return "A slow hunch is an idea that takes shape gradually as you notice patterns. [1]";
});
const definitionQuestion = "What is a Slow Hunch? Explain in simple words.";
const definitionAnswer = await definitionProvider.chat({question:definitionQuestion,evidence:definitionEvidence});
assert.match(definitionAnswer.answer,/^A slow hunch is/);
assert.equal(definitionAnswer.citations[0].chunkId,"definition");
assert.match((await new DemoAIProvider().chat({question:definitionQuestion,evidence:definitionEvidence})).answer,
  /^A Slow Hunch is an idea/);

const summaryProvider = new DemoAIProvider(async (instructions,payload) => {
  assert.match(instructions,/central argument/);
  assert.equal(payload.history,undefined);
  assert.equal(payload.definitionTerm,undefined);
  return "Ideas develop gradually. [1]\nObservation helps connect earlier insights. [2]";
});
const summaryInput = {question:"summarize it",summaryRequest:true,evidence:definitionEvidence,
  history:[{question:definitionQuestion,answer:definitionAnswer.answer}]};
const summaryAnswer = await summaryProvider.chat(summaryInput);
assert.equal(summaryAnswer.answer,"Ideas develop gradually. [1] Observation helps connect earlier insights. [2]");
const repetitiveSummary = new DemoAIProvider(async()=> "It is a Slow Hunch that changes. [1]\nIt is a Slow Hunch that matters. [2]");
assert.equal((await repetitiveSummary.chat(summaryInput)).provider,"local-source-engine");

const questionPatterns = [
  ["What is the difference between a slow hunch and a sudden insight?", "comparison", /Name both things/],
  ["Why do slow hunches matter?", "reason", /Give the stated reason first/],
  ["How do I apply?", "steps", /one action per item/],
  ["List the eligibility requirements.", "list", /distinct requested items/],
  ["When is the application deadline?", "fact", /in the first sentence/]
];
for (const [question,style,guidance] of questionPatterns) {
  const model = new DemoAIProvider(async (instructions,payload) => {
    assert.equal(payload.answerStyle,style);
    assert.equal(payload.definitionTerm,undefined);
    assert.match(instructions,guidance);
    return "[1] One distinct point. [1]\nAnother sourced point. [2]\nOne distinct point. [1]";
  });
  const answer = await model.chat({question,evidence:definitionEvidence});
  assert.equal(answer.provider,"configured-llm");
  assert.equal((answer.answer.match(/One distinct point/g)||[]).length,1);
  assert.doesNotMatch(answer.answer,/^\[1\]/);
  if (["steps","list"].includes(style)) assert.match(answer.answer,/^• .*\n• /);
}

const articleTitle = "An Article About How Ideas Emerge";
const articleEvidence = [
  {id:"opening",documentId:"article",page:1,text:articleTitle + " A. Writer • 3 min read This topic has several historical examples."},
  {id:"example",documentId:"article",page:2,text:"Ideas can develop from observations collected over many years. Charles Darwin realized the importance of his notes months after his voyage ended."},
  {id:"closing",documentId:"article",page:3,text:"The strongest ideas emerge gradually as earlier observations are connected."}
];
const articleTitles = {article:articleTitle};
const titleOnlyModel = new DemoAIProvider(async () => articleTitle + " [1] [1]\n" + articleTitle + " [1]");
const thesisAnswer = await titleOnlyModel.chat({question:"What is the central argument of this article?",evidence:articleEvidence,sourceTitles:articleTitles});
assert.doesNotMatch(thesisAnswer.answer,/An Article About/);
assert.match(thesisAnswer.answer,/ideas emerge gradually/);
assert.equal(thesisAnswer.citations[0].chunkId,"closing");
const exampleAnswer = await titleOnlyModel.chat({question:"What role does Charles Darwin's example play in the article?",evidence:articleEvidence,sourceTitles:articleTitles});
assert.match(exampleAnswer.answer,/Darwin realized the importance/);
assert.equal(exampleAnswer.citations[0].chunkId,"example");
assert.doesNotMatch(exampleAnswer.answer,/\[2\]\s*\[2\]/);

const ungroundedModel = new DemoAIProvider(async()=> "The researcher received the Nobel Prize in 1902. [1]");
for (const question of ["What mathematical formula does the article propose?","In which year did Darwin receive the Nobel Prize?"]) {
  const rejected = await ungroundedModel.chat({question,evidence:articleEvidence,task:{mode:"document"}});
  assert.match(rejected.answer,/could not verify/);
  assert.deepEqual(rejected.citations,[]);
}
const shiftedDate = await ungroundedModel.chat({question:"When did the voyage end?",evidence:articleEvidence,task:{mode:"document"}});
assert.doesNotMatch(shiftedDate.answer,/1902/);

const mixedQuestion = "Analyse the entire document and provide a concise summary, its central argument, five key insights with source evidence, two limitations, three practical applications and a Hindi summary.";
const requestedParts = splitCompoundQuestion(mixedQuestion);
assert.equal(requestedParts.length,6);
assert.equal(requestedListLength(requestedParts[2]),5);
assert.equal(planConversation(requestedParts.at(-1),[],"auto",true).language,"hindi");
assert.equal(planConversation(requestedParts[0],[],"auto",true).language,"");

const incorrectSource = new DemoAIProvider(async()=> "Applications close on 21 September 2026. [2]");
const wrongCitation = await incorrectSource.chat({question:"When do applications close?",evidence:[
  {id:"deadline",documentId:"dates",page:1,text:"Applications close on 21 September 2026."},
  {id:"workshop",documentId:"dates",page:2,text:"The workshop begins on 24 September 2026."}
]});
assert.notEqual(wrongCitation.provider,"configured-llm");
assert.match(wrongCitation.answer,/21 September 2026/);
assert.equal(wrongCitation.citations[0].page,1);

const invalidModel = new DemoAIProvider(async () => "Unsupported generated draft [999]");
assert.equal((await invalidModel.transform(modelArgs)).provider, "local-source-engine");
const retrievalChunks = [{id:"lexical",text:"Official date"}, {id:"semantic",text:"Authorized launch schedule"}];
const lexical = () => [retrievalChunks[0]];
const fused = await retrieveHybrid({ chunks: retrievalChunks, question: "opening", lexical, embed: async () => [[1,0],[0,1],[1,0]] });
assert.deepEqual(new Set(fused.map(chunk => chunk.id)), new Set(["lexical","semantic"]));
const recovered = await retrieveHybrid({ chunks: retrievalChunks, question: "opening", lexical, embed: async () => { throw Error("Offline"); } });
assert.deepEqual(recovered, [retrievalChunks[0]]);
const wordFile = await renderExport({ ...exportFixture, content: "Eligible schools can apply for INR 50,000." }, "docx");
const wordSource = await parseUploadedContent({ name:"notice.docx", content:wordFile.toString("base64"), encoding:"base64" });
assert.match(wordSource.text, /INR 50,000/);
const officeRelationship = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
for (const format of ["xlsx","pptx"]) {
  const zip = new JSZip();
  if (format === "xlsx") {
    zip.file("xl/workbook.xml", '<workbook xmlns:r="' + officeRelationship + '"><sheets><sheet name="Grants" r:id="r1"/></sheets></workbook>');
    zip.file("xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="r1" Target="worksheets/sheet1.xml"/></Relationships>');
    zip.file("xl/worksheets/sheet1.xml", '<worksheet><sheetData><row><c r="A1" t="inlineStr"><is><t>Eligible schools can apply for a grant.</t></is></c><c r="B1"><v>50000</v></c></row></sheetData></worksheet>');
  } else {
    zip.file("ppt/presentation.xml", '<presentation xmlns:r="' + officeRelationship + '"><sldIdLst><sldId r:id="r1"/></sldIdLst></presentation>');
    zip.file("ppt/_rels/presentation.xml.rels", '<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/></Relationships>');
    zip.file("ppt/slides/slide1.xml", '<sld><p><t>Eligible schools can apply for a grant.</t></p></sld>');
  }
  const content = await zip.generateAsync({type:"base64"});
  const officeSource = await parseUploadedContent({name:"notice."+format,encoding:"base64",content});
  const [officeChunk] = chunkDocument("office",officeSource.text,officeSource.pageTexts);
  assert.match(officeChunk.text,/Eligible schools/);
  assert.equal(officeChunk.section,format==="xlsx"?"Grants":"Slide 1");
}
for (const format of ["pdf","pptx"]) {
  const file = await renderExport({ ...exportFixture, content:"Applications close on 20 September 2026." }, format);
  assert.ok(Buffer.isBuffer(file), format);
  const roundTrip = await parseUploadedContent({ name:"artifact."+format, encoding:"base64", content:file.toString("base64") });
  assert.match(roundTrip.text,/20 September 2026/,format);
}
const differences = compareFacts([{ page:1,claim:"Eligible schools may apply for INR 50,000 by 20 September 2026." }], [{ page:2,claim:"Eligible schools may not apply for INR 60,000 by 21 September 2026." }]);
assert.deepEqual(differences.conflicts[0].kinds,["Date changed","Numeric value changed","Negation changed"]);
assert.equal(differences.conflicts[0].after.page,2);
assert.equal(compareFacts([{claim:"The council schedules an election."}],[{claim:"Annual income is INR 100."}]).conflicts.length,0);
const cachedHybrid = await retrieveHybrid({
  chunks: retrievalChunks, question: "opening", lexical,
  embed: async input => { assert.deepEqual(input, ["opening"]); return [[1,0]]; },
  embedChunks: async input => { assert.deepEqual(input, retrievalChunks); return [[0,1],[1,0]]; }
});
assert.equal(cachedHybrid.length,2);
const stored = hashPassword("Secret@123");
assert.ok(verifyPassword("Secret@123", stored));
assert.ok(!verifyPassword("Wrong", stored));
assert.equal(verifyToken(signToken({ sub: "user_test", role: "OFFICER" })).sub, "user_test");
console.log("All MORPH tests passed.");

const cutOff = '{"sentences":[{"text":"Applications close in September.","citation":"[1]"},{"text":"Incomplete';
assert.equal(readStructuredDraft(cutOff, ["[1]"], true), "Applications close in September. [1]");
assert.equal(readStructuredDraft(cutOff, ["[2]"], true), "");
assert.equal(readStructuredDraft(cutOff, ["[1]"]), "");
assert.equal(completeEvidenceExcerpt("The project has a clear goal. The next sentence is longer.", 42),
  "The project has a clear goal.");
assert.equal(completeEvidenceExcerpt("Application guidance", 42), "Application guidance");
assert.equal(isPublicAddress("93.184.216.34"), true);
for (const address of ["127.0.0.1","10.0.0.1","169.254.169.254","100.64.0.1","::1","192.168.0.1"]) {
  assert.equal(isPublicAddress(address), false);
}
const article = extractArticle("<main><article><h1>Public notice</h1><p>Grant applications close in September.</p><script>ignored()</script></article></main>");
assert.equal(article.title,"Public notice");
assert.match(article.text,/Grant applications/);
assert.doesNotMatch(article.text,/ignored/);
assert.equal(preservesEvidenceTokens("INR 50,000 by 21 September 2026. [1]", "२१ सितंबर २०२६ तक ५०,००० रुपये। [1]"),true);
assert.equal(preservesEvidenceTokens("INR 50,000. [1]", "60,000 रुपये। [1]"),false);
assert.equal(preservesEvidenceTokens("INR 50,000. [1]", "50,000 रुपये। [2]"),false);
const weakScan = {status:"complete",pagesProcessed:1,pagesExtracted:1,wordCount:16,emptyPages:[],warnings:[],ocr:[{page:1,confidence:35}]};
assert.equal(assessExtraction("Text from OCR.",weakScan).reviewRequired,true);
const mixed = assessExtraction("Readable digital text.",{...weakScan,nativePdfPages:1});
assert.equal(mixed.reviewRequired,false);
assert.equal(mixed.status,"partial");
const hindiChunks = chunkDocument("hindi-regression","",[
  {page:1,text:"पुस्तकालय सोमवार से शुक्रवार तक खुला रहता है।"},
  {page:2,text:"आवेदन की अंतिम तिथि २१ सितंबर २०२६ है।"}
]);
assert.equal(retrieve(hindiChunks,"आवेदन की अंतिम तिथि क्या है?")[0].page,2);
const inventoryChunks = chunkDocument("inventory-regression","",[
  {page:1,text:"The north depot received 12 crates of books and 3 cartons of labels."},
  {page:2,text:"The south depot received 8 crates of books and 4 cartons of labels."}
]);
const total = await new DemoAIProvider().chat({question:"How many crates of books did the two depots receive in total?",evidence:inventoryChunks});
assert.match(total.answer,/Total: 20 crates of books/);
assert.deepEqual(total.citations.map(citation=>citation.page),[1,2]);
const statement = "Private schools have no exceptions under this notice.";
const exception = { claim:"Private schools are not eligible, except registered community schools.", page:2 };
assert.equal(verifySourceClaims(statement,[exception]).claims[0].status,"Contradicted");
assert.notEqual(verifySourceClaims(statement,[{...exception,claim:"Regional offices are not eligible, except registered branches."}]).claims[0].status,"Contradicted");
const modelDraft = "Apply by September. [1]\nUse the official form. [2]";
const structuredFormats = ["Presentation Generator","Voice Script","Infographic Content","Detailed Report"];
const framed = structuredFormats.map(type => frameArtifact(modelDraft,type));
assert.equal(new Set(framed).size,4);
assert.ok(framed.every(item => item.includes("Apply by September. [1]") && item.includes("Use the official form. [2]")));
assert.equal(frameArtifact("Who can apply?\nA. Schools can apply. [1]", "FAQ Generator"), "Q1. Who can apply?\nA. Schools can apply. [1]");
assert.match(frameArtifact(modelDraft,"Action Checklist"),/^☐ Apply by September\. \[1\]/);
const checkedDraft = await new DemoAIProvider(async () => "Applications close on 21 September 2099. [1]\nApplications close on 21 September 2026. [1]\nApplications close on 21 September 2026. [1]").transform({
  document:{title:"Grant notice"}, facts:[{id:"date-fact",claim:"Applications close on 21 September 2026."}],
  outputType:"Executive Summary", audience:"Citizen", language:"English"
});
assert.equal(checkedDraft.provider,"configured-llm");
assert.doesNotMatch(checkedDraft.content,/2099/);
assert.equal(checkedDraft.content.match(/September 2026/g)?.length,1);
const clauseFacts = [{claim:"The reading room will close on 12 January 2027.",page:1},{claim:"The returns desk will remain open each weekday.",page:2}];
const compound = verifySourceClaims("The reading room will close on 12 January 2027 and the returns desk will remain open each weekday.",clauseFacts);
assert.deepEqual(compound.claims.map(item=>item.status),["Supported","Supported"]);
const conditional = [{claim:"Members may renew their library card only if they return their books.",page:3}];
assert.equal(verifySourceClaims("Members may renew their library card.",conditional).claims[0].status,"Partially supported");
assert.equal(verifySourceClaims("Members may renew their library card only if they return their books.",conditional).claims[0].status,"Supported");
assert.notEqual(verifySourceClaims("Members may renew their library card only if they pay a fine.",conditional).claims[0].status,"Supported");

const compoundMismatch = verifySourceClaims("The reading room will close on 13 January 2027 and the returns desk will remain open each weekday.",clauseFacts);
assert.deepEqual(compoundMismatch.claims.map(item=>item.status),["Contradicted","Supported"]);
const cell = (str,x,y) => ({str,transform:[1,0,0,1,x,y]});
const tableLayout = [cell("Item",40,150),cell("Notebooks",40,126),cell("Pens",40,102),cell("Quantity",260,150),cell("24",260,126),cell("37",260,102)];
const tableText = "A note\nItem\nNotebooks\nPens\nQuantity\n24\n37\nEnd";
assert.deepEqual(restoreNumericTableRows(tableText,tableLayout),{
  text:"A note\nItem | Quantity\nNotebooks | 24\nPens | 37\nEnd",tables:1
});
assert.deepEqual(restoreNumericTableRows(tableText,tableLayout.filter(item=>item.str!=="Quantity")),{text:tableText,tables:0});
const interleaved = "Item\nNotebooks\nUnrelated\nPens\nQuantity\n24\n37";
assert.deepEqual(restoreNumericTableRows(interleaved,tableLayout),{text:interleaved,tables:0});
const budgetFacts = [{claim:"The project allocation is INR 50 lakh.",page:1}];
assert.equal(verifySourceClaims("The project allocation is INR 50 crore.",budgetFacts).claims[0].status,"Contradicted");
assert.equal(verifySourceClaims("The project allocation is ₹50,00,000.",budgetFacts).claims[0].status,"Supported");
assert.equal(verifySourceClaims("पंजीकरण शुल्क ५०० रुपये है।",[{claim:"पंजीकरण शुल्क २५० रुपये है।",page:2}]).claims[0].status,"Contradicted");
assert.equal(hasRequestedScript("Apply by 20 September 2026. [1]", "Hindi"),false);
assert.equal(hasRequestedScript("आवेदन की अंतिम तिथि २० सितंबर २०२६ है। [1]", "Hindi"),true);
assert.equal(hasRequestedScript("பதிவு தொடங்குகிறது. [1]", "Hindi"),false);
const bilingual = "Applicants may receive INR 50,000 by 21 September 2026. [1] Private schools are not eligible. [2]";
const translatedNotice = "आवेदकों को २१ सितंबर २०२६ तक ५०,००० रुपये मिल सकते हैं। [1] निजी विद्यालय पात्र नहीं हैं। [2]";
assert.equal(preservesEvidenceTokens(bilingual,translatedNotice),true);
assert.equal(preservesEvidenceTokens(bilingual,translatedNotice.replace("सितंबर","अक्टूबर")),false);
assert.equal(preservesEvidenceTokens(bilingual,translatedNotice.replace("नहीं ","")),false);
assert.equal(preservesEvidenceTokens(bilingual,translatedNotice.replace("[1]","[3]").replace("[2]","[1]").replace("[3]","[2]")),false);
assert.equal(preservesEvidenceTokens("Interest is 10%. [1]","ब्याज १० प्रतिशत है। [1]"),true);
assert.equal(preservesEvidenceTokens("Interest is 10%. [1]","ब्याज १० रुपये है। [1]"),false);
assert.equal(preservesEvidenceTokens("Membership is free only if applicants provide proof of residence. [1]",
  "सदस्यता केवल तभी मुफ़्त है जब आवेदक निवास का प्रमाण प्रदान करें। [1]"),true);
assert.equal(preservesEvidenceTokens("Membership is free only if applicants provide proof of residence. [1]",
  "सदस्यता मुफ़्त है। [1]"),false);
assert.equal(hasGroundedCriticalValues("### Slide 1\n- सदस्य 5 पुस्तकें ले सकते हैं। [1]",
  [{marker:"[1]",source:"Members can borrow 4 books."}]),false);
assert.equal(hasGroundedCriticalValues("### Slide 1\n- सदस्य 4 पुस्तकें ले सकते हैं। [1]",
  [{marker:"[1]",source:"Members can borrow 4 books."}]),true);
const crossLanguageReview = verifyOutput("आवेदन की अंतिम तिथि 21 सितंबर 2026 है। [1]",
  [{id:"english-date",claim:"Applications close on 21 September 2026."}],[{marker:"[1]",factId:"english-date"}]);
assert.equal(crossLanguageReview.factualityScore,null);
assert.equal(crossLanguageReview.citationCoverage,null);
assert.equal(crossLanguageReview.claims[0].status,"Bilingual review needed");
const englishDeadline = [{marker:"[1]",source:"Applications close on 21 September 2026."}];
assert.equal(hasGroundedCriticalValues("आवेदन की अंतिम तिथि २१ सितंबर २०२६ है। [1]",englishDeadline),true);
assert.equal(hasGroundedCriticalValues("आवेदन की अंतिम तिथि २१ अक्टूबर २०२६ है। [1]",englishDeadline),false);
assert.equal(preservesEvidenceTokens("The change is 5 percent. [1]","परिवर्तन ५ प्रतिशत है। [1]"),true);
assert.equal(preservesEvidenceTokens("The change is -5 percent. [1]","परिवर्तन ५ प्रतिशत है। [1]"),false);
assert.equal(hasGroundedCriticalValues("आवेदन की तारीख २१ सितंबर, २०२६ है।\nयह अंतिम तिथि है। [1]",englishDeadline),true);
assert.equal(hasGroundedCriticalValues("तारीख और राशि सुरक्षित रखें। [1]",englishDeadline),false);
assert.equal(hasGroundedCriticalValues("निजी विद्यालय पात्र हैं। [1]",[{marker:"[1]",source:"Private schools are not eligible."}]),false);
assert.equal(hasGroundedCriticalValues("निजी विद्यालय पात्र नहीं हैं। [1]",[{marker:"[1]",source:"Private schools are not eligible."}]),true);
assert.equal(activeOcrLanguages("hin"),"eng");
assert.equal(activeOcrLanguages("eng+hin+eng"),"eng");
assert.equal(activeOcrLanguages("hin+deu"),"deu");
assert.equal(activeOcrLanguages("script/Devanagari"),"eng");
