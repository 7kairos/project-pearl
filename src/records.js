import { field, HttpError, requireObject } from "./http.js";

const kinds = new Set(["course", "task", "opportunity", "evidence"]);
const identifier = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
const dateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/;
const statuses = {
  task: new Set(["not_started", "in_progress", "blocked", "completed", "canceled"]),
  opportunity: new Set([
    "discovered",
    "interested",
    "preparing",
    "applied",
    "interviewing",
    "offered",
    "rejected",
    "withdrawn",
    "closed",
  ]),
};

function isDate(value) {
  return (
    dateOnly.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}

function readDate(value, label, timestamp) {
  if (value == null || value === "") return null;
  const valid =
    typeof value === "string" &&
    (timestamp
      ? dateTime.test(value) && isDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value))
      : isDate(value));
  if (!valid)
    throw new HttpError(400, `${label} needs an ISO date${timestamp ? " and time with an offset" : ""}.`);
  return value;
}

export function recordId(value) {
  if (typeof value !== "string" || !identifier.test(value)) {
    throw new HttpError(400, "Use a record ID with letters, numbers, dots, hyphens or underscores.");
  }
  return value;
}

export function normalizeRecord(input, now = new Date(), generateId = () => crypto.randomUUID()) {
  const data = requireObject(input);
  const { kind } = data;
  if (!kinds.has(kind)) throw new HttpError(400, "Choose a supported record type.");
  const employer = kind === "opportunity" ? field(data.employer, "Employer", 120, true) : "";
  const role = kind === "opportunity" ? field(data.role, "Role", 140, true) : "";
  const title = kind === "opportunity" ? `${employer} · ${role}` : field(data.title, "Title", 160, true);
  const status =
    field(data.status, "Status", 25) ||
    (kind === "task" ? "not_started" : kind === "opportunity" ? "discovered" : "");
  if (status && !statuses[kind]?.has(status)) throw new HttpError(400, "Unsupported record status.");
  const dueDate = readDate(data.dueDate, "Deadline", false);
  const dueAt = readDate(data.dueAt, "Deadline time", true);
  if (dueDate && dueAt) throw new HttpError(400, "Use a date-only deadline or an exact deadline time.");
  const lastVerifiedAt = readDate(data.lastVerifiedAt, "Last verified", true);
  const source = field(data.source, "Source", 600);
  return {
    id: data.id == null || data.id === "" ? generateId() : recordId(data.id),
    kind,
    title,
    employer,
    role,
    status,
    dueDate,
    dueAt,
    personalTargetDate: readDate(data.personalTargetDate, "Personal target", false),
    source,
    lastVerifiedAt,
    notes: field(data.notes, "Notes", 12_000),
    updatedAt: now.toISOString(),
  };
}

export function fromTemplate(input) {
  const data = requireObject(input);
  if ("employer" in data && "role" in data && (!data.kind || data.kind === "opportunity")) {
    return {
      ...data,
      kind: "opportunity",
      dueDate: data.dueDate ?? data.published_deadline_date,
      dueAt: data.dueAt ?? data.published_deadline_at,
      personalTargetDate: data.personalTargetDate ?? data.personal_target_date,
      source: data.source ?? data.listing_url ?? data.listing_source,
      lastVerifiedAt: data.lastVerifiedAt ?? data.last_checked_at,
    };
  }
  if ("due_date" in data || "due_at" in data) {
    return {
      ...data,
      kind: "task",
      dueDate: data.due_date,
      dueAt: data.due_at,
      source: data.source_reference,
      lastVerifiedAt: data.last_verified_at,
    };
  }
  return data;
}

function decode(row) {
  return { ...JSON.parse(row.payload), version: row.version };
}

export async function listRecords(db, owner) {
  const { results } = await db
    .prepare("SELECT payload, version FROM records WHERE owner = ? ORDER BY updated_at DESC, id")
    .bind(owner)
    .all();
  return results.map(decode);
}

export async function importRecords(db, owner, values, now = new Date()) {
  if (!Array.isArray(values) || !values.length || values.length > 50) {
    throw new HttpError(400, "Import between 1 and 50 records at a time.");
  }
  const records = values.map((value) => normalizeRecord(fromTemplate(value), now));
  if (new Set(records.map((record) => record.id)).size !== records.length) {
    throw new HttpError(409, "The import contains duplicate IDs.");
  }
  try {
    await db.batch(
      records.map((record) =>
        db
          .prepare("INSERT INTO records (owner, id, kind, payload, updated_at) VALUES (?, ?, ?, ?, ?)")
          .bind(owner, record.id, record.kind, JSON.stringify(record), record.updatedAt),
      ),
    );
  } catch (error) {
    if (/UNIQUE constraint failed/i.test(String(error))) {
      throw new HttpError(409, "A record ID already exists. The import was rolled back.");
    }
    throw error;
  }
  return records.map((record) => ({ ...record, version: 1 }));
}

export async function updateRecord(db, owner, id, input, now = new Date()) {
  const { version, ...changes } = requireObject(input);
  if (!Number.isSafeInteger(version) || version < 1)
    throw new HttpError(400, "An existing version is required.");
  const existing = await db
    .prepare("SELECT payload, version FROM records WHERE owner = ? AND id = ?")
    .bind(owner, recordId(id))
    .first();
  if (!existing) throw new HttpError(404, "Record not found.");
  const previous = decode(existing);
  const record = normalizeRecord({ ...previous, ...changes, id, kind: previous.kind }, now);
  const result = await db
    .prepare(
      "UPDATE records SET payload = ?, updated_at = ?, version = version + 1 WHERE owner = ? AND id = ? AND version = ?",
    )
    .bind(JSON.stringify(record), record.updatedAt, owner, id, version)
    .run();
  if (!result.meta.changes) throw new HttpError(409, "This record changed. Refresh it before editing again.");
  return { ...record, version: version + 1 };
}

export async function removeRecord(db, owner, id, input) {
  const { version } = requireObject(input);
  if (!Number.isSafeInteger(version) || version < 1)
    throw new HttpError(400, "An existing version is required.");
  const result = await db
    .prepare("DELETE FROM records WHERE owner = ? AND id = ? AND version = ?")
    .bind(owner, recordId(id), version)
    .run();
  if (!result.meta.changes)
    throw new HttpError(409, "The record changed or is unavailable. Refresh the list.");
}
