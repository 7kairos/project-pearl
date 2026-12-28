import { useEffect, useEffectEvent, useRef, useState } from "react";
import { api } from "./api.js";
import { ErrorMessage, Reply } from "./shared.jsx";
import { ChatActions } from "./chat-actions.jsx";
import { singleCareerChats } from "../src/career-lanes.js";

function ChatComposer({ lane, research, tracker, pending, onSend, question, setQuestion }) {
  const [companySearch, setCompanySearch] = useState(false);
  const message = useRef(null);
  useEffect(() => {
    message.current.focus({ preventScroll: true });
  }, []);
  function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const question = values.get("question").trim();
    if (!question || pending) return;
    onSend({
      question,
      jobQuery: values.get("jobQuery") ?? undefined,
      listing: values.get("listing") ?? undefined,
      companyNotes: values.get("companyNotes") ?? undefined,
      includeTracker: values.has("includeTracker"),
      research: companySearch
        ? {
            company: values.get("company"),
            role: values.get("role"),
            domain: values.get("domain"),
          }
        : undefined,
    });
    if (tracker) form.elements.includeTracker.checked = false;
  }
  return (
    <form className="chat-composer panel glass" onSubmit={submit}>
      {lane === "search" && (
        <div>
          <label>
            public search keywords
            <input
              name="jobQuery"
              maxLength={250}
              disabled={!research}
              placeholder="e.g. product design internship, remote"
            />
          </label>
          <p className="muted">
            {research
              ? "only these keywords are sent to brave search."
              : "live search is unavailable. you can paste a listing below."}
          </p>
        </div>
      )}
      {lane === "applications" && (
        <details>
          <summary>listing and employer research</summary>
          <label>
            job listing
            <textarea name="listing" rows={3} maxLength={16000} />
          </label>
          <label>
            official company excerpts or notes
            <textarea name="companyNotes" rows={2} maxLength={8000} />
          </label>
          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={companySearch && research}
              disabled={!research}
              onChange={(event) => setCompanySearch(event.target.checked)}
            />
            research the employer's public website
          </label>
          {companySearch && research && (
            <div className="field-grid">
              <label>
                public company name
                <input name="company" maxLength={100} required />
              </label>
              <label>
                public role title
                <input name="role" maxLength={120} required />
              </label>
              <label>
                official company domain
                <input name="domain" maxLength={120} required />
              </label>
            </div>
          )}
        </details>
      )}
      {tracker && (
        <label className="checkbox-label muted">
          <input type="checkbox" name="includeTracker" /> use tracker details for this reply (sends selected
          rows to cloudflare’s ai)
        </label>
      )}
      <div className="chat-input-row">
        <label className="sr-only" htmlFor="chat-question">
          message pearl
        </label>
        <textarea
          id="chat-question"
          ref={message}
          name="question"
          rows={2}
          maxLength={6000}
          required
          placeholder="ask pearl..."
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
        />
        <button className="primary" disabled={pending}>
          {pending ? "sending…" : "send"}
        </button>
      </div>
    </form>
  );
}

const researchNotices = {
  unavailable: "public research was unavailable for this reply.",
  unconfigured: "public research is unavailable.",
  no_official_results: "the search returned no usable sources.",
};

function MemorySuggestion({ note, onDone }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      await api("memory", "POST", { note });
      onDone(note, true);
    } catch (problem) {
      setError(problem.message);
      setSaving(false);
    }
  }

  return (
    <section className="memory-suggestion panel glass" aria-label="suggested memory">
      <div aria-live="polite">
        <p>
          <strong>save this to memory?</strong>
        </p>
        <p className="muted">{note}</p>
      </div>
      <div className="button-row">
        <button type="button" className="plain" disabled={saving} onClick={() => onDone(note, false)}>
          dismiss
        </button>
        <button type="button" className="outline" disabled={saving} onClick={save}>
          {saving ? "saving…" : "save memory"}
        </button>
      </div>
      <ErrorMessage message={error} />
    </section>
  );
}

