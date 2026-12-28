import "@fontsource-variable/dm-sans";
import pearlLogo from "./assets/pearl-logo.png";
import "./styles.css";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { api } from "./api.js";
import { AmbientGlow, PointerCircle, Wordmark } from "./motion.jsx";
import { ErrorMessage } from "./shared.jsx";
import { subjectSegment } from "./subject-links.js";

const Workspaces = lazy(() => import("./workspaces.jsx"));
const ChatPage = lazy(() => import("./chat.jsx"));
const Calendar = lazy(() => import("./calendar.jsx"));
const Records = lazy(() => import("./records.jsx"));
const Briefings = lazy(() => import("./briefings.jsx"));
const PersonalMemory = lazy(() => import("./personal-memory.jsx"));
const sections = ["coursework", "scheduling", "career", "about"];
const routes = new Set([...sections, "chats", "records", "briefings", "memory"]);
const currentRoute = () => {
  const [page, scope, id, extra] = location.hash.slice(1).split("/");
  const isCourse = /^course-[\da-f-]{36}$/i.test(scope ?? "");
  if (page === "coursework" && scope && id === undefined)
    return { page, scope: subjectSegment(scope) ?? scope };
  if (page === "chat" && !scope) return { page: "chats" };
  if (
    page === "chat" &&
    (scope === "career" || scope === "studying" || isCourse) &&
    /^[\da-f-]{36}$/i.test(id ?? "") &&
    !extra
  ) {
    return { page, scope, id };
  }
  return { page: routes.has(page) && !scope ? page : "home" };
};

function Home({ onAsk }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event) {
    event.preventDefault();
    const question = new FormData(event.currentTarget).get("question").trim();
    if (!question || busy) return;
    const from = location.hash;
    setBusy(true);
    setError("");
    try {
      const chat = await api("workspaces/studying/chats", "POST", {});
      if (location.hash === from) onAsk(chat.id, question);
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="home" aria-labelledby="hello">
      <div className="hero">
        <Wordmark />
        <form className="home-composer glass" onSubmit={submit}>
          <label className="sr-only" htmlFor="home-question">
            ask a question
          </label>
          <input
            id="home-question"
            name="question"
            placeholder="ask a question..."
            required
            maxLength={6000}
            autoComplete="off"
          />
          <button className="send-button" disabled={busy}>
            {busy ? "opening…" : "send"}
          </button>
        </form>
        <ErrorMessage message={error} />
        <div className="home-history-links">
          <a href="#chats" className="home-history">
            chat history
          </a>
          <a href="#memory" className="home-history">
            memory
          </a>
        </div>
      </div>
    </section>
  );
}

function Reminders() {
  const seen = useRef(new Set());
  const [notice, setNotice] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const reminders = await api("calendar/reminders", "GET", undefined, controller.signal);
        const reminder = reminders.find(
          (item) =>
            Date.now() - Date.parse(item.remindAt) < 15 * 60_000 &&
            !seen.current.has(item.id + item.remindAt),
        );
        if (!reminder) return;
        seen.current.add(reminder.id + reminder.remindAt);
        setNotice({ title: reminder.title, time: reminder.startAt });
        if (reminder.weatherCity) {
          const forecast = await api(`calendar/${reminder.id}/weather`, "GET", undefined, controller.signal);
          if (forecast)
            setNotice((current) => (current?.time === reminder.startAt ? { ...current, forecast } : current));
        }
      } catch {
        /* The next poll can recover an unavailable server. */
      }
    }
    check();
    const timer = setInterval(check, 60_000);
    return () => {
      clearInterval(timer);
      controller.abort();
    };
  }, []);
  if (!notice) return null;
  return (
    <div className="reminder-toast glass" role="status">
      <div>
        <p>
          reminder: {notice.title} at{" "}
          {new Date(notice.time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase()}
        </p>
        {notice.forecast && (
          <p className="muted">
            {notice.forecast.condition}, {notice.forecast.temp} °c. {notice.forecast.advice}
          </p>
        )}
      </div>
      <button className="plain" type="button" onClick={() => setNotice(null)}>
        dismiss
      </button>
    </div>
  );
}

function SideMenu({ open, page, onClose }) {
  const ref = useRef(null);
  const closeButton = useRef(null);
  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    function keydown(event) {
      if (event.key === "Escape") onClose();
      if (event.key === "Tab") {
        const links = [...ref.current.querySelectorAll("button, a")];
        const first = links[0];
        const last = links.at(-1);
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        }
        if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener("keydown", keydown);
    return () => document.removeEventListener("keydown", keydown);
  }, [open, onClose]);
  return (
    <>
      <div className="menu-scrim" aria-hidden="true" onClick={onClose} />
      <aside
        id="menu-panel"
        ref={ref}
        className="side-menu"
        role="dialog"
        aria-modal={open || undefined}
        aria-labelledby="menu-heading"
        inert={!open}
      >
        <div className="menu-top">
          <button className="plain" type="button" ref={closeButton} onClick={onClose}>
            close
          </button>
        </div>
        <h2 id="menu-heading">what can i help you with today?</h2>
        <nav aria-label="main navigation">
          {sections.map((section) => (
            <a
              key={section}
              href={`#${section}`}
              aria-current={page === section ? "page" : undefined}
              onClick={(event) => {
                if (event.altKey || event.shiftKey || event.ctrlKey || event.metaKey) return;
                event.preventDefault();
                location.hash = section;
                onClose();
              }}
            >
              {section}
            </a>
          ))}
        </nav>
      </aside>
    </>
  );
}

