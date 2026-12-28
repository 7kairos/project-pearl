import { importPKCS8, SignJWT } from "jose";
import { field, HttpError, requireObject } from "./http.js";
import { normalizeEvent } from "./calendar.js";
import { Temporal } from "@js-temporal/polyfill";
import { columnLetter, listingInput, trackerData } from "./tracker.js";

const tokenEndpoint = "https://oauth2.googleapis.com/token";
const calendarScope = "https://www.googleapis.com/auth/calendar.events.readonly";
const calendarWriteScope = "https://www.googleapis.com/auth/calendar.events";
const sheetsScope = "https://www.googleapis.com/auth/spreadsheets.readonly";
const sheetsWriteScope = "https://www.googleapis.com/auth/spreadsheets";
const tokens = new WeakMap();
const requestGoogle = (url, options) => fetch(url, options);

export function googleConnections(env) {
  return {
    calendar: Boolean(env.GOOGLE_SERVICE_ACCOUNT_JSON && env.GOOGLE_CALENDAR_ID),
    calendarWrite: Boolean(
      env.GOOGLE_SERVICE_ACCOUNT_JSON &&
      env.GOOGLE_CALENDAR_ID &&
      env.GOOGLE_CALENDAR_WRITE_ENABLED === "true",
    ),
    tracker: Boolean(env.GOOGLE_SERVICE_ACCOUNT_JSON && env.GOOGLE_TRACKER_ID),
  };
}

async function accessToken(env, scope, fetcher) {
  const cached = tokens.get(env)?.get(scope);
  if (cached && cached.expires > Date.now()) return cached.value;

  let assertion;
  try {
    const credentials = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON.trim());
    if (credentials.type !== "service_account" || !credentials.client_email || !credentials.private_key)
      throw new Error("Invalid Google credentials");
    const key = await importPKCS8(credentials.private_key, "RS256");
    assertion = await new SignJWT({ scope })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer(credentials.client_email)
      .setAudience(tokenEndpoint)
      .setIssuedAt()
      .setExpirationTime("50m")
      .sign(key);
  } catch {
    throw new HttpError(502, "pearl couldn’t read or sign with its google service account key.");
  }
  const response = await fetcher(tokenEndpoint, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (!response.ok) throw new HttpError(502, "google rejected pearl’s service account sign-in.");
  const result = await response.json();
  if (typeof result.access_token !== "string" || !result.access_token)
    throw new Error("Missing Google access token");
  if (!tokens.has(env)) tokens.set(env, new Map());
  tokens.get(env).set(scope, {
    value: result.access_token,
    expires: Date.now() + Math.max(0, Math.min(3600, Number(result.expires_in)) - 60) * 1000,
  });
  return result.access_token;
}

async function googleRequest(env, scope, url, fetcher, options = {}) {
  try {
    const token = await accessToken(env, scope, fetcher);
    const response = await fetcher(url, {
      ...options,
      headers: { ...options.headers, Authorization: `Bearer ${token}` },
      redirect: "manual",
      signal: AbortSignal.timeout(8000),
    });
    if (response.status === 409 || response.status === 412)
      throw new HttpError(response.status, "this google event changed. reopen it and try again.");
    if (response.status === 403 || response.status === 404) {
      throw new HttpError(
        502,
        "google couldn’t open this resource. check its id, api setup, and sharing permissions.",
      );
    }
    if (!response.ok) throw new Error("Google request failed");
    return response.status === 204 ? null : await response.json();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "google couldn’t connect. check pearl’s google setup or try again.");
  }
}

function eventSummary(item, source = "google") {
  const base = {
    id: `${source}-${item.id}`,
    source,
    title: item.summary?.slice(0, 160) || "busy",
  };
  if (item.start?.date && item.end?.date) {
    return { ...base, startDate: item.start.date, endDateExclusive: item.end.date };
  }
  const start = Date.parse(item.start?.dateTime);
  const end = Date.parse(item.end?.dateTime);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return null;
  return { ...base, startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString() };
}

