# ECO Government Import Validator

Strict, dependency-light TypeScript validation for government **service**, **citizen**, and **project** imports. It reports row-level diagnostics and applies request, record-count, and per-record size limits. Validation is deliberately non-persistent: submit records to validate their shape before handing them to an authorized import process.

## Run locally

```sh
npm ci
npm run check
npm run lint
npm test
npm run build
npm start
```

The HTTP server listens on `127.0.0.1:4173` by default; set `PORT` to change the port.

## API

- `GET /health` — readiness and service name.
- `POST /validate` — validate `{ "records": [...] }`; invalid rows are returned with diagnostics, not persisted.
- Maximum request body: 1 MiB.
- Maximum batch: 1,000 records.
- Maximum serialized record: 16 KiB.

Example:

```sh
curl -sS -X POST http://127.0.0.1:4173/validate \
  -H 'content-type: application/json' \
  -d '{"records":[{"kind":"service","id":"permit-desk","name":"Permit desk","department":"Civic services","status":"active","updatedAt":"2026-10-12T12:00:00Z"}]}'
```

Rows identify their source index, validity, normalized record (when accepted), and diagnostics with stable `code`, `path`, and human-readable `message`. Entity-specific allowed fields are strict; IDs must be unique within a kind in one batch. Citizen imports intentionally accept only a name, optional email, and active/inactive status—do not send national identifiers or other unnecessary sensitive data.

See [architecture](docs/architecture.md) and the [documentation index](docs/index.html).

## Privacy and deployment

The validator does not persist or authenticate submissions and binds to loopback by default. It is a local validation component, not a public import gateway. Production use requires an authorized caller, transport security, privacy controls, and a separate reviewed persistence/import workflow.
