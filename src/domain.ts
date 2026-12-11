export const MAX_RECORDS = 1_000;
export const MAX_RECORD_BYTES = 16_384;

export type ServiceRecord = {
  kind: "service";
  id: string;
  name: string;
  department: string;
  status: "active" | "inactive";
  updatedAt: string;
};

export type CitizenRecord = {
  kind: "citizen";
  id: string;
  fullName: string;
  email?: string;
  status: "active" | "inactive";
};

export type ProjectRecord = {
  kind: "project";
  id: string;
  name: string;
  department: string;
  status: "planned" | "active" | "completed" | "cancelled";
  startDate: string;
  endDate?: string;
};

export type GovernmentRecord = ServiceRecord | CitizenRecord | ProjectRecord;

export type Diagnostic = {
  index: number | null;
  path: string;
  code: string;
  message: string;
  severity: "error";
};

export type ImportRow = {
  index: number;
  valid: boolean;
  record?: GovernmentRecord;
  diagnostics: Diagnostic[];
};

export type ValidationResult = {
  valid: boolean;
  accepted: number;
  rejected: number;
  rows: ImportRow[];
  diagnostics: Diagnostic[];
};

const serviceFields = ["kind", "id", "name", "department", "status", "updatedAt"];
const citizenFields = ["kind", "id", "fullName", "email", "status"];
const projectFields = ["kind", "id", "name", "department", "status", "startDate", "endDate"];

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function add(
  diagnostics: Diagnostic[],
  index: number,
  field: string,
  code: string,
  message: string,
): void {
  diagnostics.push({ index, path: `records[${index}]${field ? `.${field}` : ""}`, code, message, severity: "error" });
}

function text(
  value: unknown,
  field: string,
  index: number,
  diagnostics: Diagnostic[],
  maxLength: number,
  required = true,
): string | undefined {
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string" || value.trim().length === 0) {
    add(diagnostics, index, field, "invalid_string", `${field} must be a non-empty string.`);
    return undefined;
  }
  const normalized = value.trim();
  if (normalized.length > maxLength) {
    add(diagnostics, index, field, "value_too_long", `${field} must be at most ${maxLength} characters.`);
    return undefined;
  }
  return normalized;
}

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 19) === value.slice(0, 19);
}

function validateRecord(value: unknown, index: number): ImportRow {
  const diagnostics: Diagnostic[] = [];
  if (!isObject(value)) {
    add(diagnostics, index, "", "invalid_record", "Each record must be a JSON object.");
    return { index, valid: false, diagnostics };
  }

  const kindValue = value.kind;
  if (kindValue !== "service" && kindValue !== "citizen" && kindValue !== "project") {
    add(diagnostics, index, "kind", "unsupported_kind", "kind must be service, citizen, or project.");
    return { index, valid: false, diagnostics };
  }
  const kind = kindValue;
  const allowedFields = kind === "service" ? serviceFields
    : kind === "citizen" ? citizenFields
      : projectFields;

  for (const key of Object.keys(value)) {
    if (!allowedFields.includes(key)) {
      add(diagnostics, index, key, "unknown_field", `${key} is not allowed for ${kind} records.`);
    }
  }

  const id = text(value.id, "id", index, diagnostics, 64);
  if (id && !/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(id)) {
    add(diagnostics, index, "id", "invalid_id", "id may contain letters, digits, dot, underscore, colon, and hyphen.");
  }
  const status = text(value.status, "status", index, diagnostics, 24);
  let record: GovernmentRecord | undefined;

  if (kind === "service") {
    const name = text(value.name, "name", index, diagnostics, 120);
    const department = text(value.department, "department", index, diagnostics, 120);
    const updatedAt = text(value.updatedAt, "updatedAt", index, diagnostics, 32);
    if (status && status !== "active" && status !== "inactive") {
      add(diagnostics, index, "status", "invalid_status", "service status must be active or inactive.");
    }
    if (updatedAt && !validDate(updatedAt)) {
      add(diagnostics, index, "updatedAt", "invalid_datetime", "updatedAt must be a valid UTC ISO-8601 datetime.");
    }
    if (id && name && department && updatedAt && (status === "active" || status === "inactive")) {
      record = { kind, id, name, department, status, updatedAt };
    }
  } else if (kind === "citizen") {
    const fullName = text(value.fullName, "fullName", index, diagnostics, 120);
    const email = text(value.email, "email", index, diagnostics, 254, false);
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      add(diagnostics, index, "email", "invalid_email", "email must be a valid email address.");
    }
    if (status && status !== "active" && status !== "inactive") {
      add(diagnostics, index, "status", "invalid_status", "citizen status must be active or inactive.");
    }
    if (id && fullName && (status === "active" || status === "inactive")
      && (!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      record = { kind, id, fullName, ...(email ? { email } : {}), status };
    }
  } else {
    const name = text(value.name, "name", index, diagnostics, 120);
    const department = text(value.department, "department", index, diagnostics, 120);
    const startDate = text(value.startDate, "startDate", index, diagnostics, 32);
    const endDate = text(value.endDate, "endDate", index, diagnostics, 32, false);
    if (status && !["planned", "active", "completed", "cancelled"].includes(status)) {
      add(diagnostics, index, "status", "invalid_status", "project status must be planned, active, completed, or cancelled.");
    }
    if (startDate && !validDate(startDate)) {
      add(diagnostics, index, "startDate", "invalid_datetime", "startDate must be a valid UTC ISO-8601 datetime.");
    }
    if (endDate && !validDate(endDate)) {
      add(diagnostics, index, "endDate", "invalid_datetime", "endDate must be a valid UTC ISO-8601 datetime.");
    }
    if (startDate && endDate && Date.parse(endDate) < Date.parse(startDate)) {
      add(diagnostics, index, "endDate", "date_order", "endDate must not be earlier than startDate.");
    }
    if (id && name && department && startDate && ["planned", "active", "completed", "cancelled"].includes(status ?? "")
      && validDate(startDate) && (!endDate || validDate(endDate))) {
      record = { kind, id, name, department, status: status as ProjectRecord["status"], startDate, ...(endDate ? { endDate } : {}) };
    }
  }

  if (diagnostics.length > 0) return { index, valid: false, diagnostics };
  return { index, valid: true, record, diagnostics };
}