function googleEventUrl(env, id) {
  if (!googleConnections(env).calendarWrite)
    throw new HttpError(503, "google calendar editing isn’t configured.");
  if (id !== undefined && !/^[\w-]{1,1024}$/.test(id)) throw new HttpError(400, "invalid google event id.");
  const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(env.GOOGLE_CALENDAR_ID)}/events`;
  return new URL(id === undefined ? base : `${base}/${encodeURIComponent(id)}`);
}

export async function googleEditableEvent(env, id, timezone, fetcher = requestGoogle) {
  const item = await googleRequest(env, calendarScope, googleEventUrl(env, id), fetcher);
  if (
    !item.summary ||
    item.locked ||
    (item.eventType && item.eventType !== "default") ||
    item.status === "cancelled"
  ) {
    throw new HttpError(403, "this event can only be opened in google calendar.");
  }
  const base = {
    ...eventSummary(item),
    id,
    etag: item.etag,
    notes: item.description?.slice(0, 2000) ?? "",
    timezone,
  };
  if (item.start?.date)
    return { ...base, allDay: true, startLocal: item.start.date, endLocal: item.end.date };
  const local = (time) =>
    Temporal.Instant.from(time)
      .toZonedDateTimeISO(timezone)
      .toPlainDateTime()
      .toString({ smallestUnit: "minute" });
  return { ...base, startLocal: local(item.start.dateTime), endLocal: local(item.end.dateTime) };
}

export async function saveGoogleEvent(env, id, input, fetcher = requestGoogle) {
  const url = googleEventUrl(env, id);
  url.searchParams.set("sendUpdates", "none");
  const fields = id !== undefined && Array.isArray(input.fields) ? new Set(input.fields) : null;
  const allDay = input.allDay === true;
  if (allDay) {
    try {
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(input.startLocal) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(input.endLocal) ||
        Temporal.PlainDate.compare(input.startLocal, input.endLocal) >= 0
      )
        throw new Error();
    } catch {
      throw new HttpError(400, "choose a valid date after the start for the all-day event end.");
    }
  }
  const normalized = normalizeEvent(
    {
      ...input,
      notes: fields && !fields.has("notes") ? "" : input.notes,
      email: false,
      remindMinutes: null,
      ...(allDay ? { startLocal: `${input.startLocal}T12:00`, endLocal: "" } : {}),
    },
    false,
  );
  const body = {
    summary: normalized.title,
    description: normalized.notes,
    start: allDay
      ? { date: input.startLocal }
      : { dateTime: normalized.startAt, timeZone: normalized.timezone },
    end: allDay
      ? { date: input.endLocal }
      : {
          dateTime: normalized.endLocal
            ? normalized.endAt
            : new Date(Date.parse(normalized.startAt) + 3600000).toISOString(),
          timeZone: normalized.timezone,
        },
  };
  const headers = { "Content-Type": "application/json" };
  if (id !== undefined) {
    headers["If-Match"] = googleEventVersion(input.etag);
    if (fields) {
      if (!fields.has("title")) delete body.summary;
      if (!fields.has("notes")) delete body.description;
      if (!fields.has("time")) {
        delete body.start;
        delete body.end;
      }
      if (!Object.keys(body).length)
        return eventSummary(await googleRequest(env, calendarScope, googleEventUrl(env, id), fetcher));
    }
  } else {
    if (typeof input.requestId !== "string" || !/^[a-f0-9]{32}$/.test(input.requestId))
      throw new HttpError(400, "missing google event request id.");
    body.id = `pearl${input.requestId}`;
  }
  let saved;
  try {
    saved = await googleRequest(env, calendarWriteScope, url, fetcher, {
      method: id === undefined ? "POST" : "PATCH",
      headers,
      body: JSON.stringify(body),
    });
  } catch (error) {
    if (id !== undefined || error.status !== 409) throw error;
    saved = await googleRequest(env, calendarScope, googleEventUrl(env, body.id), fetcher);
    const sameTime = (a, b) =>
      a.date ? a.date === b.date : Date.parse(a.dateTime) === Date.parse(b.dateTime);
    if (
      saved.summary !== body.summary ||
      (saved.description ?? "") !== body.description ||
      !sameTime(body.start, saved.start) ||
      !sameTime(body.end, saved.end)
    )
      throw error;
  }
  return eventSummary(saved);
}

function googleEventVersion(etag) {
  if (typeof etag !== "string" || !/^"[^"\r\n]{1,200}"$/.test(etag))
    throw new HttpError(409, "reopen the google event and try again.");
  return etag;
}

export async function deleteGoogleEvent(env, id, etag, fetcher = requestGoogle) {
  const url = googleEventUrl(env, id);
  url.searchParams.set("sendUpdates", "none");
  await googleRequest(env, calendarWriteScope, url, fetcher, {
    method: "DELETE",
    headers: { "If-Match": googleEventVersion(etag) },
  });
}

async function readCalendar(env, calendarId, source, lower, upper, fetcher) {
  const url = new URL(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
  );
  url.search = new URLSearchParams({
    timeMin: lower,
    timeMax: upper,
    singleEvents: "true",
    orderBy: "startTime",
    showDeleted: "false",
    maxResults: "2500",
    fields: "nextPageToken,summary,items(id,summary,start,end,status)",
  });
  const data = await googleRequest(env, calendarScope, url, fetcher);
  const events = (data.items ?? [])
    .filter((item) => item.status !== "cancelled")
    .map((item) => eventSummary(item, source))
    .filter(Boolean);
  return { events, name: data.summary?.slice(0, 120), truncated: Boolean(data.nextPageToken) };
}

export function googleCalendarEvents(env, lower, upper, fetcher = requestGoogle) {
  return readCalendar(env, env.GOOGLE_CALENDAR_ID, "google", lower, upper, fetcher);
}

export function googleCalendarOverlay(env, lower, upper, fetcher = requestGoogle) {
  return readCalendar(env, env.GOOGLE_OVERLAY_CALENDAR_ID, "overlay", lower, upper, fetcher);
}

async function loadGoogleTracker(env, fetcher) {
  if (!googleConnections(env).tracker) throw new HttpError(503, "the google tracker hasn’t been configured.");
  const id = env.GOOGLE_TRACKER_ID.trim();
  if (!/^[\w-]{10,150}$/.test(id)) throw new HttpError(503, "check pearl’s google tracker id.");
  const tab = env.GOOGLE_TRACKER_TAB?.trim();
  const configuredTab = tab ? `'${tab.replaceAll("'", "''")}'!` : "";
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${id}/values/`;
  const url = new URL(base + encodeURIComponent(`${configuredTab}A1:Z2001`));
  url.searchParams.set("valueRenderOption", "FORMATTED_VALUE");
  const data = await googleRequest(env, sheetsScope, url, fetcher);
  const values = (data.values ?? [])
    .slice(0, 2001)
    .map((row) => row.slice(0, 26).map((cell) => String(cell).slice(0, 1000)));
  const tabRange = data.range?.slice(0, data.range.lastIndexOf("!") + 1) || configuredTab;
  return {
    ...trackerData(values),
    base,
    tabRange,
    source: `https://docs.google.com/spreadsheets/d/${id}/edit`,
  };
}

