const DATE = /\b\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}\b|\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/gi;
const NUMBER = /(?:\b(?:INR|USD|EUR|GBP)\s*|[₹$€£]\s*)?\b\d[\d,]*(?:\.\d+)?(?:\s*(?:%|crores?\b|lakhs?\b|millions?\b|days?\b))?/gi;
const NEGATION = /\b(?:not|never|cannot|no)\b|n['’]t\b/i;
const comparable = value => value.replace(DATE, "").replace(NUMBER, "").replace(NEGATION, "").toLowerCase();
const terms = value => new Set(comparable(value).match(/[\p{L}\p{M}]{3,}/gu) || []);
const normalized = value => value.toLowerCase().replaceAll(",", "").replace(/\s+/g, " ").trim();

function score(a, b) {
  const x = terms(a), y = terms(b);
  return [...x].filter(word => y.has(word)).length / Math.max(x.size, y.size, 1);
}

function values(value, pattern) {
  return [...new Set((value.match(pattern) || []).map(normalized))];
}

function difference(a, b) {
  return { fromA: a.filter(value => !b.includes(value)), fromB: b.filter(value => !a.includes(value)) };
}

export function compareFacts(left, right) {
  const used = new Set();
  const conflicts = [];
  const removedClauses = [];
  for (const before of left) {
    const candidate = right.map((after, index) => ({ after, index, score: score(before.claim, after.claim) }))
      .filter(item => !used.has(item.index) && item.score >= 0.7)
      .sort((a,b) => b.score - a.score)[0];
    if (!candidate) { removedClauses.push(before.claim); continue; }
    const { after, index } = candidate;
    used.add(index);
    const dates = difference(values(before.claim, DATE), values(after.claim, DATE));
    const numbers = difference(values(before.claim.replace(DATE, ""), NUMBER), values(after.claim.replace(DATE, ""), NUMBER));
    const kinds = [];
    if (dates.fromA.length && dates.fromB.length) kinds.push("Date changed");
    if (numbers.fromA.length && numbers.fromB.length) kinds.push("Numeric value changed");
    if (NEGATION.test(before.claim) !== NEGATION.test(after.claim)) kinds.push("Negation changed");
    if (kinds.length) conflicts.push({ before, after, kinds, dates, numbers });
  }
  const combine = key => ({
    fromA: [...new Set(conflicts.flatMap(item => item[key].fromA))],
    fromB: [...new Set(conflicts.flatMap(item => item[key].fromB))]
  });
  return { conflicts, removedClauses, addedClauses: right.filter((_,index) => !used.has(index)).map(item => item.claim),
    changedNumbers: combine("numbers"), changedDates: combine("dates") };
}
