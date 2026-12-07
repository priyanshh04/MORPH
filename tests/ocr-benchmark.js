import { readFile } from "node:fs/promises";
import path from "node:path";
import { performance } from "node:perf_hooks";
import { parseUploadedContent } from "../packages/ai/document.js";

const manifestPath = process.argv[2];
if (!manifestPath) throw Error("Pass a JSON manifest containing file and reference paths.");
const fixtures = JSON.parse(await readFile(manifestPath, "utf8"));
if (!Array.isArray(fixtures) || !fixtures.length) throw Error("Add at least one labeled fixture.");
const directory = path.dirname(path.resolve(manifestPath));
const normalize = value => value.normalize("NFC").replace(/\s+/gu, " ").trim();
function distance(left, right) {
  let row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (const [i, item] of left.entries()) {
    const next = [i + 1];
    for (const [j, expected] of right.entries()) {
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(item !== expected)));
    }
    row = next;
  }
  return row[right.length];
}
for (const fixture of fixtures) {
  const bytes = await readFile(path.resolve(directory, fixture.file));
  const reference = normalize(await readFile(path.resolve(directory, fixture.reference), "utf8"));
  const start = performance.now();
  const extracted = await parseUploadedContent({ name: path.basename(fixture.file), encoding: "base64", content: bytes.toString("base64") });
  const actual = normalize(extracted.text);
  const refChars = [...reference], refWords = reference.split(" ").filter(Boolean);
  if (!refChars.length) throw Error("Reference is empty: " + fixture.reference);
  console.log(JSON.stringify({
    file: fixture.file, language: fixture.language, characterErrorRate: distance(refChars, [...actual]) / refChars.length,
    wordErrorRate: distance(refWords, actual.split(" ").filter(Boolean)) / refWords.length,
    milliseconds: Math.round(performance.now() - start), quality: extracted.metadata.quality
  }));
}