export default function ChatPage({ scope, id, research, tracker, initialQuestion }) {
  const [chat, setChat] = useState(null);
  const [question, setQuestion] = useState(initialQuestion);
  const [sending, setSending] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [memoryNote, setMemoryNote] = useState("");
  const [memoryStatus, setMemoryStatus] = useState("");
  const resolvedNotes = useRef(new Set());
  const path = `workspaces/${scope}/chats/${id}`;
  const back = scope === "career" ? "#career" : scope === "studying" ? "#chats" : `#coursework/${scope}`;
  const backLabel = scope === "career" ? "career" : scope === "studying" ? "chat history" : "coursework";

  useEffect(() => {
    const abort = new AbortController();
    api(path, "GET", undefined, abort.signal)
      .then(setChat)
      .catch((problem) => {
        if (!abort.signal.aborted) setError(problem.message);
      });
    return () => abort.abort();
  }, [path]);

  async function send(input) {
    if (!chat || sending) return;
    setSending(input.question);
    setError("");
    setNotice("");
    setMemoryStatus("");
    try {
      const result = await api(path, "POST", input);
      const turn = { question: input.question, answer: result.reply, sources: result.sources };
      setChat((current) => ({ ...current, title: result.title, turns: [...current.turns, turn] }));
      setNotice(researchNotices[result.researchStatus] ?? "");
      if (result.suggestedNote && !resolvedNotes.current.has(result.suggestedNote.toLowerCase())) {
        setMemoryNote(result.suggestedNote);
      }
    } catch (problem) {
      setError(problem.message);
      setQuestion((current) => current || input.question);
    } finally {
      setSending("");
    }
  }

  function resolveMemory(note, saved) {
    resolvedNotes.current.add(note.toLowerCase());
    setMemoryNote((current) => (current === note ? "" : current));
    if (saved) setMemoryStatus("saved to memory.");
    document.getElementById("chat-question")?.focus({ preventScroll: true });
  }

  const loaded = Boolean(chat);
  const sendFirstQuestion = useEffectEvent(() => {
    if (initialQuestion) {
      setQuestion("");
      void send({ question: initialQuestion });
    }
  });
  useEffect(() => {
    if (loaded) sendFirstQuestion();
  }, [loaded]);
  const turnCount = chat?.turns.length;
  const fixedTitle = scope === "career" && chat && !chat.archived ? singleCareerChats[chat.lane] : undefined;
  useEffect(() => {
    if (sending || turnCount) window.scrollTo(0, document.documentElement.scrollHeight);
  }, [sending, turnCount]);

  return (
    <section className="chat-page" aria-labelledby="chat-title">
      <header className="chat-heading">
        <div className="button-row spaced">
          <a href={back} className="back-link">
            back to {backLabel}
          </a>
          {(scope === "career" || scope === "studying") && (
            <a href="#memory" className="back-link">
              memory
            </a>
          )}
        </div>
        <div className="chat-title-row">
          <h1 id="chat-title">{fixedTitle || chat?.title || "chat"}</h1>
          {chat && (
            <ChatActions
              chat={fixedTitle ? { ...chat, title: fixedTitle } : chat}
              fixedTitle={Boolean(fixedTitle)}
              scope={scope}
              disabled={Boolean(sending)}
              onChanged={(updated) => {
                if (updated) setChat((current) => ({ ...current, ...updated }));
                else if (location.hash === `#chat/${scope}/${id}`) location.hash = back;
              }}
            />
          )}
        </div>
      </header>
      <div className="chat-body">
        {!chat && !error && (
          <p className="muted" role="status">
            opening chat…
          </p>
        )}
        <div className="messages" role="log" aria-label="conversation">
          {chat?.turns.map((turn, index) => (
            <div className="turn" key={index}>
              <Reply text={turn.question} user />
              <Reply text={turn.answer} sources={turn.sources} question={turn.question} />
            </div>
          ))}
          {sending && <Reply text={sending} user />}
        </div>
      </div>
      <div className="chat-dock">
        <ErrorMessage message={error} />
        {(sending || notice) && (
          <p className="status" role="status">
            {sending ? "pearl is working on it…" : notice}
          </p>
        )}
        {memoryNote && <MemorySuggestion key={memoryNote} note={memoryNote} onDone={resolveMemory} />}
        {memoryStatus && (
          <p className="status" role="status">
            {memoryStatus}
          </p>
        )}
        {Boolean(chat?.archived) && (
          <p className="status">this is a previous chat. open the ongoing chat in career to continue.</p>
        )}
        {chat && !chat.archived && (
          <ChatComposer
            lane={chat.lane}
            research={research}
            tracker={tracker}
            pending={Boolean(sending)}
            question={question}
            setQuestion={setQuestion}
            onSend={(input) => {
              setQuestion("");
              void send(input);
            }}
          />
        )}
      </div>
    </section>
  );
}
