const numberCell = /^[+−-]?(?:(?:₹|\$|€|£)\s*)?\d[\d,.]*(?:\s*%)?$/u;
const normalizeCell = value => value.replace(/\s+/gu, " ").trim();

export async function restorePdfTables(bytes, pages, warnings) {
  const candidates = pages.filter(page => page.text.split("\n").filter(line => numberCell.test(line.trim())).length >= 2);
  if (!candidates.length) return 0;
  let document;
  let total = 0;
  try {
    const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
    document = await getDocument({data:Uint8Array.from(bytes),isEvalSupported:false,disableFontFace:true,verbosity:0}).promise;
    for (const record of candidates) {
      const page = await document.getPage(record.page);
      try {
        const { items } = await page.getTextContent();
        const restored = restoreNumericTableRows(record.text, items);
        record.text = restored.text;
        total += restored.tables;
        if (!restored.tables) warnings.push("Page " + record.page + ": numeric cells may have lost their row associations. Review the original layout.");
      } finally {
        page.cleanup();
      }
    }
  } catch {
    warnings.push("PDF table layout could not be checked. Review the original if it contains tables.");
  } finally {
    await document?.destroy();
  }
  return total;
}

export function restoreNumericTableRows(text, items) {
  const positioned = items.filter(item => typeof item.str === "string" && item.str.trim() && item.transform)
    .map(item => ({ value:normalizeCell(item.str), x:item.transform[4], y:item.transform[5] }));
  const rows = [];
  for (const cell of positioned.sort((a,b)=>b.y-a.y || a.x-b.x)) {
    let row = rows.at(-1);
    if (!row || Math.abs(row.y-cell.y) > 2) {
      row = { y:cell.y, cells:[] };
      rows.push(row);
    }
    row.cells.push(cell);
  }
  const numericColumns = row => row?.cells.flatMap((cell,index)=>index>0 && numberCell.test(cell.value)?[index]:[]) || [];
  const validRow = row => row?.cells.length >= 2 && row.cells.length <= 8 &&
    !numberCell.test(row.cells[0].value) && row.cells.every((cell,index)=>!index || cell.x-row.cells[index-1].x >= 34);
  const aligned = (a,b) => a?.cells.length === b?.cells.length && b.cells.every((cell,index)=>Math.abs(cell.x-a.cells[index].x) <= 5);
  const lines = text.split("\n");
  let tables = 0;
  for (let index=0; index<rows.length; index++) {
    const header = rows[index], first = rows[index+1], second = rows[index+2];
    if (!validRow(first) || !validRow(second) || !aligned(header,first) || !aligned(first,second)) continue;
    const sharedNumeric = numericColumns(first).filter(column=>numericColumns(second).includes(column));
    if (!sharedNumeric.length) continue;
    if (header.cells.some(cell=>numberCell.test(cell.value))) continue;
    const spacing = first.y - second.y;
    if (spacing < 6 || Math.abs(header.y-first.y-spacing) > 4) continue;
    const table = [header,first,second];
    let next = index+3;
    while (validRow(rows[next]) && sharedNumeric.every(column=>numericColumns(rows[next]).includes(column)) && aligned(table.at(-1),rows[next]) && Math.abs(table.at(-1).y-rows[next].y-spacing) <= 4) table.push(rows[next++]);
    const columnOrder = header.cells.flatMap((_,column)=>table.map(row=>row.cells[column].value));
    const rowOrder = table.flatMap(row=>row.cells.map(cell=>cell.value));
    const start = lines.findIndex((_,line)=>[columnOrder,rowOrder].some(order=>
      order.every((cell,offset)=>normalizeCell(lines[line+offset] || "")===cell)
    ));
    if (start < 0) continue;
    // Replace only an exact contiguous run in column or row order.
    lines.splice(start,columnOrder.length,...table.map(row=>row.cells.map(cell=>cell.value).join(" | ")));
    tables++;
    index=next-1;
  }
  return {text:lines.join("\n"),tables};
}

export function numericTableRow(text) {
  const [label, ...cells] = text.split("|").map(normalizeCell);
  const numeric = cells.filter(cell=>numberCell.test(cell));
  return /\p{L}/u.test(label) && numeric.length ? {label,value:numeric.length === 1 ? numeric[0] : null} : null;
}
