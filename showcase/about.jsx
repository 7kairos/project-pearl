const repositoryUrl = "https://github.com/7kairos/project-pearl";

const features = [
  {
    title: "coursework",
    demo: "coursework",
    description:
      "group classes into folders, upload syllabi and lecture notes, and use a class chat to review material, build study guides, or practice for exams. each subject has its own files and conversations, with support for searchable pdfs, text, markdown, and csv.",
  },
  {
    title: "scheduling",
    demo: "scheduling",
    description:
      "describe an event in plain language, review drafts, and edit or delete calendar events. pearl supports reminders, weather notes for events with a city, and syncing with a connected google calendar.",
  },
  {
    title: "career",
    demo: "career",
    description:
      "use separate spaces for applications, job search, and career advice with one shared résumé library. draft cover letters, prepare for interviews, and use a connected google sheets tracker to add listings, update statuses, and see application totals and interview rates.",
  },
  {
    title: "chats and memory",
    description:
      "revisit, rename, pin, or delete chats. pearl can suggest saving a useful detail, and approved notes can be edited or removed later.",
  },
  {
    title: "records and briefings",
    description:
      "import task and opportunity records and preview a briefing with upcoming deadlines and priorities. scheduled briefings and email reminders require separate setup.",
  },
];

const stack = [
  ["interface", "react, vite, and canvas for the animated landing page"],
  ["hosting and storage", "cloudflare workers, cloudflare access, and d1, with sqlite for local development"],
  [
    "ai and search",
    "gpt-oss 120b on workers ai, with optional brave search for public job leads and cover-letter research",
  ],
  ["integrations", "google calendar, google sheets, and open-meteo for event forecasts"],
];

export function AboutPage() {
  return (
    <article className="demo-page about" aria-labelledby="about-title">
      <header className="about-header">
        <div>
          <h1 id="about-title">about pearl</h1>
          <p className="demo-description">
            pearl is a personal assistant for university coursework, scheduling, and internship applications.
          </p>
        </div>
        <a className="about-repository" href={repositoryUrl}>
          view the repository on github
        </a>
      </header>

      <section className="about-section" aria-labelledby="about-features">
        <h2 id="about-features">what pearl does</h2>
        <ul className="about-features">
          {features.map(({ title, demo, description }) => (
            <li key={title}>
              <h3>{demo ? <a href={`#${demo}`}>{title}</a> : title}</h3>
              <p>{description}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="about-section" aria-labelledby="about-workflow">
        <h2 id="about-workflow">how it works</h2>
        <div className="about-workflow">
          <div>
            <h3>public showcase</h3>
            <p>
              the homepage types example prompts. the coursework, scheduling, and career videos show the app
              using fictional data and scripted replies. this site serves static pages and video files.
            </p>
          </div>
          <div>
            <h3>private workspace</h3>
            <p>
              cloudflare access protects the app. for a chat reply, pearl sends the model the recent
              conversation and relevant excerpts from that workspace. pearl includes relevant tracker rows
              only when the user opts in for that reply.
            </p>
          </div>
        </div>
      </section>

      <section className="about-section" aria-labelledby="about-stack">
        <h2 id="about-stack">technology</h2>
        <dl className="about-stack">
          {stack.map(([term, description]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{description}</dd>
            </div>
          ))}
        </dl>
      </section>
    </article>
  );
}