function LocalChatGPT({ status, onChange }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function connect() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { authorizationUrl } = await api("local/chatgpt/connect", "POST", {});
      location.assign(authorizationUrl);
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }

  async function disconnect() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      onChange(await api("local/chatgpt/disconnect", "POST"));
    } catch (problem) {
      setError(problem.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="local-plan glass" aria-label="local pearl chatgpt plan">
      {status.connected ? (
        <>
          <p>{status.email ? `chatgpt plan · ${status.email}` : "chatgpt plan connected"}</p>
          <div className="button-row">
            <a href="https://chatgpt.com/settings/usage" target="_blank" rel="noreferrer">
              manage usage
            </a>
            <button className="plain" type="button" disabled={busy} onClick={disconnect}>
              sign out of chatgpt
            </button>
          </div>
        </>
      ) : (
        <>
          <p>local pearl · use your chatgpt plan for replies and planning</p>
          <button className="outline" type="button" disabled={busy} onClick={connect}>
            Continue with ChatGPT
          </button>
        </>
      )}
      {status.notice && (
        <p className="status" role="status">
          {status.notice}
        </p>
      )}
      <ErrorMessage message={error} />
    </section>
  );
}

function App() {
  const [{ page, scope, id }, setRoute] = useState(currentRoute);
  const [starter, setStarter] = useState(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [info, setInfo] = useState({});
  const menuButton = useRef(null);
  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    requestAnimationFrame(() => menuButton.current?.focus());
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    api("status", "GET", undefined, controller.signal)
      .then(setInfo)
      .catch(() => {});
    function navigate() {
      const next = currentRoute();
      setRoute(next);
      setStarter((current) => (current?.id === next.id ? current : null));
      window.scrollTo(0, 0);
    }
    window.addEventListener("hashchange", navigate);
    return () => {
      window.removeEventListener("hashchange", navigate);
      controller.abort();
    };
  }, []);
  useEffect(() => {
    const title = page === "chats" ? "chat history" : page;
    document.title = page === "home" ? "pearl" : `${title} · pearl`;
  }, [page]);

  let content;
  if (page === "home")
    content = (
      <Home
        onAsk={(chatId, question) => {
          setStarter({ id: chatId, question });
          location.hash = `chat/studying/${chatId}`;
        }}
      />
    );
  if (page === "coursework" || page === "career" || page === "chats")
    content = <Workspaces area={page} selectedScope={scope} tracker={Boolean(info.google?.tracker)} />;
  if (page === "chat")
    content = (
      <ChatPage
        scope={scope}
        id={id}
        research={Boolean(info.research)}
        tracker={scope === "career" && Boolean(info.google?.tracker)}
        initialQuestion={starter?.id === id ? starter.question : ""}
      />
    );
  if (page === "scheduling") content = <Calendar info={info} />;
  if (page === "records") content = <Records />;
  if (page === "briefings") content = <Briefings />;
  if (page === "memory") content = <PersonalMemory />;
  if (page === "about")
    content = (
      <section className="page">
        <div className="page-title">
          <h1>about</h1>
        </div>
        <p className="muted">a work in progress.</p>
      </section>
    );

  return (
    <>
      {page === "home" && <AmbientGlow />}
      <div className="shell" data-menu-open={menuOpen}>
        <div className="page-frame" inert={menuOpen}>
          <header className="topbar">
            <a className="brand" href="#home" aria-label="pearl home">
              <img src={pearlLogo} alt="" width="42" height="42" />
            </a>
            <button
              className="menu-button"
              ref={menuButton}
              type="button"
              aria-controls="menu-panel"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen(true)}
            >
              menu
            </button>
          </header>
          {info.localChatGPT && (
            <LocalChatGPT
              status={info.localChatGPT}
              onChange={(localChatGPT) => setInfo((current) => ({ ...current, localChatGPT }))}
            />
          )}
          <main key={id ?? page} className="route-enter" data-route={page}>
            <Suspense
              fallback={
                <p className="page muted" role="status">
                  opening {page}…
                </p>
              }
            >
              {content}
            </Suspense>
          </main>
          <Reminders />
        </div>
        <SideMenu
          open={menuOpen}
          page={page === "chat" ? (scope.startsWith("course-") ? "coursework" : scope) : page}
          onClose={closeMenu}
        />
      </div>
      <PointerCircle />
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
