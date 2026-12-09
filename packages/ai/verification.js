export function extractGeneratedClaims(content, minLength = 24) {
  return String(content)
    .split(/\n|(?<=[.!?])[ \t]+(?!\s*(?:\[\d+\]|［\d+］))/)
    .map((x) => x.replace(/^\s*(?:[-•*☐]\s*|Q\d+\.\s*|A\.\s*)/i, "").trim())
    .filter((x) => x.length > minLength && !/^recommended|speaker note|source|title|key blocks/i.test(x));
}

export function verifyOutput(content, sourceFacts, citationMap, minLength) {
  const generated = extractGeneratedClaims(content, minLength);
  const citations = citationMap && new Map(citationMap.map(entry => [entry.marker, entry.factId]));
  const verified = generated.map((claim) => {
    const markers = claim.match(/\[\d+\]/g) || [];
    const best = bestSupport(claim, sourceFacts);
    const citedFacts = citations ? sourceFacts.filter(fact => markers.some(marker => citations.get(marker) === fact.id)) : [];
    const script = claimScript(claim);
    if (script && citedFacts.length && citedFacts.every(fact => {
      const evidenceScript = claimScript(fact.claim);
      return evidenceScript && evidenceScript !== script;
    })) {
      return { claim, status:"Bilingual review needed", citationSupported:null, supportScore:null };
    }
    const citationSupported = citations ? bestSupport(claim, citedFacts).score >= 0.6 : markers.length > 0;
    const status = best.score >= 0.6 ? "Supported" : best.score >= 0.22 ? "Partially supported" : "Unsupported";
    return { claim, status, citationSupported, supportScore: Math.round(best.score * 100), evidence: best.fact?.claim || null, citation: best.fact ? { documentId: best.fact.documentId, chunkId: best.fact.chunkId, page: best.fact.page, section: best.fact.section } : null };
  });
  const supported = verified.filter((x) => x.status === "Supported").length;
  const partial = verified.filter((x) => x.status === "Partially supported").length;
  const unsupported = verified.filter((x) => x.status === "Unsupported").length;
  const factualityScore = generated.length ? Math.round(((supported + partial * 0.5) / generated.length) * 100) : 0;
  const citationCoverage = generated.length ? Math.round((verified.filter(claim => claim.citationSupported).length / generated.length) * 100) : 0;
  const bilingual = verified.some(claim => claim.supportScore === null);
  return { factualityScore:bilingual ? null : factualityScore, citationCoverage:bilingual ? null : Math.min(100,citationCoverage),
    supported, partial, unsupported, claims:verified };
}

function claimScript(text) {
  const letters = text.match(/\p{L}/gu) || [];
  for (const script of [/\p{Script=Devanagari}/u,/\p{Script=Latin}/u]) {
    if (letters.filter(letter=>script.test(letter)).length > letters.length / 2) return script.source;
  }
  return null;
}

function bestSupport(claim, facts) {
  const text = claim.replace(/\[\d+\]|［\d+］/g, "");
  const terms = words(text);
  const values = evidenceValues(text);
  const negated = hasNegation(text);
  const predicate = clauseWithoutNegation(text);
  const exact = facts.filter(fact => clauseWithoutNegation(fact.claim) === predicate);
  if (exact.length && exact.every(fact => hasNegation(fact.claim) !== negated)) return { score: 0, fact: null };
  let best = { score: 0, fact: null };
  for (const fact of facts) {
    const evidence = fact.claim.replace(/\[\d+\]/g, "");
    const observedValues = evidenceValues(evidence);
    if (values.some(value => !observedValues.includes(value)) || negated !== hasNegation(evidence)) continue;
    const evidenceTerms = words(evidence);
    const hits = [...terms].filter(term => evidenceTerms.has(term)).length;
    const overlap = terms.size ? hits / terms.size : 0;
    const score = explicitConditions(text) === explicitConditions(evidence) ? overlap : Math.min(overlap, 0.5);
    if (score > best.score) best = { score, fact };
  }
  return best;
}

function explicitConditions(text) {
  const condition = text.match(/\b(?:only if|even if|provided that|as long as|subject to|except(?: for)?|unless|if)\b[^.!?]*/i)?.[0];
  return condition?.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim() || "";
}

function words(text) {
  return new Set((text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []).filter(word => word.length > 3));
}

