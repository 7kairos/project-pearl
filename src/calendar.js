import { Temporal } from "@js-temporal/polyfill";
import { field, HttpError, requireObject } from "./http.js";
import { recordId } from "./records.js";
import { forecastFor } from "./weather.js";

const localTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const localDate = /^\d{4}-\d{2}-\d{2}$/;

export function zonedStart(value, timezone) {
  if (
    typeof value !== "string" ||
    !localTime.test(value) ||
    !/^(?:UTC|[A-Za-z][\w+-]*(?:\/[\w+-]+)+)$/.test(timezone)
  ) {
    throw new HttpError(400, "enter a date, time, and iana timezone.");
  }
  try {
    return Temporal.PlainDateTime.from(value)
      .toZonedDateTime(timezone, { disambiguation: "reject" })
      .toInstant()
      .toString({ smallestUnit: "millisecond" });
  } catch {
    throw new HttpError(400, "that local time or timezone is invalid or ambiguous. choose another time.");
  }
}

export function normalizeEvent(input, emailAvailable) {
  const data = requireObject(input);
  const title = field(data.title, "event title", 160, true);
  const timezone = field(data.timezone, "timezone", 80, true);
  const startAt = zonedStart(data.startLocal, timezone);
  const endAt = data.endLocal ? zonedStart(data.endLocal, timezone) : startAt;
  if (endAt < startAt) throw new HttpError(400, "the end must be at or after the start.");
  let remindMinutes = data.remindMinutes ?? null;
  if (
    remindMinutes !== null &&
    (!Number.isInteger(remindMinutes) || remindMinutes < 0 || remindMinutes > 10080)
  ) {
    throw new HttpError(400, "choose a reminder between 0 and 10,080 minutes before the event.");
  }
  if (data.email === true && (!emailAvailable || remindMinutes === null)) {
    throw new HttpError(409, "email reminders require a configured sender and a reminder time.");
  }
  const remindAt =
    remindMinutes === null ? null : new Date(Date.parse(startAt) - remindMinutes * 60_000).toISOString();
  return {
    title,
    timezone,
    startAt,
    endAt,
    startLocal: data.startLocal,
    endLocal: data.endLocal || "",
    notes: field(data.notes, "notes", 2000),
    weatherCity: field(data.weatherCity, "city", 100),
    remindMinutes,
    remindAt,
    email: data.email === true,
  };
}

function decode(row) {
  return { ...JSON.parse(row.payload), id: row.id, version: row.version, emailState: row.email_state };
}

export function emailAvailable(env) {
  return Boolean(
    env.REMINDER_EMAIL_ENABLED === "true" && env.EMAIL?.send && env.EMAIL_FROM && env.ACCESS_OWNER_EMAIL,
  );
}

export function calendarBounds(begin, end, timezone) {
  if (!localDate.test(begin ?? "") || !localDate.test(end ?? ""))
    throw new HttpError(400, "choose a calendar date range.");
  let lower;
  let upper;
  try {
    lower = Temporal.PlainDate.from(begin)
      .toZonedDateTime(timezone)
      .toInstant()
      .toString({ smallestUnit: "millisecond" });
    upper = Temporal.PlainDate.from(end)
      .add({ days: 1 })
      .toZonedDateTime(timezone)
      .toInstant()
      .toString({ smallestUnit: "millisecond" });
  } catch {
    throw new HttpError(400, "choose valid calendar dates and a timezone.");
  }
  if (upper <= lower || Date.parse(upper) - Date.parse(lower) > 100 * 86400000)
    throw new HttpError(400, "choose a shorter calendar range.");
  return { lower, upper };
}

export async function eventsFor(db, owner, begin, end, timezone) {
  const { lower, upper } = calendarBounds(begin, end, timezone);
  const { results } = await db
    .prepare(
      `SELECT id, version, email_state, payload FROM calendar_events
    WHERE owner = ? AND start_at < ? AND end_at >= ? ORDER BY start_at LIMIT 1000`,
    )
    .bind(owner, upper, lower)
    .all();
  return results.map(decode);
}

export async function calendarHints(db, owner, now = new Date()) {
  const { results } = await db
    .prepare(
      `SELECT id, version, email_state, payload FROM calendar_events
    WHERE owner = ? AND end_at >= ? ORDER BY start_at LIMIT 25`,
    )
    .bind(owner, now.toISOString())
    .all();
  return results.map(decode);
}