export function validateImport(input: unknown): ValidationResult {
  const diagnostics: Diagnostic[] = [];
  if (!isObject(input) || !Array.isArray(input.records)) {
    return {
      valid: false,
      accepted: 0,
      rejected: 0,
      rows: [],
      diagnostics: [{ index: null, path: "records", code: "records_required", message: "Request body must contain a records array.", severity: "error" }],
    };
  }
  if (input.records.length > MAX_RECORDS) {
    diagnostics.push({
      index: null,
      path: "records",
      code: "record_limit_exceeded",
      message: `At most ${MAX_RECORDS} records may be submitted per import.`,
      severity: "error",
    });
    return { valid: false, accepted: 0, rejected: input.records.length, rows: [], diagnostics };
  }

  const rows = input.records.map((value, index) => {
    let row: ImportRow;
    try {
      row = validateRecord(value, index);
      if (Buffer.byteLength(JSON.stringify(value), "utf8") > MAX_RECORD_BYTES) {
        row.diagnostics.push({
          index,
          path: `records[${index}]`,
          code: "record_too_large",
          message: `Each record must be at most ${MAX_RECORD_BYTES} bytes.`,
          severity: "error",
        });
        row.valid = false;
        delete row.record;
      }
    } catch {
      row = {
        index,
        valid: false,
        diagnostics: [{
          index,
          path: `records[${index}]`,
          code: "unserializable_record",
          message: "Record must contain only JSON-compatible values.",
          severity: "error",
        }],
      };
    }
    return row;
  });

  const firstSeen = new Map<string, number>();
  for (const row of rows) {
    const raw = input.records[row.index];
    if (!isObject(raw) || (raw.kind !== "service" && raw.kind !== "citizen" && raw.kind !== "project")
      || typeof raw.id !== "string" || raw.id.trim().length === 0) continue;
    const key = `${raw.kind}:${raw.id.trim()}`;
    const first = firstSeen.get(key);
    if (first === undefined) firstSeen.set(key, row.index);
    else {
      const diagnostic: Diagnostic = {
        index: row.index,
        path: `records[${row.index}].id`,
        code: "duplicate_id",
        message: `id duplicates ${raw.kind} record at index ${first}.`,
        severity: "error",
      };
      row.diagnostics.push(diagnostic);
      row.valid = false;
      delete row.record;
    }
  }

  const accepted = rows.filter((row) => row.valid).length;
  return {
    valid: accepted === rows.length,
    accepted,
    rejected: rows.length - accepted,
    rows,
    diagnostics: rows.flatMap((row) => row.diagnostics),
  };
}
