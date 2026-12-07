# API Reference

All protected endpoints require:

```text
Authorization: Bearer <token>
```

## Auth

`POST /api/auth/login`

```json
{ "email": "officer@transformai.gov", "password": "Officer@123" }
```

`POST /api/auth/register`

```json
{ "name": "User", "email": "user@example.gov", "password": "StrongPassword" }
```

## Documents

`POST /api/documents/upload`

```json
{
  "name": "notification.txt",
  "type": "text/plain",
  "department": "Social Welfare",
  "content": "Source text..."
}
```

`GET /api/documents`

`POST /api/documents/:id/chat`

```json
{ "question": "What is the deadline?" }
```

`POST /api/documents/compare`

```json
{ "documentIds": ["doc_a", "doc_b"] }
```

## Transformations

`POST /api/transformations`

```json
{
  "documentIds": ["doc_id"],
  "outputTypes": ["Citizen Simplifier", "Officer Brief", "FAQ Generator"],
  "audience": "Citizen",
  "tone": "Simple",
  "length": "Medium",
  "channel": "Website",
  "language": "English"
}
```

`GET /api/transformations`

`POST /api/transformations/:id/verify`

`POST /api/transformations/:id/version`

```json
{ "content": "Edited output content" }
```

## Export

`POST /api/exports/:id`

```json
{ "format": "md" }
```

Supported formats are `md`, `txt`, `json`, `html`, `docx`, `pdf`, and `pptx`. Binary file content is base64 encoded. The response includes a filename, MIME type, and file content. Export returns 409 until the current version is approved.

## Analytics

`GET /api/analytics`

## Review and upload behavior

POST /api/transformations/:id/review accepts status (Approved or Revision Requested) and an integer version. A stale version returns 409. Saving a new version clears approval and recomputes the verification scores.

A batch transformation returns outputs and failures arrays. Retry an individual failed artifact using the same controls and a single output type.

For a binary upload set encoding to base64 and pass the complete file bytes encoded in content. Uploads with no usable text return 422. Successful ingestion includes extraction quality metadata when using the current parser.

## Additional routes

- GET /api/documents/:id returns full source text. To create a correction via upload, send correctsDocumentId and encoding=text. The original remains available.
- POST /api/ask accepts documentIds, question, and optional history with question/answer pairs. Sources are checked against the caller's access.
- POST /api/generation-jobs accepts the transformation fields and returns 202 plus a jobId. GET /api/generation-jobs/:id returns persisted item status, outputs, and failures.
- GET /api/transformations/:id/versions returns newest-first history. POST to the version endpoint with historical text to restore it as a new version.

## Background ingestion and originals

- POST /api/ingestion-jobs accepts a base64 upload and returns 202 with its job ID.
- GET /api/ingestion-jobs/:id returns the owner-visible state, processed document or error.
- GET /api/documents/:id/original returns the owner-authorized original when the upload fit the 8 MiB encoded retention limit.
