import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { MAX_RECORDS, validateImport } from "./domain.js";
import { withPlatform } from "./platform.js";

const MAX_BODY_BYTES = 1_048_576;

function send(response: ServerResponse, status: number, body: unknown): void {
  response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  response.end(JSON.stringify(body));
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString();
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
      throw Object.assign(new Error(`Request body exceeds ${MAX_BODY_BYTES} bytes.`), { status: 413 });
    }
  }
  try {
    return JSON.parse(body) as unknown;
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
  }
}

export function createApp(): Server {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.method === "GET" && url.pathname === "/health") {
      return send(response, 200, { status: "ok", service: "eco-government-import-validator" });
    }
    if (request.method === "GET" && url.pathname === "/") {
      return send(response, 200, { service: "eco-government-import-validator", endpoint: "POST /validate", maxRecords: MAX_RECORDS });
    }
    if (request.method !== "POST" || url.pathname !== "/validate") {
      return send(response, 404, { error: "not_found", message: "Route not found." });
    }
    try {
      const result = validateImport(await readJson(request));
      return send(response, 200, result);
    } catch (error) {
      const status = typeof error === "object" && error !== null && "status" in error
        ? Number(error.status) : 400;
      return send(response, status, { error: status === 413 ? "payload_too_large" : "invalid_request", message: error instanceof Error ? error.message : "Invalid request." });
    }
  });
  return withPlatform(server, "eco-government-import-validator");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const port = Number(process.env.PORT ?? 4173);
  const server = createApp();
  server.listen(port, "127.0.0.1", () => console.log(`eco-government-import-validator listening on http://127.0.0.1:${port}`));
}