export async function googleTracker(env, fetcher = requestGoogle) {
  const { values, listings, statuses, metrics, source } = await loadGoogleTracker(env, fetcher);
  return { values, listings, statuses, metrics, source };
}

export async function writeGoogleTracker(env, raw, method, fetcher = requestGoogle) {
  const input = requireObject(raw);
  const tracker = await loadGoogleTracker(env, fetcher);
  const { columns, base, tabRange, headerIndex, listings, statuses } = tracker;
  if (!tabRange) throw new HttpError(409, "pearl couldn’t verify the tracker tab. reopen it before saving.");
  let url;
  let values;
  if (method === "POST") {
    const entry = listingInput(input, statuses);
    const duplicate = listings.find(
      (row) =>
        entry.company.toLowerCase() === row.company.toLowerCase() &&
        entry.role.toLowerCase() === row.role.toLowerCase() &&
        (entry.link ? entry.link === row.link : entry.location === row.location),
    );
    if (duplicate) throw new HttpError(409, "this listing is already on the tracker.");
    if (listings.at(-1)?.row >= 2001)
      throw new HttpError(409, "the tracker has reached pearl’s 2,001-row limit.");
    const first = Math.min(...Object.values(columns).filter((index) => index >= 0));
    const last = Math.max(...Object.values(columns));
    const row = Array(last - first + 1).fill(null);
    for (const [name, value] of Object.entries(entry)) {
      if (columns[name] >= 0 && value) row[columns[name] - first] = value;
    }
    // Anchor table detection to one populated column. The tracker has blank optional columns and side tables.
    const anchor = columnLetter(first);
    url = new URL(`${base}${encodeURIComponent(`${tabRange}${anchor}${headerIndex + 1}:${anchor}`)}:append`);
    url.searchParams.set("insertDataOption", "INSERT_ROWS");
    values = [row];
  } else {
    const status = field(input.status, "status", 100, true);
    if (!statuses.includes(status)) throw new HttpError(400, "choose a status from your tracker.");
    const matches = listings.filter((row) => row.identity === input.identity);
    if (matches.length !== 1 || matches[0].status !== input.previousStatus) {
      throw new HttpError(
        409,
        "the listing changed or appears more than once. refresh the tracker and try again.",
      );
    }
    url = new URL(base + encodeURIComponent(`${tabRange}${columnLetter(columns.status)}${matches[0].row}`));
    values = [[status]];
  }
  url.searchParams.set("valueInputOption", "RAW");
  const result = await googleRequest(env, sheetsWriteScope, url, fetcher, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ values }),
  });
  return { saved: true, range: result.updates?.updatedRange ?? result.updatedRange };
}
