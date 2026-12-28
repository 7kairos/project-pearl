import { useEffect, useState } from "react";
import { api } from "./api.js";
import { Dialog, ErrorMessage } from "./shared.jsx";

export default function PersonalMemory() {
  const [items, setItems] = useState(null);
  const [selection, setSelection] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api("memory", "GET", undefined, controller.signal)
      .then(setItems)
      .catch((problem) => {
        if (!controller.signal.aborted) setError(problem.message);
      });
    return () => controller.abort();
  }, []);

  async function change(method, data) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const path = selection.id ? `memory/${selection.id}` : "memory";
      const result = await api(path, method, data);
      setItems((current) =>
        method === "DELETE"
          ? current.filter((item) => item.id !== selection.id)
          : [result, ...current.filter((item) => item.id !== result.id)],
      );
      setSelection(null);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  function select(item) {
    setError("");
    setSelection(item);
  }

  return (
    <section className="page chat-history" aria-labelledby="memory-title">
      <div className="page-title">
        <h1 id="memory-title">memory</h1>
        <button className="primary" type="button" disabled={!items} onClick={() => select({})}>
          add memory
        </button>
      </div>
      <div className="panel glass">
        <p>
          save preferences, goals, and background for future general and career chats. pearl asks before
          saving suggested memories.
        </p>
        {items?.length === 0 && <p className="muted">no saved memories yet.</p>}
        <ul className="managed-file-list">
          {items?.map((item) => (
            <li className="file-row" key={item.id}>
              <span>{item.note}</span>
              <div className="button-row">
                <button
                  type="button"
                  className="plain"
                  aria-label={`edit memory: ${item.note}`}
                  onClick={() => select(item)}
                >
                  edit
                </button>
                <button
                  type="button"
                  className="plain danger"
                  aria-label={`forget memory: ${item.note}`}
                  onClick={() => select({ ...item, deleting: true })}
                >
                  forget
                </button>
              </div>
            </li>
          ))}
        </ul>
        {!selection && <ErrorMessage message={error} />}
      </div>
      {selection && (
        <Dialog
          title={selection.deleting ? "forget memory" : selection.id ? "edit memory" : "add memory"}
          onClose={() => {
            if (!busy) select(null);
          }}
        >
          {selection.deleting ? (
            <>
              <p>
                remove “{selection.note}” from saved memory? any chats that mention it stay in your history.
              </p>
              <ErrorMessage message={error} />
              <div className="button-row">
                <button
                  type="button"
                  className="outline danger"
                  disabled={busy}
                  onClick={() => change("DELETE")}
                >
                  confirm forget
                </button>
              </div>
            </>
          ) : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void change(selection.id ? "PATCH" : "POST", {
                  note: new FormData(event.currentTarget).get("note"),
                });
              }}
            >
              <label>
                memory note
                <textarea name="note" defaultValue={selection.note} required maxLength={300} rows={3} />
              </label>
              <ErrorMessage message={error} />
              <div className="button-row">
                <button className="primary" disabled={busy}>
                  save memory
                </button>
              </div>
            </form>
          )}
        </Dialog>
      )}
    </section>
  );
}
