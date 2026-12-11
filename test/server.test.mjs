import test from "node:test";
import assert from "node:assert/strict";
import { validateImport, MAX_RECORDS } from "../dist/domain.js";
import { createApp } from "../dist/server.js";

const service = (id = "svc-1") => ({
  kind: "service",
  id,
  name: "Permit desk",
  department: "Civic services",
  status: "active",
  updatedAt: "2026-10-12T12:00:00Z",
});

test("validates service, citizen, and project records with strict fields", () => {
  const result = validateImport({ records: [
    service(),
    { kind: "citizen", id: "cit-1", fullName: "A. Resident", status: "active" },
    { kind: "project", id: "prj-1", name: "Library", department: "Public works", status: "planned", startDate: "2026-11-01T00:00:00Z" },
  ] });
  assert.equal(result.valid, true);
  assert.equal(result.accepted, 3);
  assert.deepEqual(result.rows.map((row) => row.record?.kind), ["service", "citizen", "project"]);
});

test("returns row diagnostics and rejects duplicates and unknown fields", () => {
  const result = validateImport({ records: [
    service("same"),
    { ...service("same"), internalNote: "unexpected" },
    { kind: "project", id: "later", name: "Bridge", department: "Works", status: "active", startDate: "2026-12-01T00:00:00Z", endDate: "2026-01-01T00:00:00Z" },
  ] });
  assert.equal(result.valid, false);
  assert.equal(result.accepted, 1);
  assert.equal(result.rejected, 2);
  assert.ok(result.diagnostics.some((item) => item.code === "unknown_field" && item.index === 1));
  assert.ok(result.diagnostics.some((item) => item.code === "duplicate_id" && item.index === 1));
  assert.ok(result.diagnostics.some((item) => item.code === "date_order" && item.index === 2));
});

test("enforces import count and per-record size limits", () => {
  const tooMany = validateImport({ records: Array.from({ length: MAX_RECORDS + 1 }, () => service()) });
  assert.equal(tooMany.valid, false);
  assert.equal(tooMany.diagnostics[0].code, "record_limit_exceeded");

  const large = validateImport({ records: [{ ...service(), name: "x".repeat(16_400) }] });
  assert.equal(large.rows[0].valid, false);
  assert.ok(large.diagnostics.some((item) => item.code === "record_too_large"));

  const impossibleDate = validateImport({ records: [{ ...service(), updatedAt: "2026-02-31T12:00:00Z" }] });
  assert.equal(impossibleDate.valid, false);
  assert.ok(impossibleDate.diagnostics.some((item) => item.code === "invalid_datetime"));
});

test("HTTP endpoint returns row diagnostics and rejects oversized requests", async (t) => {
  const app = createApp();
  const server = app;
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  const response = await fetch(`${base}/validate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ records: [service()] }),
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).accepted, 1);

  const oversized = await fetch(`${base}/validate`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ records: [service()], padding: "x".repeat(1_050_000) }),
  });
  assert.equal(oversized.status, 413);
});

test("platform adds readiness, metrics, request IDs, and optional API-key auth", async (t) => {
  process.env.ECO_API_KEY = "test-service-key";
  t.after(() => delete process.env.ECO_API_KEY);
  const app = createApp();
  await new Promise((resolve) => app.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise((resolve, reject) => app.close((error) => error ? reject(error) : resolve())));
  const address = app.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  const ready = await fetch(`${base}/ready`);
  assert.equal(ready.status, 200);
  assert.ok(ready.headers.get("x-request-id"));

  const unauthorized = await fetch(`${base}/metrics`);
  assert.equal(unauthorized.status, 401);

  const metrics = await fetch(`${base}/metrics`, {
    headers: { authorization: "Bearer test-service-key" },
  });
  assert.equal(metrics.status, 200);
  assert.match(await metrics.text(), /eco_requests_total/);

  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
});
