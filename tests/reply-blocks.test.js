import test from "node:test";
import assert from "node:assert/strict";
import { replyBlocks } from "../src/reply-blocks.js";

test("copyable letters and code exclude commentary and preserve the original content", () => {
  const reply = [
    "here is your letter",
    "```cover-letter",
    "Dear hiring team,",
    "",
    "I am applying.",
    "```",
    "sources are below",
    "````js",
    "  const fence = '```';",
    "```",
    "````",
    "done",
  ].join("\n");
  assert.deepEqual(replyBlocks(reply), [
    { kind: "prose", text: "here is your letter" },
    { kind: "draft", label: "cover-letter", text: "Dear hiring team,\n\nI am applying." },
    { kind: "prose", text: "sources are below" },
    { kind: "code", label: "js", text: "  const fence = '```';\n```" },
    { kind: "prose", text: "done" },
  ]);
});

test("legacy letters are copyable only when the letter has clear boundaries", () => {
  const letter = "Dear hiring team,\n\nI am applying.\n\nSincerely,\nTaylor";
  assert.deepEqual(replyBlocks(`the draft follows\n\n${letter}\n\nresearch notes`, { coverLetter: true }), [
    { kind: "prose", text: "the draft follows" },
    { kind: "draft", label: "cover-letter", text: letter },
    { kind: "prose", text: "research notes" },
  ]);
  const partial = "```cover-letter\nDear hiring team,";
  assert.deepEqual(replyBlocks(partial, { coverLetter: true }), [{ kind: "prose", text: partial }]);
});
