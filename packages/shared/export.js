import PDFDocument from "pdfkit";
import PowerPoint from "pptxgenjs";
import JSZip from "jszip";
const htmlEscape = value => String(value).replace(/[&<>"']/g, char => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
})[char]);

export const EXPORT_TYPES = Object.freeze({
  md: "text/markdown", json: "application/json", txt: "text/plain", html: "text/html", pdf: "application/pdf", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
});

export function renderExport(output, format) {
  const { title, content, factualityScore, citationCoverage, version } = output;
  const report = "Version " + version + (factualityScore === null
    ? " | Bilingual review needed"
    : " | Evidence match: " + factualityScore + "% | Citation coverage: " + citationCoverage + "%");
  switch (format) {
    case "pdf": return renderPdf(title, content, report);
    case "pptx": return renderSlides(title, content, report);
    case "docx": return renderDocx(title, content, report);
    case "json": return JSON.stringify(output, null, 2);
    case "txt": return title + "\n\n" + content + "\n\n" + report + "\n";
    case "md": return "# " + title + "\n\n" + content + "\n\n" + report + "\n";
    case "html":
      return ['<!doctype html><html lang="en"><meta charset="utf-8"><title>', htmlEscape(title),
        '</title><body><main><h1>', htmlEscape(title), '</h1><pre style="white-space:pre-wrap">',
        htmlEscape(content), '</pre><p>', htmlEscape(report), '</p></main></body></html>'].join("");
    default: throw new Error("Unsupported export format");
  }
}

async function renderDocx(title, content, report) {
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const paragraphs = [title, "", ...content.split(/\r?\n/), "", report].map(line =>
    '<w:p><w:r><w:t xml:space="preserve">' + htmlEscape(line.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, "")) + '</w:t></w:r></w:p>'
  ).join("");
  zip.file("word/document.xml", '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + paragraphs + '<w:sectPr/></w:body></w:document>');
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

function renderPdf(title, content, report) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ margin: 54, info: { Title: title } });
    const parts = [];
    pdf.on("data", chunk => parts.push(chunk));
    pdf.on("end", () => resolve(Buffer.concat(parts)));
    pdf.on("error", reject);
    if (process.env.MORPH_PDF_FONT) pdf.font(process.env.MORPH_PDF_FONT);
    pdf.fontSize(19).text(title);
    pdf.moveDown().fontSize(11).text(content, { lineGap: 3 });
    pdf.moveDown().fontSize(9).text(report);
    pdf.end();
  });
}

async function renderSlides(title, content, report) {
  const deck = new PowerPoint();
  deck.layout = "LAYOUT_WIDE";
  deck.title = title;
  const lines = content.split(/\r?\n/).flatMap(line => line.match(/.{1,78}(?:\s|$)|.{1,78}/gu) || [""]);
  for (let offset = 0; offset < lines.length; offset += 11) {
    const slide = deck.addSlide();
    slide.addText(title, { x: 0.65, y: 0.55, w: 12, h: 0.65, fontSize: 22, bold: true, color: "193452", fit: "shrink" });
    slide.addText(lines.slice(offset, offset + 11).join("\n"), { x: 0.65, y: 1.45, w: 12, h: 5.2, fontSize: 17, valign: "top", fit: "shrink" });
    slide.addText(report, { x: 0.65, y: 7, w: 12, h: 0.25, fontSize: 9, color: "526579" });
  }
  return deck.write({ outputType: "nodebuffer" });
}
