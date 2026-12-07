import { performance } from "node:perf_hooks";
import { verifyOutput } from "../packages/ai/verification.js";
import { compareFacts } from "../packages/ai/comparison.js";

const facts = [
  { id: "amount", page: 1, claim: "Eligible schools may receive a grant of INR 50,000." },
  { id: "date", page: 2, claim: "Applications close on 20 September 2026." },
  { id: "eligibility", page: 3, claim: "Private schools are not eligible for the grant." }
];
const map = facts.map((fact, index) => ({ factId: fact.id, marker: "[" + (index + 1) + "]" }));
const cases = [
  ["Valid amount", facts[0].claim + " [1]", true, true],
  ["Valid date", facts[1].claim + " [2]", true, true],
  ["Valid negation", facts[2].claim + " [3]", true, true],
  ["Wrong amount", "Eligible schools may receive a grant of INR 60,000. [1]", false, false],
  ["Wrong date", "Applications close on 21 September 2026. [2]", false, false],
  ["Wrong eligibility", "Private schools are eligible for the grant. [3]", false, false],
  ["Unknown marker", facts[0].claim + " [99]", true, false],
  ["Wrong fact", facts[1].claim + " [1]", true, false],
  ["Wrong currency", "Eligible schools may receive a grant of USD 50,000. [1]", false, false],
  ["Wrong month", "Applications close on 20 October 2026. [2]", false, false]
];
const start = performance.now();
const results = cases.map(([name, content, supported, cited]) => {
  const result = verifyOutput(content, facts, map);
  return { name, supportCorrect: (result.supported === 1) === supported, citationCorrect: (result.citationCoverage === 100) === cited };
});
const comparison = compareFacts(facts, [{ ...facts[1], claim: "Applications close on 21 September 2026." }]);
console.log(JSON.stringify({
  fixture: "Synthetic English notice",
  claimAccuracy: results.filter(item => item.supportCorrect).length + "/" + results.length,
  citationAccuracy: results.filter(item => item.citationCorrect).length + "/" + results.length,
  dateConflictDetected: comparison.conflicts.some(item => item.kinds.includes("Date changed")),
  milliseconds: Number((performance.now() - start).toFixed(2)),
  failures: results.filter(item => !item.supportCorrect || !item.citationCorrect)
}, null, 2));
