export async function rankPgVector(pool, { chunks, query, vectors, model, limit, dimensions }) {
  if (!pool || !Number.isInteger(dimensions) || dimensions < 1 || dimensions > 2000 ||
      query.length !== dimensions || !query.every(Number.isFinite)) return null;
  const rows = chunks.flatMap((chunk, index) => {
    const vector = vectors[index];
    return vector?.length === dimensions && vector.every(Number.isFinite)
      ? [{ id: chunk.id, embedding: JSON.stringify(vector) }] : [];
  });
  if (!rows.length) return null;

  const table = "morph_vectors_" + dimensions;
  const operator = "<=>";
  await pool.query("CREATE EXTENSION IF NOT EXISTS vector");
  await pool.query("CREATE TABLE IF NOT EXISTS " + table + " (model text NOT NULL, chunk_id text NOT NULL, embedding vector(" + dimensions + ") NOT NULL, PRIMARY KEY(model, chunk_id))");
  await pool.query("CREATE INDEX IF NOT EXISTS " + table + "_hnsw ON " + table + " USING hnsw (embedding vector_cosine_ops)");
  await pool.query("INSERT INTO " + table + " (model, chunk_id, embedding) SELECT $1, id, embedding::vector FROM jsonb_to_recordset($2::jsonb) AS row(id text, embedding text) ON CONFLICT (model, chunk_id) DO NOTHING", [model, JSON.stringify(rows)]);
  const { rows: ranked } = await pool.query(
    "SELECT chunk_id FROM " + table + " WHERE model = $1 AND chunk_id = ANY($2::text[]) AND embedding " + operator +
    " $3::vector < 0.8 ORDER BY embedding " + operator + " $3::vector LIMIT $4",
    [model, rows.map(row => row.id), JSON.stringify(query), limit]
  );
  const candidates = new Map(chunks.map(chunk => [chunk.id, chunk]));
  return ranked.map(row => candidates.get(row.chunk_id)).filter(Boolean);
}
