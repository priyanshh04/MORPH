import path from "node:path";
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";

const elements = (node, name) => Array.from(node.getElementsByTagNameNS("*", name));
const text = (node, name) => elements(node, name).map(item => item.textContent).join("");

async function xml(zip, name, optional = false) {
  const entry = zip.file(name);
  if (!entry && optional) return null;
  if (!entry || entry._data.uncompressedSize > 8 * 1024 * 1024) throw new Error("Missing or oversized Office document component");
  const source = await entry.async("string");
  if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw new Error("Unsupported Office XML declaration");
  return new DOMParser().parseFromString(source, "application/xml");
}

function relationshipId(node) {
  return node.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id");
}

async function relationships(zip, part) {
  const directory = path.posix.dirname(part);
  const document = await xml(zip, directory + "/_rels/" + path.posix.basename(part) + ".rels");
  return new Map(elements(document, "Relationship").filter(item => item.getAttribute("TargetMode") !== "External").map(item => {
    const target = item.getAttribute("Target");
    return [item.getAttribute("Id"), target.startsWith("/") ? target.slice(1) : path.posix.normalize(directory + "/" + target)];
  }));
}

export async function extractOffice(buffer, extension) {
  const zip = await JSZip.loadAsync(buffer);
  if (extension === "xlsx") {
    const part = "xl/workbook.xml";
    const workbook = await xml(zip, part);
    const targets = await relationships(zip, part);
    const strings = await xml(zip, "xl/sharedStrings.xml", true);
    const shared = strings ? elements(strings, "si").map(item => text(item, "t")) : [];
    return extractPages(elements(workbook, "sheet"), async sheet => {
      const name = sheet.getAttribute("name");
      const table = await xml(zip, targets.get(relationshipId(sheet)));
      const rows = elements(table, "row").map(row => elements(row, "c").map(cell => {
        const type = cell.getAttribute("t");
        const value = text(cell, "v");
        const content = type === "s" && value !== "" ? shared[Number(value)] : type === "inlineStr" ? text(cell, "t") : value;
        return content ? cell.getAttribute("r") + ": " + content : "";
      }).filter(Boolean).join(" | ")).filter(Boolean);
      return { section: name, text: rows.join("\n") };
    });
  }

  const part = "ppt/presentation.xml";
  const presentation = await xml(zip, part);
  const targets = await relationships(zip, part);
  return extractPages(elements(presentation, "sldId"), async (reference, page) => {
    const slidePart = targets.get(relationshipId(reference));
    const slide = await xml(zip, slidePart);
    const paragraphs = elements(slide, "p").map(item => text(item, "t")).filter(Boolean);
    const relationPart = path.posix.dirname(slidePart) + "/_rels/" + path.posix.basename(slidePart) + ".rels";
    if (zip.file(relationPart)) {
      const slideTargets = await relationships(zip, slidePart);
      const notesPart = [...slideTargets.values()].find(target => /^ppt\/notesSlides\/notesSlide\d+\.xml$/.test(target));
      if (notesPart) {
        const notes = await xml(zip, notesPart);
        for (const shape of elements(notes, "sp")) {
          if (elements(shape, "ph").some(item => item.getAttribute("type") === "body")) {
            paragraphs.push(...elements(shape, "p").map(item => text(item, "t")).filter(Boolean).map(value => "Speaker note: " + value));
          }
        }
      }
    }
    return { section: "Slide " + page, text: paragraphs.join("\n") };
  });
}

async function extractPages(references, read) {
  if (references.length > 100) throw new Error("Office document exceeds the 100 sheet or slide limit");
  const pages = [];
  for (const reference of references) {
    const page = pages.length + 1;
    pages.push({ page, ...await read(reference, page) });
  }
  return pages;
}
