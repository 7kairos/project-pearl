import { useEffect, useRef, useState } from "react";
import { webLink } from "./api.js";
import { isCoverLetterRequest, replyBlocks } from "../src/reply-blocks.js";

export function ErrorMessage({ message }) {
  return message ? (
    <p className="status error" role="alert">
      {message}
    </p>
  ) : null;
}

export function ExternalLink({ href, children }) {
  const url = webLink(href);
  return url ? (
    <a href={url} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  ) : (
    <span>{children}</span>
  );
}

export function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="section-title">
        <h2>{title}</h2>
        <button className="plain" type="button" onClick={onClose}>
          close
        </button>
      </div>
      {children}
    </dialog>
  );
}

const blockTitles = {
  "cover-letter": "cover letter",
  "application-answer": "application answer",
  draft: "draft",
};

function CopyBlock({ block }) {
  const [feedback, setFeedback] = useState("");
  const isCode = block.kind === "code";
  const title = isCode ? block.label || "code" : blockTitles[block.label];
  async function copy() {
    try {
      await navigator.clipboard.writeText(block.text);
      setFeedback("copied");
    } catch {
      setFeedback("select text to copy");
    }
  }
  return (
    <section className="copy-block" aria-label={title}>
      <div className="copy-block-bar">
        <span>{title}</span>
        <button type="button" className="plain" onClick={copy} aria-label={`copy ${isCode ? "code" : title}`}>
          copy
        </button>
      </div>
      {isCode ? (
        <pre>
          <code>{block.text}</code>
        </pre>
      ) : (
        <div className="prose draft-text">{block.text}</div>
      )}
      {feedback && (
        <p className="copy-feedback" role="status">
          {feedback}
        </p>
      )}
    </section>
  );
}

export function Reply({ text, sources = [], user = false, question = "" }) {
  const blocks = user
    ? [{ kind: "prose", text }]
    : replyBlocks(text, { coverLetter: isCoverLetterRequest(question) });
  return (
    <article className={`message ${user ? "user" : ""}`} aria-label={user ? "you" : "pearl"}>
      {blocks.map((block, index) =>
        block.kind === "prose" ? (
          <p className="prose" key={index}>
            {block.text}
          </p>
        ) : (
          <CopyBlock block={block} key={index} />
        ),
      )}
      {sources.length > 0 && (
        <ul>
          {sources.map((source) => (
            <li key={source.url}>
              <ExternalLink href={source.url}>{source.title}</ExternalLink>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}
