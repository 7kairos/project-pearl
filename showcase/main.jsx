import "@fontsource-variable/dm-sans";
import "../ui/styles.css";
import "./styles.css";
import logo from "../ui/assets/pearl-logo.png";
import { AmbientGlow, PointerCircle, Wordmark } from "../ui/motion.jsx";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

const ownerUrl = import.meta.env.VITE_PEARL_OWNER_URL;
const demoMedia = import.meta.glob("./media/*.{jpg,mp4}", { eager: true, query: "?url", import: "default" });
const examplePrompts = [
  "help me review for an upcoming exam",
  "add my project meeting on friday at 2 pm",
  "review my résumé and help me prepare for an interview",
  "turn these lecture slides into a study guide",
  "where does my induction proof go wrong?",
  "find two product design internships i could apply for",
  "fit three study sessions around my classes this week",
  "draft a cover letter for this internship",
  "can you spot the bug in my sorting code?",
  "remind me to submit my lab report tomorrow at 6 pm",
];
const demos = {
  coursework: {
    description: "keep notes, files, and study chats together for each class.",
    steps: [
      "add discrete math to a term folder that already contains two classes.",
      "upload a sample syllabus and lecture slides, then check both in subject files.",
      "start a chat and ask pearl to review the lecture on proof by induction.",
    ],
  },
  scheduling: {
    description: "turn a sentence into a calendar event with a reminder.",
    steps: [
      "ask pearl to schedule a study session tomorrow at 3 pm.",
      "review the proposed date and time, set a reminder, and save the event.",
      "open the event from its calendar card to make edits.",
    ],
  },
  career: {
    description: "organize internship applications and keep career materials in one place.",
    steps: [
      "upload a sample résumé to shared files.",
      "select the product design internship at example studio from the listing dropdown and change its status to interviewing.",
      "start an applications chat, request company background research, and prepare for the interview.",
    ],
  },
};
const demoNames = Object.keys(demos);
const pages = [...demoNames, "about"];
function currentPage() {
  const route = location.hash.slice(1);
  return pages.includes(route) ? route : "home";
}

function ExampleComposer() {
  const [text, setText] = useState("");

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    let timer;
    let index = 0;
    let length = 0;
    let deleting = false;

    function tick() {
      const prompt = examplePrompts[index];
      length += deleting ? -1 : 1;
      setText(prompt.slice(0, length));

      if (length === prompt.length) {
        deleting = true;
        timer = setTimeout(tick, 2700);
      } else if (length === 0) {
        deleting = false;
        index = (index + 1) % examplePrompts.length;
        timer = setTimeout(tick, 450);
      } else {
        timer = setTimeout(tick, deleting ? 24 : 42);
      }
    }

    function reset() {
      clearTimeout(timer);
      index = length = 0;
      deleting = false;
      setText(motion.matches ? examplePrompts[0] : "");
      if (!motion.matches) timer = setTimeout(tick, 350);
    }

    reset();
    motion.addEventListener("change", reset);
    return () => {
      clearTimeout(timer);
      motion.removeEventListener("change", reset);
    };
  }, []);

  return (
    <>
      <p className="sr-only">example chat prompt: {examplePrompts[0]}</p>
      <div className="home-composer glass showcase-composer" aria-hidden="true">
        <p className="showcase-prompt">
          {text}
          <span className="showcase-caret" />
        </p>
        <span className="send-button showcase-send">send</span>
      </div>
    </>
  );
}

