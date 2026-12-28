import { useEffect, useMemo, useState } from "react";
import { api } from "./api.js";
import { Dialog, ErrorMessage, ExternalLink } from "./shared.jsx";

const DAY = 86400000;
const week = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const dateName = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", dateStyle: "full" });
const monthName = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
const calendarZones = [
  ["America/Los_Angeles", "pst"],
  ["America/Chicago", "cst"],
  ["America/New_York", "est"],
];

function calendarKey(formatter, date = new Date()) {
  const parts = Object.fromEntries(formatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function dateFormatter(zone) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

function monthDates(month) {
  const first = new Date(`${month}-01T00:00:00Z`);
  const gridStart = first.getTime() - first.getUTCDay() * DAY;
  return Array.from({ length: 42 }, (_, index) =>
    new Date(gridStart + index * DAY).toISOString().slice(0, 10),
  );
}

function Weather({ id, version }) {
  const [data, setData] = useState();
  useEffect(() => {
    const abort = new AbortController();
    api(`calendar/${id}/weather`, "GET", undefined, abort.signal)
      .then(setData)
      .catch(() => {
        if (!abort.signal.aborted) setData(null);
      });
    return () => abort.abort();
  }, [id, version]);
  if (data === undefined) return <p className="muted">checking weather…</p>;
  if (!data) return <p className="muted">weather unavailable for this city or date.</p>;
  return (
    <p className="muted">
      {data.city.toLowerCase()} · {data.condition}, {data.temp} °c
      {data.precipitation === null ? "" : ` · ${data.precipitation}% precipitation`}. {data.advice}{" "}
      <ExternalLink href={data.source}>open-meteo</ExternalLink>
    </p>
  );
}

function EventDialog({ event, mode, date, timezone, email, googleWritable, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const original = mode === "edit" || event?.id ? event : null;
  const [destination, setDestination] = useState(
    original ? (original.source === "google" ? "google" : "pearl") : googleWritable ? "google" : "pearl",
  );
  const [allDay, setAllDay] = useState(Boolean(original?.allDay));
  const [requestId] = useState(() => event?.requestId ?? crypto.randomUUID().replaceAll("-", ""));
  const isGoogle = destination === "google";
  const dateOnly = isGoogle && allDay;
  const title = original ? "edit event" : mode === "draft" ? "review event draft" : "add event";
  async function save(submission) {
    submission.preventDefault();
    if (busy || confirmDelete) return;
    const values = Object.fromEntries(new FormData(submission.currentTarget));
    const input = {
      ...values,
      remindMinutes: values.remindMinutes ? Number(values.remindMinutes) : null,
      email: email && values.email === "on",
    };
    setBusy(true);
    setError("");
    try {
      const path = isGoogle ? "google/events" : "calendar";
      const fields =
        isGoogle && original
          ? [
              ...(input.title !== original.title ? ["title"] : []),
              ...(input.notes !== original.notes ? ["notes"] : []),
              ...(dateOnly !== Boolean(original.allDay) ||
              input.timezone !== original.timezone ||
              input.startLocal !== original.startLocal ||
              input.endLocal !== original.endLocal
                ? ["time"]
                : []),
            ]
          : undefined;
      const saved = original
        ? await api(`${path}/${encodeURIComponent(original.id)}`, "PUT", {
            ...input,
            version: original.version,
            etag: original.etag,
            allDay: dateOnly,
            fields,
          })
        : await api(path, "POST", { ...input, requestId, allDay: dateOnly });
      onSaved(saved, isGoogle ? "saved to google calendar." : "event saved.");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const path = isGoogle ? "google/events" : "calendar";
      await api(`${path}/${encodeURIComponent(original.id)}`, "DELETE", {
        version: original.version,
        etag: original.etag,
      });
      onSaved(null, isGoogle ? "event deleted from google calendar." : "event deleted.");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={save}>
        <label>
          event title
          <input name="title" maxLength={160} defaultValue={event?.title} required />
        </label>
        {!original && googleWritable && (
          <label>
            calendar
            <select value={destination} onChange={(change) => setDestination(change.target.value)}>
              <option value="google">google calendar</option>
              <option value="pearl">pearl calendar</option>
            </select>
          </label>
        )}
        {isGoogle && (
          <label className="checkbox-label">
            <input type="checkbox" checked={allDay} onChange={(change) => setAllDay(change.target.checked)} />
            all-day event
          </label>
        )}
        <div className="field-grid">
          <label>
            starts
            <input
              key={`start-${dateOnly}`}
              name="startLocal"
              type={dateOnly ? "date" : "datetime-local"}
              defaultValue={
                dateOnly
                  ? (event?.startLocal?.slice(0, 10) ?? date)
                  : event?.allDay
                    ? `${event.startLocal}T09:00`
                    : (event?.startLocal ?? `${date}T09:00`)
              }
              required
            />
          </label>
          <label>
            {dateOnly ? "ends before" : "ends (optional)"}
            <input
              key={`end-${dateOnly}`}
              name="endLocal"
              type={dateOnly ? "date" : "datetime-local"}
              defaultValue={
                dateOnly
                  ? event?.endLocal?.slice(0, 10) ||
                    new Date(Date.parse(date) + DAY).toISOString().slice(0, 10)
                  : event?.allDay
                    ? ""
                    : event?.endLocal
              }
              required={dateOnly}
            />
          </label>
          <label>
            timezone
            <input name="timezone" defaultValue={event?.timezone ?? timezone} maxLength={80} required />
          </label>
          {!isGoogle && (
            <label>
              reminder
              <select name="remindMinutes" defaultValue={event ? (event.remindMinutes ?? "") : 30}>
                <option value="">none</option>
                <option value={0}>at start time</option>
                <option value={5}>5 minutes before</option>
                <option value={15}>15 minutes before</option>
                <option value={30}>30 minutes before</option>
                <option value={60}>1 hour before</option>
                <option value={1440}>1 day before</option>
              </select>
            </label>
          )}
        </div>
        {!isGoogle && (
          <>
            <label>
              city for weather (optional)
              <input
                name="weatherCity"
                placeholder="city, state or country"
                maxLength={100}
                defaultValue={event?.weatherCity}
              />
            </label>
            <p className="muted">if entered, the city and event time are used to check open-meteo.</p>
          </>
        )}
        <label>
          notes
          <textarea name="notes" rows={2} maxLength={2000} defaultValue={event?.notes} />
        </label>
        {!isGoogle && (
          <>
            <label className="checkbox-label">
              <input name="email" type="checkbox" defaultChecked={email && event?.email} disabled={!email} />
              email my reminder to the site owner's address
            </label>
            <p className="muted">
              {email
                ? "email includes the event title, start time, and available weather."
                : "in-app reminders are available. email delivery needs cloudflare setup."}
            </p>
          </>
        )}
        <ErrorMessage message={error} />
        {confirmDelete ? (
          <>
            <p className="status" role="status">
              delete “{original.title}” {isGoogle ? "from google calendar?" : "and its reminder?"}
            </p>
            <div className="button-row">
              <button type="button" className="plain" disabled={busy} onClick={() => setConfirmDelete(false)}>
                keep event
              </button>
              <button type="button" className="outline danger" disabled={busy} onClick={remove}>
                confirm delete event
              </button>
            </div>
          </>
        ) : (
          <div className="button-row">
            {original && (
              <button
                type="button"
                className="outline danger"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                delete event
              </button>
            )}
            <button className="primary" disabled={busy}>
              {busy ? "saving…" : isGoogle ? "save to google calendar" : "save event"}
            </button>
          </div>
        )}
      </form>
    </Dialog>
  );
}

function GoogleEventDialog({ item, timezone, ...props }) {
  const [event, setEvent] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    const id = encodeURIComponent(item.id.slice("google-".length));
    api(`google/events/${id}?timezone=${encodeURIComponent(timezone)}`, "GET", undefined, abort.signal)
      .then(setEvent)
      .catch((problem) => {
        if (!abort.signal.aborted) setError(problem.message);
      });
    return () => abort.abort();
  }, [item.id, timezone]);
  if (event) return <EventDialog event={event} mode="edit" timezone={timezone} {...props} />;
  return (
    <Dialog title="google calendar event" onClose={props.onClose}>
      {error ? (
        <ErrorMessage message={error} />
      ) : (
        <p className="muted" role="status">
          loading event…
        </p>
      )}
    </Dialog>
  );
}

export default function Calendar({ info }) {
  const [timezone, setZone] = useState(() => {
    const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return calendarZones.find(([zone]) => zone === localZone)?.[0] ?? calendarZones[0][0];
  });
  const [date, setDate] = useState(() => calendarKey(dateFormatter(timezone)));
  const [month, setMonth] = useState(date.slice(0, 7));
  const [data, setData] = useState({ events: [], reminders: [], email: false });
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState(null);
  const [revision, setRevision] = useState(0);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [dialog, setDialog] = useState(null);
  const googleWritable = Boolean(info.google?.calendarWrite);
  const formatter = useMemo(() => dateFormatter(timezone), [timezone]);
  const time = useMemo(
    () => new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "numeric", minute: "2-digit" }),
    [timezone],
  );
  const dates = useMemo(() => monthDates(month), [month]);
  const today = calendarKey(formatter);
  const entries = useMemo(() => {
    const rows = new Map(dates.map((day) => [day, []]));
    for (const event of data.events) {
      const start = event.startDate ?? calendarKey(formatter, new Date(event.startAt));
      const lastMoment =
        event.source && !event.startDate && event.endAt > event.startAt
          ? new Date(Date.parse(event.endAt) - 1)
          : new Date(event.endAt);
      const end = event.endDateExclusive ?? calendarKey(formatter, lastMoment);
      for (const [day, events] of rows)
        if (start <= day && (event.endDateExclusive ? day < end : day <= end)) events.push(event);
    }
    for (const events of rows.values())
      events.sort((a, b) => (a.startAt ?? "").localeCompare(b.startAt ?? ""));
    return rows;
  }, [data.events, dates, formatter]);
  useEffect(() => {
    const abort = new AbortController();
    const params = new URLSearchParams({ begin: dates[0], end: dates.at(-1), timezone });
    function load() {
      api(`calendar?${params}`, "GET", undefined, abort.signal)
        .then(setData)
        .catch((problem) => {
          if (!abort.signal.aborted) setError(problem.message);
        });
    }
    load();
    const timer = setInterval(load, 60_000);
    window.addEventListener("focus", load);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", load);
      abort.abort();
    };
  }, [dates, timezone, revision]);

  function changeMonth(direction) {
    const next = new Date(`${month}-01T12:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + direction);
    const key = next.toISOString().slice(0, 10);
    setMonth(key.slice(0, 7));
    setDate(key);
  }
  async function plan(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const text = new FormData(form).get("request");
    setBusy(true);
    setError("");
    setStatus("");
    setDraft(null);
    try {
      const plan = await api("calendar/draft", "POST", { text, timezone });
      if (!googleWritable || !plan.autoCreate) {
        setDraft(plan);
        return;
      }
      const requests = plan.events.map((item) => ({
        ...item,
        requestId: crypto.randomUUID().replaceAll("-", ""),
      }));
      const outcomes = await Promise.allSettled(requests.map((item) => api("google/events", "POST", item)));
      const saved = outcomes.filter((result) => result.status === "fulfilled").map((result) => result.value);
      const failed = requests.flatMap((item, index) => (outcomes[index].status === "rejected" ? [item] : []));
      if (saved.length) {
        onSaved(
          saved[0],
          saved.length === 1
            ? "added 1 event to google calendar."
            : `added ${saved.length} events to google calendar.`,
        );
      }
      if (failed.length) {
        setDraft({ events: failed, reply: "some events couldn’t be saved. open them below to retry." });
      } else if (form.elements.request.value === text) form.reset();
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  function onSaved(event, notice) {
    if (event) {
      const key = event.startDate ?? calendarKey(formatter, new Date(event.startAt));
      setDate(key);
      setMonth(key.slice(0, 7));
    }
    setDialog(null);
    setStatus(notice);
    setRevision((value) => value + 1);
  }
  const selected = entries.get(date) ?? [];
  return (
    <section className="page schedule" aria-labelledby="calendar-title">
      <div className="page-title">
        <h1 id="calendar-title">scheduling</h1>
        <button className="primary" type="button" onClick={() => setDialog({ mode: "add" })}>
          add event
        </button>
      </div>
      <div className="schedule-tools">
        <form className="panel glass" onSubmit={plan}>
          <label>
            tell pearl what to plan
            <textarea
              name="request"
              rows={2}
              maxLength={4000}
              placeholder="i have a test tomorrow at 8 am..."
              required
            />
          </label>
          <div className="button-row">
            <button className="primary" disabled={busy}>
              {busy ? "planning…" : googleWritable ? "add to calendar" : "draft schedule"}
            </button>
          </div>
        </form>
        <div className="schedule-options">
          <label className="calendar-zone">
            calendar timezone
            <select value={timezone} onChange={(event) => setZone(event.currentTarget.value)}>
              {calendarZones.map(([zone, name]) => (
                <option key={zone} value={zone}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <div className="utility-links">
            <a href="#records">saved records</a>
            <a href="#briefings">briefings</a>
          </div>
        </div>
      </div>
      {status && (
        <p className="status" role="status">
          {status}
        </p>
      )}
      <ErrorMessage message={error} />
      {data.googleError && (
        <p className="status" role="status">
          google calendar · {data.googleError}
        </p>
      )}
      {data.overlayError && (
        <p className="status" role="status">
          linked calendar · {data.overlayError}
        </p>
      )}
      {draft && (
        <div className="panel glass calendar-drafts" aria-live="polite">
          <p>{draft.reply}</p>
          {draft.events.map((item, index) => (
            <div className="draft-row" key={index}>
              <span>
                {item.title} · {item.startLocal.replace("T", " ")}
              </span>
              <button type="button" className="outline" onClick={() => setDialog({ mode: "draft", item })}>
                review
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="calendar-layout">
        <div className="calendar panel glass">
          <div className="section-title">
            <h2>{monthName.format(new Date(`${month}-01T00:00:00Z`))}</h2>
            <div className="month-buttons">
              <button type="button" aria-label="previous month" onClick={() => changeMonth(-1)}>
                prev
              </button>
              <button
                type="button"
                onClick={() => {
                  setDate(today);
                  setMonth(today.slice(0, 7));
                }}
              >
                today
              </button>
              <button type="button" aria-label="next month" onClick={() => changeMonth(1)}>
                next
              </button>
            </div>
          </div>
          <div className="calendar-grid" aria-label="calendar days">
            {week.map((day) => (
              <span className="weekday" key={day}>
                {day}
              </span>
            ))}
            {dates.map((day) => {
              const length = entries.get(day)?.length ?? 0;
              return (
                <button
                  className={`day ${day.startsWith(month) ? "" : "outside"} ${today === day ? "today" : ""}`}
                  key={day}
                  type="button"
                  aria-pressed={date === day}
                  aria-label={`${dateName.format(new Date(day)).toLowerCase()}${length ? `, ${length} event${length === 1 ? "" : "s"}` : ""}`}
                  onClick={() => setDate(day)}
                >
                  {Number(day.slice(-2))}
                  {length > 0 && <span className="event-dot" />}
                </button>
              );
            })}
          </div>
        </div>
        <div className="schedule-sidebar">
          <div className="panel glass">
            <h2>{dateName.format(new Date(date))}</h2>
            {selected.length ? (
              selected.map((event, index) => (
                <article key={event.id} className="event-bubble">
                  {(!event.source || (event.source === "google" && googleWritable)) && (
                    <button
                      type="button"
                      className="event-open"
                      aria-label={`edit ${event.title}`}
                      onClick={() =>
                        setDialog({ mode: event.source === "google" ? "google" : "edit", item: event })
                      }
                    />
                  )}
                  <h3>{event.title}</h3>
                  <p className="muted">
                    {event.startDate ? "all day" : time.format(new Date(event.startAt)).toLowerCase()}
                    {!event.startDate && event.endAt !== event.startAt
                      ? ` – ${time.format(new Date(event.endAt)).toLowerCase()}`
                      : ""}
                    {event.source === "google" && " · google calendar"}
                    {event.source === "overlay" && ` · ${data.overlayName || "linked calendar"} · read-only`}
                  </p>
                  {event.remindAt && (
                    <p className="muted">
                      reminder at {time.format(new Date(event.remindAt)).toLowerCase()}
                      {event.emailState ? ` · email ${event.emailState}` : ""}
                    </p>
                  )}
                  {event.weatherCity && index < 4 && (
                    <Weather key={event.version} id={event.id} version={event.version} />
                  )}
                </article>
              ))
            ) : (
              <p className="muted empty">no events on this day.</p>
            )}
          </div>
          <div className="panel glass">
            <h2>reminders</h2>
            {data.reminders.length ? (
              data.reminders.map((item) => (
                <div key={item.id} className="event-row">
                  <h3>{item.title}</h3>
                  <p className="muted">event starts at {time.format(new Date(item.startAt)).toLowerCase()}</p>
                </div>
              ))
            ) : (
              <p className="muted empty">no recent reminders.</p>
            )}
          </div>
        </div>
      </div>
      {dialog?.mode === "google" && (
        <GoogleEventDialog
          item={dialog.item}
          date={date}
          timezone={timezone}
          onClose={() => setDialog(null)}
          onSaved={onSaved}
        />
      )}
      {dialog && dialog.mode !== "google" && (
        <EventDialog
          event={dialog.item}
          mode={dialog.mode}
          date={date}
          timezone={timezone}
          googleWritable={googleWritable}
          email={data.email || Boolean(info.email)}
          onClose={() => setDialog(null)}
          onSaved={onSaved}
        />
      )}
    </section>
  );
}
