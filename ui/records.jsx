import { useEffect, useState } from "react";
import { api, label } from "./api.js";
import { Dialog, ErrorMessage, ExternalLink } from "./shared.jsx";

const types = [
  ["all", "all"],
  ["course", "courses"],
  ["task", "tasks"],
  ["opportunity", "internships"],
  ["evidence", "evidence"],
];
const kinds = [
  ["course", "course"],
  ["task", "task"],
  ["opportunity", "internship"],
  ["evidence", "candidate evidence"],
];
const statuses = {
  task: ["not_started", "in_progress", "blocked", "completed", "canceled"],
  opportunity: [
    "discovered",
    "interested",
    "preparing",
    "applied",
    "interviewing",
    "offered",
    "rejected",
    "withdrawn",
    "closed",
  ],
};

function RecordForm({ record, onClose, onSaved }) {
  const [kind, setKind] = useState(record?.kind ?? "course");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const opportunity = kind === "opportunity";
  async function save(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const data = Object.fromEntries(new FormData(event.currentTarget));
    try {
      if (record) await api(`records/${record.id}`, "PUT", { ...data, version: record.version });
      else await api("records", "POST", { records: [{ ...data, kind }] });
      onSaved("record saved.");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (busy || !confirm(`delete “${record.title}” from pearl's records? this cannot be undone.`)) return;
    setBusy(true);
    try {
      await api(`records/${record.id}`, "DELETE", { version: record.version });
      onSaved("record deleted.");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={record ? "edit record" : "add record"} onClose={onClose}>
      <form onSubmit={save}>
        <label>
          type
          <select value={kind} disabled={Boolean(record)} onChange={(event) => setKind(event.target.value)}>
            {kinds.map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {opportunity ? (
          <div className="field-grid">
            <label>
              employer
              <input name="employer" maxLength={120} defaultValue={record?.employer} required />
            </label>
            <label>
              role
              <input name="role" maxLength={140} defaultValue={record?.role} required />
            </label>
            <label>
              personal target
              <input name="personalTargetDate" type="date" defaultValue={record?.personalTargetDate ?? ""} />
            </label>
          </div>
        ) : (
          <label>
            title
            <input name="title" maxLength={160} defaultValue={record?.title} required />
          </label>
        )}
        {statuses[kind] && (
          <div className="field-grid">
            <label>
              date-only deadline
              <input name="dueDate" type="date" defaultValue={record?.dueDate ?? ""} />
            </label>
            <label>
              or exact deadline with offset
              <input
                name="dueAt"
                defaultValue={record?.dueAt ?? ""}
                placeholder="2027-01-15T12:00:00-08:00"
              />
            </label>
            <label>
              status
              <select key={kind} name="status" defaultValue={record?.status}>
                {statuses[kind].map((value) => (
                  <option value={value} key={value}>
                    {label(value)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        <label>
          source or reference
          <input
            name="source"
            maxLength={600}
            defaultValue={record?.source}
            placeholder="syllabus page, job listing url, or résumé section"
          />
        </label>
        <label>
          notes
          <textarea name="notes" maxLength={12000} rows={4} defaultValue={record?.notes} />
        </label>
        <ErrorMessage message={error} />
        <div className="button-row">
          {record && (
            <button type="button" className="outline danger" disabled={busy} onClick={remove}>
              delete record
            </button>
          )}
          <button className="primary" disabled={busy}>
            {busy ? "saving…" : "save record"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

function ImportRecords({ onClose, onSaved }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function choose(event) {
    const file = event.target.files[0];
    if (!file) return;
    try {
      if (file.size > 128000) throw new Error("choose a json file under 128 kb.");
      setText(await file.text());
      setError("");
    } catch (problem) {
      setError(problem.message);
    }
  }
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const input = JSON.parse(text);
      const saved = await api("records", "POST", { records: Array.isArray(input) ? input : [input] });
      onSaved(`imported ${saved.length} record${saved.length === 1 ? "" : "s"}.`);
    } catch (problem) {
      setError(problem instanceof SyntaxError ? "paste valid json to import records." : problem.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title="import records" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted">
          use one pearl task or opportunity json record, or an array of up to 50 records. existing ids are
          protected.
        </p>
        <label>
          choose a json file
          <input type="file" accept=".json,application/json" onChange={choose} />
        </label>
        <label>
          or paste json
          <textarea
            rows={7}
            maxLength={128000}
            value={text}
            onChange={(event) => setText(event.target.value)}
            required
          />
        </label>
        <ErrorMessage message={error} />
        <button className="primary" disabled={busy}>
          {busy ? "importing…" : "import records"}
        </button>
      </form>
    </Dialog>
  );
}

export default function Records() {
  const [records, setRecords] = useState([]);
  const [filter, setFilter] = useState("all");
  const [dialog, setDialog] = useState(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api("records", "GET", undefined, controller.signal)
      .then(setRecords)
      .catch((problem) => {
        if (!controller.signal.aborted) setError(problem.message);
      });
    return () => controller.abort();
  }, [revision]);
  function saved(message) {
    setDialog(null);
    setNotice(message);
    setRevision((value) => value + 1);
  }
  const visible = filter === "all" ? records : records.filter((item) => item.kind === filter);
  return (
    <section className="page utility-page" aria-labelledby="records-title">
      <div className="page-title">
        <h1 id="records-title">your records</h1>
        <div className="button-row">
          <button className="outline" type="button" onClick={() => setDialog({ import: true })}>
            import json
          </button>
          <button className="primary" type="button" onClick={() => setDialog({})}>
            add record
          </button>
        </div>
      </div>
      {notice && (
        <p className="status" role="status">
          {notice}
        </p>
      )}
      <ErrorMessage message={error} />
      <div className="areas" role="group" aria-label="filter records">
        {types.map(([id, name]) => (
          <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
            {name}
          </button>
        ))}
      </div>
      <div className="list">
        {visible.length ? (
          visible.map((item) => (
            <article className="record" key={item.id}>
              <div>
                <h3>{item.title}</h3>
                <p className="muted">
                  {[
                    label(item.kind),
                    label(item.status),
                    item.dueDate || item.dueAt,
                    item.personalTargetDate && `target ${item.personalTargetDate}`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {item.source && (
                  <p className="muted">
                    source: <ExternalLink href={item.source}>{item.source}</ExternalLink>
                  </p>
                )}
                {item.notes && <p className="record-notes">{item.notes}</p>}
              </div>
              <button
                className="plain"
                type="button"
                aria-label={`edit ${item.title}`}
                onClick={() => setDialog({ record: item })}
              >
                edit
              </button>
            </article>
          ))
        ) : (
          <p className="muted empty">no records in this view.</p>
        )}
      </div>
      {dialog &&
        (dialog.import ? (
          <ImportRecords onClose={() => setDialog(null)} onSaved={saved} />
        ) : (
          <RecordForm record={dialog.record} onClose={() => setDialog(null)} onSaved={saved} />
        ))}
    </section>
  );
}