export async function addEvent(env, owner, input) {
  const value = normalizeEvent(input, emailAvailable(env));
  const id = crypto.randomUUID();
  await env.DB.prepare(
    `INSERT INTO calendar_events (owner, id, start_at, end_at, remind_at, email_state, email_destination, payload)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      owner,
      id,
      value.startAt,
      value.endAt,
      value.remindAt,
      value.email ? "pending" : null,
      value.email ? env.ACCESS_OWNER_EMAIL.trim().toLowerCase() : null,
      JSON.stringify(value),
    )
    .run();
  return { ...value, id, version: 1, emailState: value.email ? "pending" : null };
}

export async function getEvent(db, owner, id) {
  const row = await db
    .prepare("SELECT id, version, email_state, payload FROM calendar_events WHERE owner = ? AND id = ?")
    .bind(owner, recordId(id))
    .first();
  if (!row) throw new HttpError(404, "event not found.");
  return decode(row);
}

export async function updateEvent(env, owner, id, input) {
  const previous = await getEvent(env.DB, owner, id);
  const value = normalizeEvent(input, emailAvailable(env));
  const emailState = value.email
    ? previous.remindAt === value.remindAt && previous.email
      ? previous.emailState
      : "pending"
    : null;
  const result = await env.DB.prepare(
    `UPDATE calendar_events SET start_at = ?, end_at = ?, remind_at = ?,
      payload = ?, version = version + 1, email_destination = ?, email_state = CASE WHEN ? THEN email_state ELSE ? END
      WHERE owner = ? AND id = ? AND version = ?`,
  )
    .bind(
      value.startAt,
      value.endAt,
      value.remindAt,
      JSON.stringify(value),
      value.email ? env.ACCESS_OWNER_EMAIL.trim().toLowerCase() : null,
      Number(value.email && previous.email && previous.remindAt === value.remindAt),
      emailState,
      owner,
      id,
      input.version ?? 0,
    )
    .run();
  if (!result.meta.changes) throw new HttpError(409, "this event changed. reopen it and try again.");
  return getEvent(env.DB, owner, id);
}

export async function deleteEvent(db, owner, id, input) {
  const result = await db
    .prepare("DELETE FROM calendar_events WHERE owner = ? AND id = ? AND version = ?")
    .bind(owner, recordId(id), requireObject(input).version ?? 0)
    .run();
  if (!result.meta.changes) throw new HttpError(409, "this event changed or is unavailable.");
}

export async function recentReminders(db, owner, now = new Date()) {
  const since = new Date(now.getTime() - 24 * 3600000).toISOString();
  const { results } = await db
    .prepare(
      `SELECT id, version, email_state, payload FROM calendar_events
    WHERE owner = ? AND remind_at BETWEEN ? AND ? ORDER BY remind_at DESC LIMIT 30`,
    )
    .bind(owner, since, now.toISOString())
    .all();
  return results.map(decode);
}

export async function sendDueReminders(env, now = new Date()) {
  if (!emailAvailable(env)) return;
  const destination = env.ACCESS_OWNER_EMAIL.trim().toLowerCase();
  const earliest = new Date(now.getTime() - 15 * 60_000).toISOString();
  const { results } = await env.DB.prepare(
    `SELECT owner, id, version, email_state, payload FROM calendar_events
    WHERE email_state = 'pending' AND email_destination = ? AND remind_at BETWEEN ? AND ?
      AND end_at >= ? ORDER BY remind_at LIMIT 30`,
  )
    .bind(destination, earliest, now.toISOString(), earliest)
    .all();
  for (const row of results) {
    const event = decode(row);
    const claim = await env.DB.prepare(
      `UPDATE calendar_events SET email_state = 'sending'
      WHERE owner = ? AND id = ? AND version = ? AND email_state = 'pending'`,
    )
      .bind(row.owner, row.id, event.version)
      .run();
    if (!claim.meta.changes) continue;
    let state = "sent";
    try {
      const time = new Intl.DateTimeFormat("en-US", {
        timeZone: event.timezone,
        dateStyle: "medium",
        timeStyle: "short",
      })
        .format(new Date(event.startAt))
        .toLowerCase();
      const forecast = await forecastFor(event, now);
      const weather = forecast
        ? `\nforecast: ${forecast.condition}, ${forecast.temp} °c. ${forecast.advice}\n${forecast.source}`
        : "";
      const delivery = await env.EMAIL.send({
        from: env.EMAIL_FROM,
        to: destination,
        subject: "pearl calendar reminder",
        text: `${event.title}\n${time} (${event.timezone})${weather}`,
      });
      if (!delivery?.messageId) state = "failed";
    } catch {
      state = "failed";
    }
    await env.DB.prepare(
      `UPDATE calendar_events SET email_state = ?
      WHERE owner = ? AND id = ? AND email_state = 'sending' AND remind_at = ?`,
    )
      .bind(state, row.owner, row.id, event.remindAt)
      .run();
  }
}
