import { useEffect, useState } from "react";
import { api } from "./api.js";
import { ErrorMessage, ExternalLink } from "./shared.jsx";

function BriefCard({ brief, title }) {
  return (
    <article className="brief-card glass">
      <h2>{title ?? brief.date}</h2>
      <p className="muted">
        {brief.date} · {brief.timezone}
      </p>
      <p className="muted">{brief.coverage}</p>
      {brief.items.length ? (
        brief.items.map((item) => (
          <div className="brief-item" key={item.id}>
            <div>
              <h3>{item.title}</h3>
              <p className="muted">{item.dueAt || `${item.date} · time unspecified`}</p>
              {item.source && <ExternalLink href={item.source}>{item.source}</ExternalLink>}
            </div>
            <span className="muted">{item.overdue ? "overdue" : "upcoming"}</span>
          </div>
        ))
      ) : (
        <p className="empty">no recorded deadlines in this window.</p>
      )}
      {brief.unknownDeadlines > 0 && (
        <p className="muted">{brief.unknownDeadlines} active record(s) with no deadline.</p>
      )}
    </article>
  );
}

export default function Briefings() {
  const [data, setData] = useState(null);
  const [preview, setPreview] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    api("briefings", "GET", undefined, abort.signal)
      .then(setData)
      .catch((problem) => {
        if (!abort.signal.aborted) setError(problem.message);
      });
    return () => abort.abort();
  }, []);
  async function generate() {
    if (pending) return;
    setPending("preview");
    setError("");
    try {
      setPreview(await api("briefings/preview", "POST", {}));
    } catch (problem) {
      setError(problem.message);
    } finally {
      setPending("");
    }
  }
  async function save(event) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const time = fields.get("delivery");
    if (!time.endsWith(":00")) {
      setError("choose a time on the hour.");
      return;
    }
    setPending("save");
    setError("");
    try {
      const settings = await api("briefings/settings", "PUT", {
        timezone: fields.get("timezone"),
        deliveryHour: Number(time.split(":")[0]),
        enabled: fields.get("enabled") === "on",
      });
      setData((current) => ({ ...current, settings }));
      setNotice("briefing settings saved.");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setPending("");
    }
  }
  return (
    <section className="page utility-page" aria-labelledby="briefings-title">
      <div className="page-title">
        <h1 id="briefings-title">your briefings</h1>
        <button className="primary" type="button" onClick={generate} disabled={Boolean(pending)}>
          {pending === "preview" ? "preparing…" : "preview briefing"}
        </button>
      </div>
      <ErrorMessage message={error} />
      {notice && (
        <p className="status" role="status">
          {notice}
        </p>
      )}
      {preview && <BriefCard brief={preview} title="briefing preview" />}
      {data && (
        <>
          <form className="settings glass" onSubmit={save}>
            <h2>daily briefing</h2>
            <p className="muted">
              {data.cronEnabled
                ? "briefings appear in this private inbox at or after the selected local hour."
                : "scheduled delivery is unavailable. you can still preview a briefing."}
            </p>
            <div className="field-grid">
              <label>
                time zone
                <input name="timezone" defaultValue={data.settings.timezone} maxLength={64} required />
              </label>
              <label>
                delivery time
                <input
                  name="delivery"
                  type="time"
                  defaultValue={`${String(data.settings.deliveryHour).padStart(2, "0")}:00`}
                  step="3600"
                  required
                />
              </label>
            </div>
            <div className="button-row spaced">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  name="enabled"
                  defaultChecked={data.settings.enabled}
                  disabled={!data.cronEnabled && !data.settings.enabled}
                />
                enable daily delivery to this inbox
              </label>
              <button className="outline" disabled={Boolean(pending)}>
                {pending === "save" ? "saving…" : "save settings"}
              </button>
            </div>
          </form>
          <h2 className="inbox-heading">inbox</h2>
          {data.inbox.length ? (
            data.inbox.map((brief) => <BriefCard key={brief.date} brief={brief} />)
          ) : (
            <p className="muted empty">no briefings delivered yet.</p>
          )}
        </>
      )}
    </section>
  );
}
