import { lookup } from "node:dns/promises";
import https from "node:https";
import { parse } from "node-html-parser";

const MAX_BYTES = 3 * 1024 * 1024;

export function isPublicAddress(address) {
  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) return false;
  const [a,b,c,d] = address.split(".").map(Number);
  return Math.max(a,b,c,d) <= 255 && a > 0 && a < 224 &&
    ![10,127].includes(a) && !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) && !(a === 172 && b >= 16 && b <= 31) &&
    !(a === 192 && [0,168].includes(b)) && !(a === 192 && b === 88 && c === 99) &&
    !(a === 198 && [18,19].includes(b)) && !(a === 198 && b === 51 && c === 100) &&
    !(a === 203 && b === 0 && c === 113);
}

async function fetchPublic(url, signal) {
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw Error("Use a public HTTPS link without embedded credentials.");
  }
  const addresses = await lookup(url.hostname, { all:true });
  const address = addresses.find(item => item.family === 4)?.address;
  if (!address || addresses.some(item => item.family === 4 && !isPublicAddress(item.address))) {
    throw Error("The link must point to a publicly reachable website.");
  }

  return new Promise((resolve,reject) => {
    const request = https.get(url, {
      signal, family:4, agent:false,
      lookup: (_host, options, callback) => options.all ? callback(null,[{address,family:4}]) : callback(null,address,4),
      headers: { Accept:"text/html, text/plain, application/pdf", "User-Agent":"MORPH/1.0 (user-selected source import)" }
    }, response => {
      const { statusCode, headers } = response;
      if ([301,302,303,307,308].includes(statusCode)) {
        response.destroy();
        return resolve({ redirect:headers.location });
      }
      const type = String(headers["content-type"] || "").split(";")[0].toLowerCase();
      if (statusCode !== 200 || !["text/html","application/xhtml+xml","text/plain","application/pdf"].includes(type)) {
        response.destroy();
        return reject(Error("This link did not return a readable article, text file, or PDF."));
      }
      let size = 0;
      const chunks = [];
      response.on("data", chunk => {
        size += chunk.length;
        if (size > MAX_BYTES) {
          response.destroy(Error("Linked file exceeds 3 MiB."));
          return;
        }
        chunks.push(chunk);
      });
      response.on("end", () => resolve({ bytes:Buffer.concat(chunks), type }));
      response.on("error",reject);
    });
    request.on("error",reject);
  });
}

export function extractArticle(html) {
  const tree = parse(html);
  const title = tree.querySelector("h1")?.text.trim() || tree.querySelector("title")?.text.trim();
  tree.querySelectorAll("script, style, nav, footer, header, aside, noscript, form, iframe, svg").forEach(node => node.remove());
  const article = tree.querySelector("article") || tree.querySelector("main") || tree.querySelector("body") || tree;
  return { title, text:article.structuredText.trim() };
}

export async function readLinkSource(link) {
  let url = new URL(link);
  const signal = AbortSignal.timeout(12000);
  for (let attempt = 0; attempt < 4; attempt++) {
    const result = await fetchPublic(url, signal);
    if (result.redirect) { url = new URL(result.redirect,url); continue; }
    url.hash = "";
    if (result.type === "application/pdf") {
      return { sourceUrl:url.href, name:url.pathname.split("/").pop()?.replace(/\.pdf$/i,"") + ".pdf", encoding:"base64", type:result.type, content:result.bytes.toString("base64") };
    }
    const raw = result.bytes.toString("utf8");
    const { title, text } = result.type === "text/plain" ? {text:raw} : extractArticle(raw);
    if (text.trim().length < 40) throw Error("This link has too little readable content.");
    return { sourceUrl:url.href, name:(title || url.hostname).slice(0,160) + ".txt", encoding:"text", type:"text/plain", content:title && !text.startsWith(title) ? title + "\n" + text : text };
  }
  throw Error("The link redirected too many times.");
}
