import { translateLocalText } from "./local-translation.js";

const reference = /\b(?:it|that|those|they|them|previous answer|second point|first point|another example)\b/i;

export function planConversation(question, turns, requestedMode, hasSources) {
  const last = turns.at(-1);
  const revision = /^(?:translate|shorten|rewrite|rephrase|make|simplify|explain|expand)\b/i.test(question) &&
    /\b(?:this|it|that|your last|previous answer|second point|first point)\b/i.test(question);
  const citations = /\b(?:cite|show|give|provide)\b.{0,45}\b(?:evidence|citations?|sources?)\b.{0,65}\b(?:previous|last)\b/i.test(question);
  const greeting = /^(?:hi|hello|hey|good morning|good evening|thanks|thank you)[.!\s]*$/i.test(question);
  const application = /\b(?:how (?:does|do|would|could|can) .{0,55} apply|how .{0,55} (?:can|could|should) apply|apply .{0,40} (?:to|in)|practical applications?|a new example|another example|counterarguments?|example not mentioned|hypothetical example|original example|example outside|example of your own)\b/i.test(question);
  const mode = ["document","general","combined"].includes(requestedMode) ? requestedMode :
    greeting || !hasSources ? "general" : application ? "combined" : "document";
  const namedLanguage = /\b(?:in|into)\s+(Hindi|Assamese|English|Hinglish)\b/i.exec(question)?.[1] ||
    /\b(Hindi|Assamese|English|Hinglish)\s+(?:summary|translation|explanation|answer)\b/i.exec(question)?.[1];
  const language = (namedLanguage ||
    (/\bHindi (?:mein|me)\b/i.test(question) ? "Hindi" : "") || (/\p{Script=Devanagari}/u.test(question) ? "Hindi" : /[ৰৱ]/u.test(question) ? "Assamese" : "") || last?.language || "").toLowerCase();
  const contextual = last && (reference.test(question) || revision || citations);
  return {
    mode, requestedMode, language, revision, citations, application,
    novelExample:/\b(?:hypothetical example|original example|example not mentioned|example outside|example of your own)\b/i.test(question),
    anotherExample:/\b(?:another|different|one more) example\b/i.test(question),
    scopedSummary:/\b(?:summari[sz]e|summary of)\b.{0,45}\b(?:section|chapter|page)\b/i.test(question),
    analysis:/\b(?:critically|counterarguments?|limitations?|assumptions?|evaluate the argument)\b/i.test(question),
    summary:/\b(?:summari[sz]e|summary|overview|main points|key points)\b/i.test(question),
    comparison:/\b(?:compare|contrast|differences? between|similarities between|versus)\b/i.test(question),
    compound:splitCompoundQuestion(question).length > 1,
    query:contextual ? [question,last.question,last.answer?.slice(0,500)].filter(Boolean).join("\n") : question
  };
}

export async function expandCrossLanguageQuery(query,chunks,language,signal) {
  if (signal?.aborted || process.env.MORPH_LOCAL_HINDI !== "true" || !chunks.length) return query;
  const script = text => /\p{Script=Devanagari}/u.test(text) ? "hin_Deva" :
    /\p{Script=Bengali}/u.test(text) ? (/[ৰৱ]/u.test(text) || language==="assamese" ? "asm_Beng" : "ben_Beng") : "eng_Latn";
  const targets = new Set(chunks.slice(0,12).map(chunk=>script(chunk.text.slice(0,500))));
  const from = script(query);
  const to = [...targets].find(value=>value!==from);
  if (!to) return query;
  try {
    const translated = await translateLocalText(query.slice(0,500),{from,to});
    return signal?.aborted ? query : query + "\n" + translated;
  } catch {
    return query;
  }
}

export function requestedArtifact(question) {
  if (!/^\s*(?:please\s+)?(?:generate|create|draft|make)\b/i.test(question)) return null;
  const types = [
    [/\bfaq\b/i,"FAQ Generator"],
    [/\b(?:action )?checklist\b/i,"Action Checklist"],
    [/\bexecutive summary\b/i,"Executive Summary"],
    [/\b(?:slides|presentation)\b/i,"Presentation Generator"],
    [/\bpress release\b/i,"Press Release"],
    [/\binfographic\b/i,"Infographic Content"]
  ];
  return types.find(([pattern])=>pattern.test(question))?.[1] || null;
}

export function splitCompoundQuestion(question) {
  const explicit = question.split(/(?:,\s*(?:and\s+)?|\s+and\s+)(?=(?:summari[sz]e|explain|identify|list|compare|evaluate|provide|give|translate)\b)/i)
    .map(part=>part.trim()).filter(Boolean);
  const last = explicit.at(-1) || "";
  const phrases = last.split(/,\s*(?:and\s+)?|\s+and\s+(?=(?:(?:an?|the|its)\s+)?(?:Hindi|Assamese|English|Hinglish)\s+summary\b)/i);
  const commands = phrases.slice(1).map(part=>{
    const caseText = part.trim();
    if (/\b(?:central|main) (?:argument|claim|purpose)\b/i.test(caseText)) return "Explain " + caseText;
    if (/\b(?:limitations?|applications?|key insights|recommendations)\b/i.test(caseText)) return "List " + caseText;
    if (/\b(?:Hindi|Assamese|English|Hinglish)\s+summary\b/i.test(caseText)) return "Provide " + caseText;
    return "";
  });
  return commands.length && commands.every(Boolean) && /\b(?:summari[sz]e|summary|analy[sz]e)\b/i.test(phrases[0])
    ? [...explicit.slice(0,-1).filter(part=>!/^analy[sz]e (?:the )?(?:entire |whole )?(?:document|article|report)$/i.test(part)),
        phrases[0].trim(),...commands] : explicit;
}

export function requestedListLength(question) {
  const words = ["one","two","three","four","five","six"];
  const value = question.match(/\b([1-6]|one|two|three|four|five|six)\s+(?:key\s+|practical\s+)?(?:steps?|requirements?|risks?|benefits?|options?|limitations?|insights?|examples?|applications?|recommendations?)\b/i)?.[1];
  return value ? Number(value) || words.indexOf(value.toLowerCase())+1 : null;
}

export function sampleDocumentEvidence(chunks, slots = 6) {
  const bySource = new Map();
  for (const chunk of chunks) {
    if (!bySource.has(chunk.documentId)) bySource.set(chunk.documentId,[]);
    bySource.get(chunk.documentId).push(chunk);
  }
  const groups = Array.from(bySource.values());
  return [...new Set(Array.from({length:slots},(_,index)=>index/(slots-1)).flatMap(fraction=>
    groups.map(group=>group[Math.round((group.length-1)*fraction)])))];
}

export function citedConversationChunks(chunks, citations = []) {
  const ids = new Set(citations.map(citation=>citation.chunkId));
  return chunks.filter(chunk=>ids.has(chunk.id));
}
