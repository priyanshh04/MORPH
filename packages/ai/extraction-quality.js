export function assessExtraction(text, quality) {
  const warnings = [...quality.warnings];
  const lowConfidencePages = [...new Set(quality.ocr.filter(item => item.confidence < 60).map(item => item.page))];
  const replacementCount = (text.match(/\uFFFD/g) || []).length;
  const corrupted = replacementCount >= 3 && replacementCount / Math.max(text.length, 1) >= 0.015;
  const sparse = quality.pagesProcessed >= 3 && quality.wordCount < quality.pagesProcessed * 8;
  const mostlyMissing = quality.pagesProcessed >= 2 && quality.pagesExtracted * 2 < quality.pagesProcessed;
  const onlyWeakOcr = !quality.nativePdfPages && quality.ocr.length > 0 && quality.ocr.every(item => item.confidence < 60) &&
    lowConfidencePages.length === quality.pagesExtracted;
  const uncertainPages = [...new Set(quality.ocr.filter(item => item.confidence >= 60 && item.confidence < 80).map(item => item.page))];
  if (uncertainPages.length) warnings.push("Review OCR text on page(s): " + uncertainPages.join(", ") + ". Recognition confidence is below 80.");
  if (lowConfidencePages.length) warnings.push("Low OCR confidence on page(s): " + lowConfidencePages.join(", ") + ".");
  if (replacementCount) warnings.push("Replacement characters were found. Check the source encoding or extraction.");
  if (sparse) warnings.push("Very little text was extracted for the number of pages.");
  if (quality.emptyPages.length) warnings.push("No text extracted on page(s): " + quality.emptyPages.join(", ") + ".");
  const lines = text.split("\n").map(line => line.trim()).filter(line => line.length >= 25);
  if (lines.length >= 6 && new Set(lines).size / lines.length < 0.5) warnings.push("Much of the extracted text repeats. Check page headers and reading order.");
  const reviewRequired = corrupted || mostlyMissing || onlyWeakOcr || sparse;
  return { ...quality, warnings, lowConfidencePages, reviewRequired,
    status: !text ? "empty" : reviewRequired ? "review-required" : warnings.length ? "partial" : quality.status };
}
