# Architecture

## Validation flow

`POST /validate` reads a bounded JSON request, then delegates to the pure `validateImport` function. The function checks the batch envelope and each record independently, normalizes allowed strings, enforces entity schemas, then detects duplicate `(kind, id)` pairs. It returns accepted/rejected counts, row results, and stable diagnostics; no input is written to disk.

## Record contracts

- **Service:** `kind`, `id`, `name`, `department`, `status` (`active` or `inactive`), `updatedAt` (UTC ISO-8601).
- **Citizen:** `kind`, `id`, `fullName`, optional `email`, and `status` (`active` or `inactive`).
- **Project:** `kind`, `id`, `name`, `department`, `status` (`planned`, `active`, `completed`, or `cancelled`), `startDate`, and optional `endDate`.

Unknown fields and malformed values are errors. IDs are unique per record kind within a batch. Diagnostics use zero-based row indices; envelope errors use a `null` index.

## Resource and privacy boundaries

The HTTP layer caps request bodies at 1 MiB. Validation caps batches at 1,000 records and individual serialized records at 16 KiB. These limits prevent unbounded work on a single request; they are not a substitute for rate limiting or authentication. Citizen data should be minimized, and this service must remain behind an authorized import boundary because it does not authenticate callers or persist data.

## Tests and checks

`npm run check`, `npm run lint`, `npm test`, and `npm run build` type-check, lint, exercise schema/limits/HTTP behavior, and emit the runnable service in `dist/`.
