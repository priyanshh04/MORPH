export async function retrieveHybrid({ chunks, question, lexical, embed, embedChunks, vectorSearch, limit = 8 }) {
  const lexicalRank = lexical(chunks, question, limit * 2);
  if (!embed || !chunks.length) return lexicalRank.slice(0, limit);

  const candidates = chunks.slice(0, 200);
  try {
    let query, vectors;
    if (embedChunks) {
      [query] = await embed([question]);
      vectors = await embedChunks(candidates);
    } else {
      [query, ...vectors] = await embed([question, ...candidates.map(chunk => chunk.text)]);
    }
    if (!query?.length || vectors.length !== candidates.length) throw new Error("Invalid embedding response");
    const indexed = await vectorSearch?.(candidates, query, vectors, limit * 2);
    const semanticRank = indexed?.length ? indexed : candidates.map((chunk, index) => ({ chunk, score: cosine(query, vectors[index]) }))
      .filter(item => item.score > 0.2)
      .sort((a, b) => b.score - a.score)
      .slice(0, limit * 2)
      .map(item => item.chunk);

    const ranked = new Map();
    for (const ranking of [lexicalRank, semanticRank]) {
      ranking.forEach((chunk, index) => {
        const existing = ranked.get(chunk.id);
        ranked.set(chunk.id, { chunk, score: (existing?.score || 0) + 1 / (60 + index + 1) });
      });
    }
    return [...ranked.values()].sort((a, b) => b.score - a.score).slice(0, limit).map(item => item.chunk);
  } catch {
    return lexicalRank.slice(0, limit);
  }
}

function cosine(a, b) {
  if (!Array.isArray(b) || a.length !== b.length) return 0;
  let dot = 0;
  let aSquared = 0;
  let bSquared = 0;
  for (let index = 0; index < a.length; index++) {
    dot += a[index] * b[index];
    aSquared += a[index] ** 2;
    bSquared += b[index] ** 2;
  }
  return dot / Math.sqrt(aSquared * bSquared) || 0;
}
