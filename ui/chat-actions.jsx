import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { Dialog, ErrorMessage } from "./shared.jsx";

export function ChatActions({ chat, scope, onChanged, disabled = false, fixedTitle = false }) {
  const root = useRef(null);
  const trigger = useRef(null);
  const firstAction = useRef(null);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const path = `workspaces/${scope}/chats/${chat.id}`;

  useEffect(() => {
    if (!open) return;
    firstAction.current?.focus();
    function dismiss(event) {
      if (!root.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    document.addEventListener("focusin", dismiss);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      document.removeEventListener("focusin", dismiss);
    };
  }, [open]);

  function closeOptions() {
    setOpen(false);
    trigger.current?.focus();
  }

  function showDialog(mode) {
    closeOptions();
    setError("");
    setDialog(mode);
  }

  async function change(method, body) {
    if (busy) return;
    closeOptions();
    setError("");
    setBusy(true);
    try {
      const result = await api(path, method, body);
      setDialog("");
      onChanged(method === "DELETE" ? null : result);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="chat-actions"
      ref={root}
      onKeyDown={(event) => {
        if (open && event.key === "Escape") {
          event.stopPropagation();
          closeOptions();
        }
      }}
    >
      <button
        type="button"
        className="chat-options-button"
        ref={trigger}
        aria-expanded={open}
        aria-label={`options for ${chat.title}`}
        disabled={disabled || busy}
        onClick={() => setOpen((value) => !value)}
      >
        ···
      </button>
      {open && (
        <div className="chat-options glass">
          {!fixedTitle && (
            <>
              <button
                type="button"
                className="plain"
                ref={firstAction}
                onClick={() => change("PATCH", { pinned: !chat.pinned })}
              >
                {chat.pinned ? "unpin" : "pin"}
              </button>
              <button type="button" className="plain" onClick={() => showDialog("rename")}>
                rename
              </button>
            </>
          )}
          <button
            type="button"
            className="plain danger"
            ref={fixedTitle ? firstAction : undefined}
            onClick={() => showDialog("delete")}
          >
            delete
          </button>
        </div>
      )}
      {!dialog && <ErrorMessage message={error} />}
      {dialog && (
        <Dialog
          title={dialog === "rename" ? "rename chat" : "delete chat?"}
          onClose={() => {
            if (!busy) {
              setError("");
              setDialog("");
            }
          }}
        >
          {dialog === "rename" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void change("PATCH", { title: new FormData(event.currentTarget).get("title") });
              }}
            >
              <label>
                chat name
                <input name="title" defaultValue={chat.title} maxLength={100} required autoFocus />
              </label>
              <ErrorMessage message={error} />
              <div className="button-row">
                <button className="primary" disabled={busy}>
                  save name
                </button>
              </div>
            </form>
          ) : (
            <>
              <p className="delete-chat-note">
                delete “{chat.title}” and all its messages? this can’t be undone.
              </p>
              <ErrorMessage message={error} />
              <div className="button-row">
                <button type="button" className="plain" disabled={busy} onClick={() => setDialog("")}>
                  cancel
                </button>
                <button type="button" className="primary" disabled={busy} onClick={() => change("DELETE")}>
                  delete chat
                </button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </div>
  );
}
