import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { Dialog, ErrorMessage } from "./shared.jsx";
import { ChatActions } from "./chat-actions.jsx";
import { singleCareerChats } from "../src/career-lanes.js";
import { subjectHref, subjectLinks } from "./subject-links.js";
import { uploadFiles } from "./upload.js";

const careerLanes = [["applications", "applications"], ...Object.entries(singleCareerChats)];
const courseLanes = [["coursework", "chats"]];
const studyLanes = [["studying", "chats"]];
const formats = ".pdf,.txt,.md,.csv";

function FileDrop({ onFiles, disabled = false }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);
  return (
    <div
      className="file-drop"
      data-dragging={dragging}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = disabled ? "none" : "copy";
        if (!disabled) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDragging(false);
        if (!disabled) onFiles([...event.dataTransfer.files]);
      }}
    >
      <button type="button" className="file-browse" disabled={disabled} onClick={() => input.current.click()}>
        <span className="file-plus" aria-hidden="true">
          +
        </span>
        <strong>upload files</strong>
        <span className="drop-hint muted">or drop them here</span>
      </button>
      <input
        ref={input}
        type="file"
        accept={formats}
        multiple
        hidden
        disabled={disabled}
        onChange={(event) => {
          const files = [...event.currentTarget.files];
          event.currentTarget.value = "";
          if (files.length) onFiles(files);
        }}
      />
      <p className="muted file-format">
        pdf up to 25 mb and 300 pages · txt, md, csv up to 400,000 characters
      </p>
    </div>
  );
}

function FolderSelect({ folders, defaultValue }) {
  return (
    <label>
      folder
      <select name="folderId" defaultValue={defaultValue ?? ""}>
        <option value="">no folder</option>
        {folders.map((folder) => (
          <option key={folder.id} value={folder.id}>
            {folder.name}
          </option>
        ))}
      </select>
    </label>
  );
}

function CreateSubject({ folders, defaultFolder, onCreated, onClose }) {
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    setBusy(true);
    setError("");
    try {
      const item = await api("subjects", "POST", {
        name: form.elements.name.value,
        folderId: form.elements.folderId.value,
      });
      const { errors } = await uploadFiles(item.id, files, setProgress);
      onCreated(item, errors.join(" "));
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title="create a new subject"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form className="subject-form" onSubmit={submit}>
        <label>
          subject name
          <input name="name" maxLength={100} required />
        </label>
        <FolderSelect folders={folders} defaultValue={defaultFolder} />
        <FileDrop onFiles={(newFiles) => setFiles((current) => [...current, ...newFiles])} disabled={busy} />
        {files.length > 0 && (
          <div className="file-row">
            <span role="status">
              {files.length} {files.length === 1 ? "file" : "files"} selected
            </span>
            <button type="button" className="plain" disabled={busy} onClick={() => setFiles([])}>
              clear selection
            </button>
          </div>
        )}
        <ErrorMessage message={error} />
        {progress && (
          <p className="status" role="status">
            {progress}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? "creating…" : "create subject"}
        </button>
      </form>
    </Dialog>
  );
}

function ManageCoursework({ subject, folder, folders, onClose, onSaved }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const creating = !subject && !folder;
  const kind = subject ? "subject" : "folder";
  const item = subject ?? folder;
  const path = subject
    ? `subjects/${subject.id}`
    : folder
      ? `subject-folders/${folder.id}`
      : "subject-folders";
  async function change(method, values) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api(path, method, values);
      onSaved(result, method);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      title={creating ? "new folder" : `edit ${kind}`}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (!confirmDelete)
            void change(creating ? "POST" : "PATCH", Object.fromEntries(new FormData(event.currentTarget)));
        }}
      >
        <label>
          {kind} name
          <input name="name" defaultValue={item?.name} maxLength={100} required />
        </label>
        {subject && <FolderSelect folders={folders} defaultValue={subject.folderId} />}
        <ErrorMessage message={error} />
        {confirmDelete ? (
          <>
            <p className="status" role="status">
              {subject
                ? `delete “${item.name}” and all its files and chats?`
                : `delete “${item.name}”? its subjects, files, and chats will still be available under coursework.`}
            </p>
            <div className="button-row">
              <button type="button" className="plain" disabled={busy} onClick={() => setConfirmDelete(false)}>
                keep {kind}
              </button>
              <button
                type="button"
                className="outline danger"
                disabled={busy}
                onClick={() => change("DELETE")}
              >
                confirm delete {kind}
              </button>
            </div>
          </>
        ) : (
          <div className="button-row">
            {!creating && (
              <button
                type="button"
                className="outline danger"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                delete {kind}
              </button>
            )}
            <button className="primary" disabled={busy}>
              {creating ? "create folder" : `save ${kind}`}
            </button>
          </div>
        )}
      </form>
    </Dialog>
  );
}

