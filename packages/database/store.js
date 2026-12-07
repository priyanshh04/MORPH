import { setTimeout as delay } from "node:timers/promises";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { CONFIG } from "../shared/config.js";

const { Pool } = pg;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const dataDir = process.env.MORPH_DATA_DIR ? path.resolve(process.env.MORPH_DATA_DIR) : path.join(root, "data");
const dbFile = path.join(dataDir, "db.json");

export const now = () => new Date().toISOString();
export const id = (prefix) => `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;

const initial = {
  users: [], documents: [], document_chunks: [], document_facts: [], document_entities: [], transformations: [],
  transformation_versions: [], generated_outputs: [], citations: [], verification_results: [], templates: [],
  usage_analytics: [], audit_logs: [], generation_jobs: [], document_originals: [], ingestion_jobs: [], conversations: []
};

let pool;
let pgReady;
let localWrites = Promise.resolve();

async function getPool() {
  if (!CONFIG.databaseUrl) return null;
  if (!pool) {
    pool = new Pool({ connectionString: CONFIG.databaseUrl, ssl: CONFIG.dbSsl ? { rejectUnauthorized: false } : false, max: Number(process.env.DB_POOL_SIZE || 5) });
    pgReady = initializePostgres();
  }
  await pgReady;
  return pool;
}

async function initializePostgres() {
  const migration = await readFile(new URL("./migrations/001-record-storage.sql", import.meta.url), "utf8");
  await postgresTransaction(pool, async client => {
    await client.query("SELECT pg_advisory_xact_lock(26154, 1)");
    await client.query("CREATE TABLE IF NOT EXISTS morph_state (id integer PRIMARY KEY, data jsonb NOT NULL)");
    await client.query("CREATE TABLE IF NOT EXISTS morph_schema_migrations (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
    const { rowCount } = await client.query("SELECT version FROM morph_schema_migrations WHERE version = 1");
    if (!rowCount) await client.query(migration);
  });
}

async function postgresTransaction(dbPool, operation) {
  const client = await dbPool.connect();
  try {
    await client.query("BEGIN");
    const result = await operation(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function readRecords(client) {
  const db = structuredClone(initial);
  const { rows } = await client.query("SELECT collection, record FROM morph_records ORDER BY collection, position");
  for (const { collection, record } of rows) {
    if (Object.hasOwn(db, collection)) db[collection].push(record);
  }
  return db;
}

async function syncRecords(client, db, previous = {}) {
  for (const name of Object.keys(initial)) {
    const records = db[name] || [];
    const old = previous[name] || [];
    const updates = records.flatMap((record, position) =>
      JSON.stringify(record) === JSON.stringify(old[position]) ? [] : [{ position, record }]);
    if (updates.length) {
      await client.query(
        "INSERT INTO morph_records (collection, position, record) SELECT $1, item.position, item.record FROM jsonb_to_recordset($2::jsonb) AS item(position integer, record jsonb) ON CONFLICT (collection, position) DO UPDATE SET record = EXCLUDED.record",
        [name, JSON.stringify(updates)]
      );
    }
    if (records.length < old.length) await client.query("DELETE FROM morph_records WHERE collection = $1 AND position >= $2", [name, records.length]);
  }
}

export async function readDb() {
  const dbPool = await getPool();
  if (dbPool) {
    return readRecords(dbPool);
  }
  await mkdir(dataDir, { recursive: true });
  try {
    const parsed = JSON.parse(await readFile(dbFile, "utf8"));
    return { ...initial, ...parsed };
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return structuredClone(initial);
  }
}

export async function writeDb(db) {
  const dbPool = await getPool();
  if (dbPool) {
    await postgresTransaction(dbPool, async client => {
      await client.query("SELECT pg_advisory_xact_lock(26154, 1)");
      await syncRecords(client, db, await readRecords(client));
    });
    return;
  }
  await mkdir(dataDir, { recursive: true });
  const temporaryFile = dbFile + ".tmp";
  await writeFile(temporaryFile, JSON.stringify(db, null, 2));
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(temporaryFile, dbFile);
      break;
    } catch (error) {
      if (attempt >= 5 || !["EPERM", "EBUSY", "EACCES"].includes(error.code)) throw error;
      await delay(15 * 2 ** attempt);
    }
  }
}

export async function mutateDb(fn) {
  const dbPool = await getPool();
  if (!dbPool) {
    const operation = localWrites.then(async () => {
      const db = await readDb();
      const result = await fn(db);
      await writeDb(db);
      return result;
    });
    localWrites = operation.catch(() => {});
    return operation;
  }
  return postgresTransaction(dbPool, async client => {
    await client.query("SELECT pg_advisory_xact_lock(26154, 1)");
    const previous = await readRecords(client);
    const db = structuredClone(previous);
    const result = await fn(db);
    await syncRecords(client, db, previous);
    return result;
  });
}

export async function logAudit(userId, action, details = {}) {
  await mutateDb((db) => {
    db.audit_logs.push({ id: id("audit"), userId, action, details, createdAt: now() });
  });
}

export async function closeDb() {
  if (pool) await pool.end();
}

export async function searchPostgresVectors(options) {
  if (process.env.MORPH_PGVECTOR !== "true") return null;
  try {
    const { rankPgVector } = await import("./vector.js");
    return await rankPgVector(await getPool(), options);
  } catch {
    return null;
  }
}