function DemoPage({ name }) {
  const { description, steps } = demos[name];
  const player = useRef(null);
  const [started, setStarted] = useState(false);
  const [videoError, setVideoError] = useState(false);
  return (
    <section className="demo-page" aria-labelledby="demo-title">
      <h1 id="demo-title">{name}</h1>
      <p className="demo-description">{description}</p>
      <figure className="demo-film">
        <div className="demo-player">
          <video
            ref={player}
            controls
            playsInline
            preload="metadata"
            poster={demoMedia[`./media/${name}.jpg`]}
            src={demoMedia[`./media/${name}.mp4`]}
            aria-label={`${name} demo`}
            aria-describedby="demo-caption"
            onPlay={() => setStarted(true)}
            onError={() => setVideoError(true)}
          />
          {!started && !videoError && (
            <button
              className="primary play-demo"
              type="button"
              onClick={() => {
                player.current
                  .play()
                  .then(() => player.current?.focus())
                  .catch(() => {});
              }}
            >
              play demo
            </button>
          )}
        </div>
        <figcaption id="demo-caption">
          {name === "scheduling"
            ? "silent walkthrough with sample data"
            : "silent walkthrough with sample data and scripted replies"}
        </figcaption>
        {videoError && <p role="status">the video couldn’t load. you can read the walkthrough below.</p>}
      </figure>
      <details className="demo-walkthrough">
        <summary>read the walkthrough</summary>
        <ol>
          {steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </details>
      <nav className="demo-links" aria-label="other demos">
        {demoNames
          .filter((page) => page !== name)
          .map((page) => (
            <a key={page} href={`#${page}`}>
              {page}
            </a>
          ))}
      </nav>
    </section>
  );
}

function App() {
  const [page, setPage] = useState(currentPage);
  const drawer = useRef(null);
  const menuButton = useRef(null);
  const restoreMenuFocus = useRef(true);

  useEffect(() => {
    function changePage() {
      if (drawer.current.open) {
        restoreMenuFocus.current = false;
        drawer.current.close();
      }
      setPage(currentPage());
    }
    addEventListener("hashchange", changePage);
    return () => removeEventListener("hashchange", changePage);
  }, []);

  useEffect(() => {
    document.title = page === "home" ? "pearl · showcase" : `${page} · pearl`;
    window.scrollTo(0, 0);
    document.querySelector("#showcase-main").focus({ preventScroll: true });
  }, [page]);

  return (
    <div className="showcase">
      <PointerCircle />
      {page === "home" && <AmbientGlow />}
      <header className="topbar showcase-bar">
        <a href="#home" className="brand" aria-label="pearl home">
          <img src={logo} alt="" width="42" height="42" />
        </a>
        <div className="showcase-actions">
          {ownerUrl?.startsWith("https://") && (
            <a className="menu-button sign-in-link" href={ownerUrl}>
              sign-in
            </a>
          )}
          <button
            ref={menuButton}
            className="menu-button"
            type="button"
            aria-haspopup="dialog"
            aria-controls="showcase-menu"
            onClick={() => drawer.current.showModal()}
          >
            menu
          </button>
        </div>
      </header>
      <dialog
        id="showcase-menu"
        className="showcase-drawer"
        ref={drawer}
        aria-labelledby="showcase-menu-title"
        onClose={() => {
          if (restoreMenuFocus.current) menuButton.current.focus();
          restoreMenuFocus.current = true;
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) drawer.current.close();
        }}
      >
        <div className="drawer-content">
          <div className="menu-top">
            <button type="button" className="plain" autoFocus onClick={() => drawer.current.close()}>
              close
            </button>
          </div>
          <h2 id="showcase-menu-title">what can i help you with today?</h2>
          <nav aria-label="main navigation">
            {pages.map((name) => (
              <a
                key={name}
                href={`#${name}`}
                aria-current={name === page ? "page" : undefined}
                onClick={() => {
                  if (name === page) drawer.current.close();
                }}
              >
                {name}
              </a>
            ))}
          </nav>
        </div>
      </dialog>
      <main id="showcase-main" tabIndex={-1} key={page} className="route-enter">
        {page === "home" ? (
          <section className="home showcase-home" aria-labelledby="hello">
            <div className="hero">
              <Wordmark />
              <ExampleComposer />
            </div>
          </section>
        ) : page === "about" ? (
          <section className="demo-page about" aria-labelledby="about-title">
            <h1 id="about-title">about</h1>
            <p className="demo-description">
              pearl is a personal assistant for studying, planning, and internship applications. this showcase
              lets you see how it works with sample data.
            </p>
          </section>
        ) : (
          <DemoPage name={page} />
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