function ManageFiles({ title, files, path, onChanged, onClose }) {
  const [selection, setSelection] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const selected = files.find((file) => file.id === selection?.id);

  function select(file, mode) {
    setError("");
    setNotice("");
    setSelection({ id: file.id, mode });
  }

  async function change(method, input) {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await api(`${path}/files/${selected.id}`, method, input);
      onChanged(selected.id, method === "PATCH" ? result : null);
      setSelection(null);
      setNotice(method === "PATCH" ? "file renamed." : "file deleted.");
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={title}
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      {!files.length && <p className="muted">no files uploaded yet.</p>}
      <ul className="managed-file-list">
        {files.map((file) => (
          <li className="file-row" key={file.id}>
            <span>{file.name}</span>
            <div className="button-row">
              <button
                type="button"
                className="plain"
                disabled={busy}
                aria-label={`rename ${file.name}`}
                onClick={() => select(file, "rename")}
              >
                rename
              </button>
              <button
                type="button"
                className="plain danger"
                disabled={busy}
                aria-label={`delete ${file.name}`}
                onClick={() => select(file, "delete")}
              >
                delete
              </button>
            </div>
          </li>
        ))}
      </ul>
      {selected && selection.mode === "rename" && (
        <form
          key={selected.id}
          onSubmit={(event) => {
            event.preventDefault();
            void change("PATCH", { name: new FormData(event.currentTarget).get("name") });
          }}
        >
          <label>
            file name
            <input name="name" defaultValue={selected.name} maxLength={200} required autoFocus />
          </label>
          <div className="button-row">
            <button type="button" className="plain" disabled={busy} onClick={() => setSelection(null)}>
              cancel
            </button>
            <button className="primary" disabled={busy}>
              save name
            </button>
          </div>
        </form>
      )}
      {selected && selection.mode === "delete" && (
        <>
          <p className="status" role="status">
            delete “{selected.name}” from pearl?
          </p>
          <div className="button-row">
            <button type="button" className="plain" disabled={busy} onClick={() => setSelection(null)}>
              keep file
            </button>
            <button type="button" className="outline danger" disabled={busy} onClick={() => change("DELETE")}>
              confirm delete file
            </button>
          </div>
        </>
      )}
      <ErrorMessage message={error} />
      {notice && (
        <p className="status" role="status">
          {notice}
        </p>
      )}
    </Dialog>
  );
}

