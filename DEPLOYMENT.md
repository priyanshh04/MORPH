# MORPH deployment

## Render

This repository includes `render.yaml` for a Node web service plus PostgreSQL.

1. Create a Render Blueprint from the repository.
2. Select the `deploy-ready` branch for the first deployment.
3. Set the secret `OPENAI_API_KEY` in Render.
4. Deploy. Render supplies `PORT` and `DATABASE_URL`; the application listens on `0.0.0.0`.
5. Open the service URL and use **Create Account**. Demo credentials are intentionally disabled in production.

Production settings used by the blueprint:
- `NODE_ENV=production`
- `DEMO_MODE=false`
- `SEED_DEMO=false`
- `LLM_PROVIDER=openai`
- `MODEL_NAME=gpt-5.5`
- `DATABASE_SSL=true`
- generated `JWT_SECRET`

### Free-tier warning

The Blueprint currently uses Render's `free` plans so the project can be deployed without assuming a paid budget. Render currently documents that Free Postgres databases expire 30 days after creation and do not provide backups; Free web services also have resource and availability limitations. Treat this configuration as **demo/staging**, not a durable production deployment. Upgrade the web service and Postgres plan before using MORPH for real operational data. See the current Render free-tier documentation for the exact limits.

## Local development

```bash
npm install
copy .env.example .env
npm test
npm start
```

For local demo mode, keep `DEMO_MODE=true`, `SEED_DEMO=true`, and leave `DATABASE_URL` empty. The application uses `data/db.json` locally.

For local PostgreSQL, set `DATABASE_URL` and `DATABASE_SSL=false`.

## Important production behavior

- PostgreSQL is used whenever `DATABASE_URL` is set, preventing Render web-service restarts from losing application state.
- PDF and DOCX uploads are parsed server-side; the browser sends binary files as base64 JSON.
- OpenAI API credentials stay server-side and are never embedded in frontend code.
- Production refuses to start without a strong `JWT_SECRET` and `DATABASE_URL`.
- Demo accounts and demo seed data are disabled by default in production.
- Authenticated users can access their own documents/outputs; ADMIN and OFFICER roles can access shared operational data.
- The health endpoint is `GET /api/health`.

PostgreSQL startup applies migration 001 under an advisory transaction lock. It copies ordered records out of morph_state into morph_records and preserves the legacy table. Back up the database before upgrading and run a single application version during cutover. After cutover, old application builds will only see the pre-migration state. A rollback that preserves newer writes requires an explicit export from morph_records.

To enable optional pgvector search, set MORPH_PGVECTOR=true and MORPH_VECTOR_DIMENSIONS to the configured embedding model's dimensions, up to 2000. The PostgreSQL instance must expose the vector extension and the configured role must have permission to initialize the vector table and index. If the indexed path is unavailable, retrieval can rank cached vectors within MORPH.

## Staging acceptance check

After deploying with PostgreSQL and an inference endpoint, configure MORPH_BASE_URL, MORPH_TEST_EMAIL and MORPH_TEST_PASSWORD in the local shell. Use a dedicated staging account. Run npm.cmd run test:staging from the project directory. This test writes two synthetic source documents and one artifact to staging. It checks PostgreSQL mode, actual use of the configured generation provider, a multi-source follow-up, approval and PDF export. It does not provision services or test distributed failover.

## Keyless staging inference

Run Ollama on the staging host or an inference host reachable over a private network. Pull qwen2.5:1.5b and nomic-embed-text there. Set USE_OPENAI=true, MODEL_NAME=qwen2.5:1.5b, EMBEDDING_MODEL=nomic-embed-text, and MODEL_BASE_URL to the private Ollama URL ending in /v1. Leave OPENAI_API_KEY empty. A localhost URL on Render points to the Render instance itself. Keep Ollama on loopback or a protected private network because its local compatible API does not authenticate callers.
For the small Qwen Ollama profile set MORPH_OLLAMA_STRUCTURED=true to request structured evidence markers.
