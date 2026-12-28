import { HttpError, requireObject } from "./http.js";
import { listRecords } from "./records.js";

const finished = new Set([
  "completed",
  "canceled",
  "applied",
  "interviewing",
  "offered",
  "rejected",
  "withdrawn",
  "closed",
]);

function localClock(date, timezone) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

export function validateBriefingSettings(input) {
  const { enabled, timezone, deliveryHour } = requireObject(input);
  if (
    typeof enabled !== "boolean" ||
    typeof timezone !== "string" ||
    timezone.length > 64 ||
    !Number.isInteger(deliveryHour) ||
    deliveryHour < 0 ||
    deliveryHour > 23
  ) {
    throw new HttpError(400, "Choose a time zone, a delivery hour and a briefing status.");
  }
  if (timezone !== "UTC" && !/^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)+$/.test(timezone)) {
    throw new HttpError(400, "Use an IANA time zone such as America/Los_Angeles.");
  }
  try {
    localClock(new Date(), timezone);
  } catch {
    throw new HttpError(400, "Use an IANA time zone such as America/Los_Angeles.");
  }
  return { enabled, timezone, deliveryHour };
}

export async function getBriefingSettings(db, owner, timezone = "America/Los_Angeles") {
  const row = await db
    .prepare("SELECT enabled, timezone, delivery_hour FROM briefing_settings WHERE owner = ?")
    .bind(owner)
    .first();
  return row
    ? { enabled: Boolean(row.enabled), timezone: row.timezone, deliveryHour: row.delivery_hour }
    : { enabled: false, timezone, deliveryHour: 8 };
}

export async function saveBriefingSettings(db, owner, input, cronEnabled) {
  const settings = validateBriefingSettings(input);
  if (settings.enabled && !cronEnabled)
    throw new HttpError(409, "Daily delivery is unavailable. You can preview a briefing.");
  await db
    .prepare(
      `INSERT INTO briefing_settings (owner, enabled, timezone, delivery_hour) VALUES (?, ?, ?, ?)
     ON CONFLICT(owner) DO UPDATE SET enabled = excluded.enabled, timezone = excluded.timezone,
       delivery_hour = excluded.delivery_hour, version = version + 1`,
    )
    .bind(owner, Number(settings.enabled), settings.timezone, settings.deliveryHour)
    .run();
  return settings;
}

export function buildBriefing(records, timezone, now = new Date()) {
  const start = localClock(now, timezone).date;
  const endDate = new Date(`${start}T00:00:00Z`);
  endDate.setUTCDate(endDate.getUTCDate() + 7);
  const end = endDate.toISOString().slice(0, 10);
  const items = [];
  let unknownDeadlines = 0;
  for (const record of records) {
    if (!["task", "opportunity"].includes(record.kind) || finished.has(record.status)) continue;
    const date = record.dueAt ? localClock(new Date(record.dueAt), timezone).date : record.dueDate;
    if (!date) {
      unknownDeadlines++;
      continue;
    }
    if (date > end) continue;
    const overdue = record.dueAt ? Date.parse(record.dueAt) < now.getTime() : date < start;
    items.push({
      id: record.id,
      title: record.title,
      kind: record.kind,
      status: record.status,
      source: record.source,
      date,
      dueAt: record.dueAt,
      lastVerifiedAt: record.lastVerifiedAt,
      overdue,
    });
  }
  items.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.dueAt && b.dueAt
        ? Date.parse(a.dueAt) - Date.parse(b.dueAt)
        : Number(Boolean(b.dueAt)) - Number(Boolean(a.dueAt))) ||
      a.title.localeCompare(b.title),
  );
  return {
    date: start,
    timezone,
    generatedAt: now.toISOString(),
    items,
    unknownDeadlines,
    checkedThrough: end,
    coverage: "Saved Pearl tasks and opportunities. Verify deadlines against the original sources.",
  };
}

export async function getBriefingInbox(db, owner) {
  const { results } = await db
    .prepare("SELECT payload FROM briefings WHERE owner = ? ORDER BY local_date DESC LIMIT 14")
    .bind(owner)
    .all();
  return results.map((row) => JSON.parse(row.payload));
}

export async function deliverBriefings(db, cronEnabled, time = new Date()) {
  if (!cronEnabled) return;
  const { results } = await db
    .prepare("SELECT owner, timezone, delivery_hour, version FROM briefing_settings WHERE enabled = 1")
    .bind()
    .all();
  for (const settings of results) {
    const { date, hour } = localClock(time, settings.timezone);
    if (hour < settings.delivery_hour) continue;
    const existing = await db
      .prepare("SELECT 1 FROM briefings WHERE owner = ? AND local_date = ?")
      .bind(settings.owner, date)
      .first();
    if (existing) continue;
    const briefing = buildBriefing(await listRecords(db, settings.owner), settings.timezone, time);
    await db
      .prepare(
        `INSERT OR IGNORE INTO briefings (owner, local_date, generated_at, payload)
       SELECT owner, ?, ?, ? FROM briefing_settings WHERE owner = ? AND enabled = 1 AND version = ?`,
      )
      .bind(date, briefing.generatedAt, JSON.stringify(briefing), settings.owner, settings.version)
      .run();
  }
}