function InternshipTracker() {
  const [revision, setRevision] = useState(0);
  const [tracker, setTracker] = useState(null);
  const [error, setError] = useState("");
  const [mode, setMode] = useState("");
  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState("");
  const [selected, setSelected] = useState("");
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const abort = new AbortController();
    api("google/tracker", "GET", undefined, abort.signal)
      .then((result) => {
        setTracker(result);
        setError("");
      })
      .catch((problem) => {
        if (!abort.signal.aborted) setError(problem.message);
      });
    return () => abort.abort();
  }, [revision]);
  const listing = tracker?.listings.find((row) => String(row.row) === selected);
  const metrics = tracker?.metrics;

  function open(next) {
    setMode(next);
    setSelected("");
    setWriteError("");
    setNotice("");
  }

  async function save(event) {
    event.preventDefault();
    if (busy || (mode === "status" && !listing)) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setWriteError("");
    try {
      await api(
        "google/tracker",
        mode === "add" ? "POST" : "PUT",
        mode === "add"
          ? values
          : {
              identity: listing.identity,
              previousStatus: listing.status,
              status: values.status,
            },
      );
      setNotice(mode === "add" ? "listing added to google sheets." : "status updated in google sheets.");
      setMode("");
      setRevision((value) => value + 1);
    } catch (problem) {
      setWriteError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="files glass tracker" aria-labelledby="tracker-heading">
      <h2 id="tracker-heading">internship tracker</h2>
      {!tracker && !error && (
        <p className="muted" role="status">
          loading tracker…
        </p>
      )}
      <ErrorMessage message={error} />
      {error && (
        <button
          type="button"
          className="outline"
          onClick={() => {
            setError("");
            setRevision((value) => value + 1);
          }}
        >
          try again
        </button>
      )}
      {metrics && (
        <>
          <dl className="tracker-metrics">
            <div>
              <dt>total applications</dt>
              <dd>{metrics.total}</dd>
            </div>
            <div>
              <dt>offers received</dt>
              <dd>{metrics.offers}</dd>
            </div>
            <div>
              <dt title="share of submitted applications that reached an interview or offer">
                interview rate
              </dt>
              <dd>
                {new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 }).format(
                  metrics.interviewRate,
                )}
              </dd>
            </div>
          </dl>
          <dl className="tracker-statuses" aria-label="status counts">
            {metrics.statuses.map(({ status, count }) => (
              <div key={status}>
                <dt>{status}</dt>
                <dd>{count}</dd>
              </div>
            ))}
          </dl>
          <div className="button-row">
            <button type="button" className="outline" onClick={() => open("add")}>
              add listing
            </button>
            <button
              type="button"
              className="outline"
              disabled={!tracker.listings.length}
              onClick={() => open("status")}
            >
              update status
            </button>
          </div>
          {notice && (
            <p className="status" role="status">
              {notice}
            </p>
          )}
        </>
      )}
      {mode && (
        <Dialog
          title={mode === "add" ? "add internship listing" : "update application status"}
          onClose={() => {
            if (!busy) setMode("");
          }}
        >
          <form onSubmit={save}>
            {mode === "add" ? (
              <div className="field-grid">
                <label>
                  company
                  <input name="company" required maxLength={120} />
                </label>
                <label>
                  role
                  <input name="role" required maxLength={160} />
                </label>
                <label>
                  listing link
                  <input name="link" type="url" maxLength={1000} />
                </label>
                <label>
                  location
                  <input name="location" maxLength={160} />
                </label>
              </div>
            ) : (
              <label>
                listing
                <select value={selected} onChange={(event) => setSelected(event.target.value)} required>
                  <option value="">choose a listing</option>
                  {tracker.listings.map((row) => (
                    <option key={row.row} value={row.row}>
                      {row.company} · {row.role}
                      {row.location ? ` · ${row.location}` : ""}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              status
              <select
                name="status"
                key={selected}
                defaultValue={mode === "add" ? "To Apply" : listing?.status || ""}
                required
              >
                <option value="" disabled>
                  choose a status
                </option>
                {tracker.statuses.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
            <ErrorMessage message={writeError} />
            <div className="button-row">
              <button className="primary" disabled={busy}>
                {busy ? "saving…" : "save to google sheets"}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </section>
  );
}

function WorkspaceScope({ scope, subject, newSubjectError, tracker, onEditSubject }) {
  const isCareer = scope === "career";
  const isStudying = scope === "studying";
  const lanes = isCareer ? careerLanes : isStudying ? studyLanes : courseLanes;
  const [workspace, setWorkspace] = useState(null);
  const [revision, setRevision] = useState(0);
  const [creating, setCreating] = useState("");
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState(newSubjectError);
  const [loadFailed, setLoadFailed] = useState(false);
  const [status, setStatus] = useState("");
  const [showFiles, setShowFiles] = useState(false);
  const path = `workspaces/${scope}`;

  useEffect(() => {
    const abort = new AbortController();
    api(path, "GET", undefined, abort.signal)
      .then((result) => {
        if (abort.signal.aborted) return;
        setWorkspace(result);
        setLoadFailed(false);
      })
      .catch(() => {
        if (!abort.signal.aborted) setLoadFailed(true);
      });
    return () => abort.abort();
  }, [path, revision]);

  async function createChat(lane) {
    if (creating) return;
    const from = location.hash;
    setCreating(lane);
    setError("");
    try {
      const chat = await api(`${path}/chats`, "POST", { lane });
      if (location.hash === from) location.hash = `chat/${scope}/${chat.id}`;
    } catch (problem) {
      setError(problem.message);
    } finally {
      setCreating("");
    }
  }

  async function addFiles(files) {
    if (!files.length || uploading) return;
    setError("");
    setUploading(true);
    try {
      const { errors, uploaded, skipped } = await uploadFiles(scope, files, setStatus);
      setStatus(
        [
          uploaded.length ? `${uploaded.length} ${uploaded.length === 1 ? "file" : "files"} added.` : "",
          skipped ? `${skipped} ${skipped === 1 ? "duplicate" : "duplicates"} skipped.` : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      setError(errors.join(" "));
      setWorkspace((current) => ({ ...current, files: [...uploaded, ...current.files] }));
    } finally {
      setUploading(false);
    }
  }

  function fileChanged(id, replacement) {
    setStatus("");
    setWorkspace((current) => ({
      ...current,
      files: current.files.flatMap((file) => (file.id === id ? (replacement ?? []) : file)),
    }));
  }

  const filesTitle = isCareer ? "shared files" : "subject files";
  const files = !isStudying && (
    <section className="files glass" aria-labelledby="files-heading">
      <div className="section-title">
        <h2 id="files-heading">{filesTitle}</h2>
        <button
          type="button"
          className="outline"
          aria-haspopup="dialog"
          disabled={!workspace || uploading}
          onClick={() => setShowFiles(true)}
        >
          manage files
        </button>
      </div>
      <FileDrop onFiles={addFiles} disabled={!workspace || uploading} />
      {status && (
        <p className="status" role="status">
          {status}
        </p>
      )}
      {showFiles && (
        <ManageFiles
          title={filesTitle}
          files={workspace.files}
          path={path}
          onChanged={fileChanged}
          onClose={() => setShowFiles(false)}
        />
      )}
    </section>
  );

  const searchChats = isCareer ? (workspace?.chats.filter((chat) => chat.lane === "search") ?? []) : [];
  const adviceChats = isCareer ? (workspace?.chats.filter((chat) => chat.lane === "advice") ?? []) : [];
  const previousCareerChats = [...searchChats.slice(1), ...adviceChats.slice(1)];
  return (
    <div className="workspace-overview">
      {subject && (
        <div className="section-title">
          <h2 className="subject-heading">{subject}</h2>
          <button type="button" className="outline" onClick={onEditSubject}>
            edit subject
          </button>
        </div>
      )}
      <ErrorMessage message={error} />
      {loadFailed && (
        <div className="workspace-retry">
          <p className="muted" role="status">
            couldn’t load {isStudying ? "chats" : "chats and files"}.
          </p>
          <button
            type="button"
            className="outline"
            onClick={() => {
              setLoadFailed(false);
              setRevision((value) => value + 1);
            }}
          >
            try again
          </button>
        </div>
      )}
      {!isCareer && files}
      <div className={isCareer ? "career-layout" : undefined}>
        <div className="chat-groups">
          {lanes.map(([lane, title]) => {
            if (isCareer && Object.hasOwn(singleCareerChats, lane)) {
              const [chat] = lane === "search" ? searchChats : adviceChats;
              return chat ? (
                <a key={lane} className="career-chat-link panel glass" href={`#chat/${scope}/${chat.id}`}>
                  {title}
                </a>
              ) : (
                <button
                  key={lane}
                  type="button"
                  className="career-chat-link panel glass"
                  disabled={!workspace || Boolean(creating)}
                  onClick={() => createChat(lane)}
                >
                  {creating === lane ? "opening…" : title}
                </button>
              );
            }
            return (
              <section key={lane} className="chat-group panel glass" aria-labelledby={`lane-${lane}`}>
                <div className="section-title">
                  <h2 id={`lane-${lane}`}>{title}</h2>
                  <button
                    className="plain new-chat-button"
                    type="button"
                    aria-label={isCareer ? `new ${title} chat` : undefined}
                    onClick={() => createChat(lane)}
                    disabled={!workspace || Boolean(creating)}
                  >
                    {creating === lane ? "opening…" : "new chat"}
                  </button>
                </div>
                <ul className="chat-list">
                  {workspace?.chats
                    .filter((item) => item.lane === lane)
                    .map((item) => (
                      <li className="chat-row" key={item.id}>
                        <a className="chat-link" href={`#chat/${scope}/${item.id}`}>
                          {item.title}
                          {Boolean(item.pinned) && (
                            <>
                              {" "}
                              <span className="pinned-label">pinned</span>
                            </>
                          )}
                        </a>
                        <ChatActions
                          chat={item}
                          scope={scope}
                          onChanged={() => setRevision((value) => value + 1)}
                        />
                      </li>
                    ))}
                </ul>
              </section>
            );
          })}
          {previousCareerChats.length > 0 && (
            <details className="panel glass">
              <summary>previous career chats</summary>
              {previousCareerChats.map((chat) => (
                <a className="chat-link" key={chat.id} href={`#chat/${scope}/${chat.id}`}>
                  {chat.title}
                </a>
              ))}
            </details>
          )}
        </div>
        {isCareer && (
          <div className="workspace-overview">
            {tracker && <InternshipTracker />}
            {files}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Workspaces({ area, selectedScope, tracker }) {
  const [subjects, setSubjects] = useState(null);
  const [folders, setFolders] = useState([]);
  const [dialog, setDialog] = useState("");
  const [folderToEdit, setFolderToEdit] = useState(null);
  const [error, setError] = useState("");
  const [uploadNotice, setUploadNotice] = useState(null);
  const isCareer = area === "career";
  const isCoursework = area === "coursework";
  useEffect(() => {
    if (!isCoursework) return;
    const abort = new AbortController();
    Promise.all([
      api("subjects", "GET", undefined, abort.signal),
      api("subject-folders", "GET", undefined, abort.signal),
    ])
      .then(([items, groups]) => {
        setSubjects(items);
        setFolders(groups);
      })
      .catch((problem) => {
        if (!abort.signal.aborted) setError(problem.message);
      });
    return () => abort.abort();
  }, [isCoursework]);
  const linkedSubjects = subjects ? subjectLinks(subjects) : null;
  const subject = selectedScope
    ? linkedSubjects?.find((item) => item.id === selectedScope || item.slug === selectedScope)
    : linkedSubjects?.[0];
  const canonical = selectedScope && subject ? subjectHref(subject) : null;
  useEffect(() => {
    if (canonical && canonical !== location.hash) history.replaceState(history.state, "", canonical);
  }, [canonical, selectedScope]);
  const folder = folders.find((item) => item.id === folderToEdit);
  function created(newSubject, failure) {
    const next = [...(subjects ?? []), newSubject];
    setSubjects(next);
    setUploadNotice({ scope: newSubject.id, message: failure });
    location.hash = subjectHref(subjectLinks(next).at(-1));
    setDialog("");
  }
  function changed(result, method) {
    if (dialog === "new folder" || dialog === "edit folder") {
      if (method === "DELETE") {
        setFolders((items) => items.filter((item) => item.id !== folder.id));
        setSubjects((items) =>
          items.map((item) => (item.folderId === folder.id ? { ...item, folderId: null } : item)),
        );
      } else {
        setFolders((items) =>
          [...items.filter((item) => item.id !== result.id), result].sort((a, b) =>
            a.name.localeCompare(b.name),
          ),
        );
      }
    } else if (method === "DELETE") {
      setSubjects((items) => items.filter((item) => item.id !== subject.id));
      location.hash = "coursework";
    } else {
      const next = subjects.map((item) => (item.id === result.id ? result : item));
      setSubjects(next);
      if (location.hash !== "#coursework")
        location.hash = subjectHref(subjectLinks(next).find((item) => item.id === result.id));
    }
    setDialog("");
  }
  const unfiled = linkedSubjects?.filter((item) => !item.folderId) ?? [];
  const subjectLink = (item) => (
    <a key={item.id} href={subjectHref(item)} aria-current={item.id === subject?.id ? "page" : undefined}>
      {item.name}
    </a>
  );
  return (
    <section className={`page${area === "chats" ? " chat-history" : ""}`} aria-labelledby="work-title">
      <div className="page-title">
        <h1 id="work-title">{area === "chats" ? "chat history" : area}</h1>
        {isCoursework && (
          <div className="button-row">
            <button
              type="button"
              className="outline"
              disabled={!subjects}
              onClick={() => setDialog("new folder")}
            >
              new folder
            </button>
            <button
              type="button"
              className="primary"
              disabled={!subjects}
              onClick={() => setDialog("create")}
            >
              create a new subject
            </button>
          </div>
        )}
      </div>
      <ErrorMessage message={error} />
      {isCareer && <WorkspaceScope scope="career" tracker={tracker} />}
      {area === "chats" && <WorkspaceScope scope="studying" />}
      {isCoursework && (subjects?.length > 0 || folders.length > 0) && (
        <div className="work-layout">
          <nav className="scope-nav course-folders" aria-label="subjects">
            {folders.map((item) => (
              <div className="course-folder" key={item.id}>
                <details open>
                  <summary>{item.name}</summary>
                  {linkedSubjects?.filter((subject) => subject.folderId === item.id).map(subjectLink)}
                </details>
                <button
                  type="button"
                  className="plain folder-edit"
                  aria-label={`edit folder ${item.name}`}
                  onClick={() => {
                    setFolderToEdit(item.id);
                    setDialog("edit folder");
                  }}
                >
                  edit
                </button>
              </div>
            ))}
            {folders.length > 0 && unfiled.length > 0 && <h3>unfiled</h3>}
            {unfiled.map(subjectLink)}
          </nav>
          {subject && (
            <WorkspaceScope
              key={subject.id}
              scope={subject.id}
              subject={subject.name}
              onEditSubject={() => setDialog("edit")}
              newSubjectError={uploadNotice?.scope === subject.id ? uploadNotice.message : ""}
            />
          )}
          {selectedScope && linkedSubjects && !subject && (
            <p className="muted">this class link is unavailable. choose a subject to open it.</p>
          )}
        </div>
      )}
      {dialog === "create" && (
        <CreateSubject
          folders={folders}
          defaultFolder={subject?.folderId}
          onClose={() => setDialog("")}
          onCreated={created}
        />
      )}
      {(dialog === "new folder" ||
        (dialog === "edit folder" && folder) ||
        (dialog === "edit" && subject)) && (
        <ManageCoursework
          subject={dialog === "edit" ? subject : undefined}
          folder={dialog === "edit folder" ? folder : undefined}
          folders={folders}
          onClose={() => setDialog("")}
          onSaved={changed}
        />
      )}
    </section>
  );
}
