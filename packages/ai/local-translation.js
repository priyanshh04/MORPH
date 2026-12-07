import path from "node:path";

export const LOCAL_HINDI_MODEL = "Xenova/nllb-200-distilled-600M";
let loadedModel;

export async function getLocalHindiModel({ download = false } = {}) {
  if (!loadedModel) {
    loadedModel = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      env.cacheDir = path.resolve(process.env.MORPH_TRANSLATION_CACHE || ".morph-models");
      return pipeline("translation", LOCAL_HINDI_MODEL, {
        device:"cpu", dtype:"q8", local_files_only:!download
      });
    })().catch(error => { loadedModel=undefined; throw error; });
  }
  return loadedModel;
}

export function translateLocalHindi(text, options = {}) {
  return translateLocalText(text,{...options,from:"eng_Latn",to:"hin_Deva"});
}

export async function translateLocalText(text, {from = "eng_Latn",to,download = false} = {}) {
  const options = {download};
  if (from === to || !to) return text;
  const translator = await getLocalHindiModel(options);
  const passages = new Map();
  return translateMarkedPassages(text, async passage => {
    if (passages.has(passage)) return passages.get(passage);
    const output = await translator(passage, {
      src_lang:from, tgt_lang:to, max_new_tokens:190, num_beams:2
    });
    const translated = output[0]?.translation_text?.trim();
    passages.set(passage,translated);
    return translated;
  });
}

export async function translateMarkedPassages(text, translate) {
  // Never send citation markers through the translator. Keep them with their clause.
  const parts = String(text).split(/(\[\d+\])/g);
  for (let index=0; index<parts.length; index+=2) {
    const original = parts[index];
    if (!original.trim()) continue;
    const leading = original.match(/^\s*/)?.[0] || "";
    const trailing = original.match(/\s*$/)?.[0] || "";
    const lines = original.trim().split("\n");
    const translated = [];
    for (const line of lines) {
      if (!line.trim()) { translated.push(""); continue; }
      const heading = line.match(/^\s{0,3}(?:#{1,6} |[-•] |\d+[.)] )/)?.[0] || "";
      const value = line.slice(heading.length);
      if (value.length > 900) throw Error("Passage is too long for the local translator.");
      const result = await translate(value);
      if (!result || /\[\d+\]/.test(result)) throw Error("The local translator produced an invalid clause.");
      translated.push(heading + result);
    }
    parts[index] = leading + translated.join("\n") + trailing;
  }
  return parts.join("");
}
