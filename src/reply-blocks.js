const drafts = new Set(["cover-letter", "application-answer", "draft"]);

export function isCoverLetterRequest(question) {
  return /\bcover[- ]letters?\b/i.test(question);
}

export function replyBlocks(text, { coverLetter = false } = {}) {
  const blocks = [];
  let start = 0;
  let opening;
  for (const match of text.matchAll(/^ {0,3}(`{3,}|~{3,})([^\r\n]*)\r?$/gm)) {
    const [, fence, info] = match;
    if (!opening) {
      opening = {
        fence,
        label: info.trim().split(/\s+/)[0].toLowerCase(),
        index: match.index,
        bodyStart: match.index + match[0].length + 1,
      };
      continue;
    }
    if (info.trim() || fence[0] !== opening.fence[0] || fence.length < opening.fence.length) continue;
    const prose = text.slice(start, opening.index).trim();
    const body = text.slice(opening.bodyStart, match.index).replace(/\r?\n$/, "");
    if (prose) blocks.push({ kind: "prose", text: prose });
    if (body.trim())
      blocks.push({ kind: drafts.has(opening.label) ? "draft" : "code", label: opening.label, text: body });
    start = match.index + match[0].length;
    opening = undefined;
  }
  const rest = text.slice(start).trim();
  if (rest) blocks.push({ kind: "prose", text: rest });

  if (coverLetter && blocks.length === 1 && blocks[0].kind === "prose") {
    // Recognize older letters only when a greeting and sign-off bound the copyable text.
    const letter = rest.match(
      /^Dear [^\n]+\n[\s\S]*?^(?:Sincerely|Best regards|Kind regards|Respectfully),[ \t]*\r?\n[^\r\n]+/im,
    );
    if (letter)
      return [
        { kind: "prose", text: rest.slice(0, letter.index).trim() },
        { kind: "draft", label: "cover-letter", text: letter[0] },
        { kind: "prose", text: rest.slice(letter.index + letter[0].length).trim() },
      ].filter((block) => block.text);
  }
  return blocks;
}