const AMOUNT = /(?:(\b(?:INR|USD|GBP|EUR)\s*|[₹$£€]\s*)([+−-]?\d[\d,]*(?:\.\d+)?)(?:\s*(lakh|crore|million|billion|thousand|लाख|करोड़))?|([+−-]?\d[\d,]*(?:\.\d+)?)(?:\s*(lakh|crore|million|billion|thousand|लाख|करोड़))?\s*(रुपये|रुपए|रुपया|rupees?\b))/giu;
const scales = {thousand:1000,lakh:100000,crore:10000000,million:1000000,billion:1000000000,"लाख":100000,"करोड़":10000000};
const currencies = {"₹":"inr","$":"usd","£":"gbp","€":"eur"};
export function latinDigits(text) {
  return text.replace(/[०-९০-৯]/g, digit => String(digit.charCodeAt(0) - (digit >= "০" ? 0x09e6 : 0x0966)));
}
export function evidenceValues(text) {
  const values = [];
  const numericText = latinDigits(text).replace(AMOUNT, (_match, prefix, first, firstScale, second, secondScale) => {
    const tag = prefix?.trim().toLowerCase() || "inr";
    const magnitude = Number((first || second).replaceAll(",","").replace("−","-")) * (scales[(firstScale || secondScale || "").toLowerCase()] || 1);
    values.push("amount:" + (currencies[tag] || tag) + ":" + magnitude);
    return " ";
  });
  const withoutDates = numericText.replace(WRITTEN_DATE, (_text,day,month,year) => {
    values.push("date:" + year + "-" + MONTH_NUMBER.get(month.toLowerCase()) + "-" + Number(day));
    return " ";
  });
  const rest = withoutDates.replace(/([+−-]?\d[\d,]*(?:\.\d+)?)\s*(?:%|प्रतिशत|percent\b)/giu, (_text,value) => {
    values.push("percent:" + Number(value.replaceAll(",","").replace("−","-")));
    return " ";
  });
  return values.concat((rest.match(/[+−-]?\d[\d,]*(?:\.\d+)?/g) || []).map(value => "number:" + value.replaceAll(",","").replace("−","-")));
}

const MONTHS = [
  ["January","जनवरी"],["February","फरवरी","फ़रवरी"],["March","मार्च"],["April","अप्रैल"],
  ["May","मई"],["June","जून"],["July","जुलाई"],["August","अगस्त"],
  ["September","सितंबर","सितम्बर","ছেপ্টেম্বৰ","সেপ্টেম্বৰ"],["October","अक्टूबर","अक्तूबर"],["November","नवंबर","नवम्बर"],["December","दिसंबर","दिसम्बर"]
];
const MONTH_NUMBER = new Map(MONTHS.flatMap((names,index)=>names.map(name=>[name.toLowerCase(),index+1])));
const WRITTEN_DATE = new RegExp("\\b(\\d{1,2})\\s+(" + [...MONTH_NUMBER.keys()].join("|") + ")\\s*,?\\s+(\\d{4})\\b","giu");

export function hasNegation(text) {
  return /\b(?:not|never|cannot|no)\b|n['’]t\b|(?<![\p{L}\p{M}])(?:नहीं|नही)(?![\p{L}\p{M}])/iu.test(text);
}
function clauseWithoutNegation(text) {
  return text.toLowerCase().replace(/\[\d+\]/g, "").replace(/\b(?:not|never|no)\b/g, " ")
    .replace(/\bcannot\b/g, "can").replace(/n['’]t\b/g, "").replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
}
export function verifySourceClaims(text, facts) {
  const atomic = extractGeneratedClaims(text,7).flatMap(splitIndependentClauses);
  const report = verifyOutput(atomic.join("\n"), facts, [], 7);
  return { ...report, claims:report.claims.map(item => {
    const claim = item.claim.replace(/\[\d+\]/g, "");
    const predicate = comparablePredicate(claim);
    if (!predicate || predicate.split(" ").length < 3) return item;
    const comparable = facts.filter(fact => comparablePredicate(fact.claim) === predicate);
    const contradicts = fact => {
      const candidate = fact.claim;
      const left = evidenceValues(claim);
      const right = evidenceValues(candidate);
      return hasNegation(claim) !== hasNegation(candidate) ||
        left.length > 0 && right.length > 0 && left.length === right.length && left.some((value,index) => value !== right[index]);
    };
    const counterEvidence = comparable.find(contradicts) || explicitExceptionCounterEvidence(claim, facts);
    if (!counterEvidence) return item;
    const matching = comparable.find(fact => !contradicts(fact));
    return { ...item, status:matching ? "Conflicting source evidence" : "Contradicted",
      evidence:counterEvidence.claim, corroboration:matching?.claim,
      citation:{ documentId:counterEvidence.documentId, chunkId:counterEvidence.chunkId, page:counterEvidence.page, section:counterEvidence.section } };
  }) };
}

function comparablePredicate(text) {
  return clauseWithoutNegation(latinDigits(text)
    .replace(WRITTEN_DATE, " date ")
    .replace(AMOUNT, " amount ")
    .replace(/\d[\d,]*(?:\.\d+)?/g, " number "));
}
function explicitExceptionCounterEvidence(claim, facts) {
  if (!/\b(?:no exceptions?|without exception)\b/i.test(claim)) return null;
  const subject = claim.match(/^(.+?)\s+(?:has|have|are|is)\s+/i)?.[1];
  if (!subject || subject.split(/\s+/).length < 2) return null;
  const normalizedSubject = clauseWithoutNegation(subject) + " ";
  return facts.find(fact => clauseWithoutNegation(fact.claim).startsWith(normalizedSubject) &&
    /\b(?:except(?: for)?|unless)\s+[\p{L}\p{N}]/iu.test(fact.claim));
}
function splitIndependentClauses(text) {
  const predicate = /\b(?:is|are|was|were|will|must|may|can|shall|remain(?:s)?|reopen(?:s)?|close(?:s)?|requires?|receive(?:s|d)?|accept(?:s|ed)?|open(?:s)?)\b/i;
  const parts = text.split(/\s+(?:and|but)\s+(?=(?:the|a|an|[A-Z][a-z]+)\s+[^.!?]{0,65})/i);
  if (parts.length !== 2 || parts.some(part => !predicate.test(part))) return [text];
  return parts;
}
