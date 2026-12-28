import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { trackerData } from "../src/tracker.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const toolsPath = join(root, "private", "showcase-tools");
const requireTool = createRequire(join(toolsPath, "package.json"));
process.env.PLAYWRIGHT_BROWSERS_PATH = join(toolsPath, "browsers");
const { chromium } = requireTool("playwright");
const ffmpeg = join(toolsPath, "node_modules", "@ffmpeg-installer", "win32-x64", "ffmpeg.exe");
const port = 8793;
const origin = `http://127.0.0.1:${port}`;
const viewport = { width: 1280, height: 720 };
const output = join(root, "showcase", "media");
const scratch = await mkdtemp(join(toolsPath, "recording-"));
await mkdir(output, { recursive: true });

const preview = spawn(process.execPath, ["scripts/preview.js"], {
  cwd: root,
  windowsHide: true,
  stdio: ["ignore", "pipe", "inherit"],
  env: { ...process.env, PORT: String(port), PEARL_PREVIEW_DB: join(scratch, "demo.sqlite") },
});
const ready = new Promise((resolve, reject) => {
  preview.stdout.once("data", (chunk) => {
    if (String(chunk).includes(origin)) resolve();
    else reject(new Error("The isolated preview did not start on the expected address."));
  });
  preview.once("exit", (code) => reject(new Error(`Preview exited with code ${code}.`)));
  preview.once("error", reject);
});

const button = (page, name) => page.getByRole("button", { name, exact: true });
const dialog = (page, name) => page.getByRole("dialog", { name, exact: true });
const lectureQuestion =
  "review lecture 2 on proof by induction. summarize it and give me a practice question.";
const interviewQuestion =
  "i got an interview at example studio. research the company and help me prepare for the product design internship interview.";
const employer = {
  company: "Example Studio",
  role: "Product Design Intern",
  domain: "example-studio.example",
};
const samples = {
  syllabus: [
    "discrete-math-syllabus.pdf",
    "discrete math · syllabus",
    ["week 1 · propositions and truth tables", "week 2 · proof by induction", "week 3 · graphs and trees"],
  ],
  lecture: [
    "lecture-02-induction.pdf",
    "lecture 02 · proof by induction",
    [
      "slide 1 · the base case. Check the first allowed value.",
      "slide 2 · the induction step. Assume P(k), and show P(k + 1).",
      "slide 3 · worked example. Prove 1 + 2 + … + n = n(n + 1)/2.",
    ],
  ],
  resume: [
    "sample-resume.pdf",
    "alex example · résumé",
    [
      "fictional candidate · product design student",
      "library wayfinding prototype · interviewed five visitors and revised the signage after usability tests.",
      "skills · interaction design, prototyping, usability testing",
    ],
  ],
};

async function printSamples(browser) {
  const page = await browser.newPage();
  try {
    const files = {};
    for (const [key, [name, title, paragraphs]] of Object.entries(samples)) {
      await page.setContent(`<h1>${title}</h1>${paragraphs.map((text) => `<p>${text}</p>`).join("")}`);
      files[key] = {
        name,
        mimeType: "application/pdf",
        buffer: await page.pdf({ format: "Letter", margin: { top: "1in", left: "1in" } }),
      };
    }
    return files;
  } finally {
    await page.context().close();
  }
}

async function createRecord(page, path, data) {
  const response = await page.request.post(`${origin}/api/${path}`, { data, headers: { Origin: origin } });
  assert.equal(response.status(), 201, await response.text());
  return response.json();
}

async function showReply(page, scope, question, response, research) {
  const match = new RegExp(`${origin.replaceAll(".", "\\.")}/api/workspaces/${scope}/chats/[^/]+$`);
  await page.route(match, async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const request = route.request().postDataJSON();
    assert.equal(request.question, question);
    if (research) assert.deepEqual(request.research, research);
    await pause(650);
    await route.fulfill({ json: { sources: [], ...response } });
  });
}

async function sendQuestion(page, question) {
  await type(page.getByRole("textbox", { name: "message pearl" }), question);
  await pause(900);
  await button(page, "send").click();
  await page.getByRole("article", { name: "pearl" }).waitFor();
}

async function caption(page, text) {
  await page.evaluate((message) => {
    let note = document.querySelector("#demo-caption");
    if (!note) {
      note = document.createElement("div");
      note.id = "demo-caption";
      note.style.cssText =
        "position:fixed;z-index:25;top:29px;left:50%;transform:translateX(-50%);" +
        "border-radius:100px;background:#f3dce9;color:#402234;padding:5px 14px;" +
        "font-size:15px;font-weight:650;pointer-events:none;white-space:nowrap";
      document.body.append(note);
    }
    note.textContent = `sample demo · ${message}`;
  }, text);
}

async function type(field, value) {
  await field.click();
  await field.pressSequentially(value, { delay: 28 });
}

async function picture(page, name) {
  await page.screenshot({ path: join(output, `${name}.jpg`), type: "jpeg", quality: 87 });
}

async function coursework(page, files) {
  const folder = await createRecord(page, "subject-folders", { name: "spring semester" });
  for (const name of ["algorithms", "linear algebra"]) {
    await createRecord(page, "subjects", { name, folderId: folder.id });
  }
  await showReply(page, "course-[^/]+", lectureQuestion, {
    title: "lecture 02 review",
    reply:
      "in lecture 02, the base case verifies the first value. the induction step assumes the claim at k and proves it at k + 1. in the lecture example, add k + 1 to both sides of the sum formula to get (k + 1)(k + 2)/2.\n\ntry it: prove the sum of the first n odd numbers is n². which term do you add in the induction step?",
  });
  await page.goto(`${origin}/#coursework`);
  const subjects = page.getByRole("navigation", { name: "subjects" });
  await subjects.getByText("spring semester", { exact: true }).waitFor();
  await subjects.getByRole("link", { name: "linear algebra", exact: true }).waitFor();
  await caption(page, "add a class to an existing term folder");
  await pause(2000);
  await button(page, "create a new subject").click();
  const form = dialog(page, "create a new subject");
  await type(form.getByLabel("subject name"), "discrete math");
  await form.locator('select[name="folderId"]').selectOption(folder.id);
  await form.locator('input[type="file"]').setInputFiles([files.syllabus, files.lecture]);
  await form.getByText("2 files selected", { exact: true }).waitFor();
  await pause(2100);
  await button(form, "create subject").click();
  await page.getByRole("heading", { name: "discrete math", exact: true }).waitFor();
  await subjects.locator("details").getByRole("link", { name: "discrete math", exact: true }).waitFor();
  await caption(page, "keep the class files and chats together");
  await picture(page, "coursework");
  await pause(2100);
  await button(page, "manage files").click();
  const uploads = dialog(page, "subject files");
  await uploads.getByText(files.syllabus.name, { exact: true }).waitFor();
  await uploads.getByText(files.lecture.name, { exact: true }).waitFor();
  await pause(3300);
  await button(uploads, "close").click();
  await caption(page, "review the lecture in a class chat");
  await button(page, "new chat").click();
  await sendQuestion(page, lectureQuestion);
  await caption(page, "scripted reply · recap and practice question");
  await pause(6500);
}

async function scheduling(page) {
  await page.goto(`${origin}/#scheduling`);
  await caption(page, "plan in plain language");
  await pause(1300);
  await type(page.getByLabel("tell pearl what to plan"), "schedule a study session tomorrow at 3 pm");
  await pause(1100);
  await button(page, "draft schedule").click();
  await caption(page, "review the suggested date and time");
  await pause(2200);
  await button(page, "review").click();
  const form = dialog(page, "review event draft");
  await form.locator('select[name="remindMinutes"]').selectOption("15");
  await caption(page, "set a reminder and save the event");
  await pause(2300);
  await button(form, "save event").click();
  await page.getByText("reminder at 2:45 pm", { exact: true }).scrollIntoViewIfNeeded();
  await caption(page, "open any event card to make changes");
  await picture(page, "scheduling");
  await pause(3200);
  await button(page, "edit a study session").click();
  await dialog(page, "edit event").waitFor();
  await pause(2400);
}

async function chooseVisibleOption(page, select, optionName) {
  await select.click();
  await page.locator("select:open").waitFor();
  await pause(1950);
  await select.getByRole("option", { name: optionName, exact: true }).click();
}

async function career(page, sampleFiles) {
  const rows = [
    ["Company", "Role", "Status"],
    [employer.company, employer.role, "Applied"],
    ["Sample Workshop", "UX Research Intern", "Applied"],
    ["Placeholder Lab", "Design Fellow", "To Apply"],
  ];
  await page.route(`${origin}/api/status`, async (route) => {
    const response = await route.fetch();
    const status = await response.json();
    await route.fulfill({ json: { ...status, research: true, google: { ...status.google, tracker: true } } });
  });
  await page.route(`${origin}/api/google/tracker`, async (route) => {
    const tracker = trackerData(rows);
    if (route.request().method() === "PUT") {
      const update = route.request().postDataJSON();
      const listing = tracker.listings.find((item) => item.identity === update.identity);
      rows[listing.row - 1][2] = update.status;
      await route.fulfill({ json: { updated: true } });
    } else await route.fulfill({ json: tracker });
  });
  await showReply(
    page,
    "career",
    interviewQuestion,
    {
      title: "example studio interview prep",
      reply:
        "in this sample, example studio designs navigation tools for public spaces. your library wayfinding project is a good starting point. explain one problem visitors reported and how a usability test changed your signage.\n\npractice question: tell me about a design decision you revised after feedback.\n\nask the team: how do you test accessibility when you redesign a public space?",
      sources: [
        { title: "example studio · sample company background", url: "https://example-studio.example/about" },
      ],
    },
    employer,
  );
  await page.goto(`${origin}/#career`);
  await caption(page, "upload a résumé to shared files");
  await page.getByText("interview rate", { exact: true }).waitFor();
  await pause(1300);
  await page.locator('input[type="file"]:not([disabled])').setInputFiles(sampleFiles.resume);
  await page.getByText("1 file added.", { exact: true }).waitFor();
  await button(page, "manage files").click();
  const files = dialog(page, "shared files");
  await files.getByText(sampleFiles.resume.name, { exact: true }).waitFor();
  await pause(2600);
  await button(files, "close").click();
  await caption(page, "record an interview invitation");
  await button(page, "update status").click();
  const form = dialog(page, "update application status");
  // Draw the native dropdowns in Chromium's page so the video captures their options.
  await page.evaluate(
    (css) => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets.push(sheet);
    },
    `
    dialog select, dialog select::picker(select) { appearance: base-select; }
    dialog select::picker(select) { background: #fff8fc; color: #402234; border: 1px solid #dfb5ce; border-radius: 12px; }
    dialog option { padding: 7px 12px; }
    dialog option:hover { background: #f3dce9; }
  `,
  );
  await chooseVisibleOption(
    page,
    form.getByRole("combobox", { name: /^listing/ }),
    `${employer.company} · ${employer.role}`,
  );
  await chooseVisibleOption(page, form.locator('select[name="status"]'), "Interviewing");
  await pause(2100);
  await button(form, "save to google sheets").click();
  await page.getByText("50%", { exact: true }).waitFor();
  await caption(page, "see the latest interview rate at a glance");
  await picture(page, "career");
  await pause(3000);
  await caption(page, "start an application chat for interview prep");
  await button(page, "new applications chat").click();
  await page.getByRole("textbox", { name: "message pearl" }).waitFor();
  await page.getByText("listing and employer research", { exact: true }).click();
  await page.getByRole("checkbox", { name: /research the employer/ }).check();
  await page.getByLabel("public company name").fill(employer.company);
  await page.getByLabel("public role title").fill(employer.role);
  await page.getByLabel("official company domain").fill(employer.domain);
  await caption(page, "request employer research alongside interview prep");
  await pause(2800);
  await sendQuestion(page, interviewQuestion);
  await page.getByText("listing and employer research", { exact: true }).click();
  await page.evaluate(() => scrollTo(0, 0));
  await caption(page, "scripted reply · company background and practice questions");
  await page.getByRole("link", { name: "example studio · sample company background" }).waitFor();
  await pause(7200);
}

async function record(browser, name, walkthrough, samples) {
  const context = await browser.newContext({
    viewport,
    reducedMotion: "reduce",
    recordVideo: { dir: scratch, size: viewport },
  });
  // Keep every recording request on the isolated preview origin.
  await context.route("**/*", (route) =>
    new URL(route.request().url()).origin === origin ? route.continue() : route.abort(),
  );
  await context.addInitScript(() =>
    addEventListener(
      "pointerdown",
      (event) => {
        const ring = document.createElement("div");
        ring.style.cssText =
          `position:fixed;pointer-events:none;z-index:30;left:${event.clientX}px;top:${event.clientY}px;` +
          "width:32px;height:32px;border:2px solid #9a4267;border-radius:50%;";
        (event.target.closest("dialog[open]") ?? document.body).append(ring);
        ring.animate(
          [
            { transform: "translate(-50%,-50%) scale(.5)", opacity: 1 },
            { transform: "translate(-50%,-50%) scale(1.3)", opacity: 0 },
          ],
          520,
        ).onfinish = () => ring.remove();
      },
      { passive: true },
    ),
  );
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const recording = page.video();
  try {
    await walkthrough(page, samples);
  } finally {
    await context.close();
  }
  execFileSync(ffmpeg, [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-ss",
    "0.35",
    "-i",
    await recording.path(),
    "-an",
    "-c:v",
    "libx264",
    "-crf",
    "20",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    join(output, `${name}.mp4`),
  ]);
  console.log(`recorded ${name}`);
}

let browser;
try {
  await ready;
  browser = await chromium.launch({ channel: "chrome", slowMo: 135 });
  const files = await printSamples(browser);
  const results = await Promise.allSettled(
    Object.entries({ coursework, scheduling, career })
      .filter(([name]) => !process.argv[2] || process.argv.slice(2).includes(name))
      .map(([name, walkthrough]) => record(browser, name, walkthrough, files)),
  );
  const failures = results.filter((result) => result.status === "rejected").map((result) => result.reason);
  if (failures.length) throw new AggregateError(failures, "Could not record every selected walkthrough.");
} finally {
  await browser?.close();
  const ended = new Promise((resolve) => {
    if (preview.exitCode !== null || preview.signalCode !== null) resolve();
    else preview.once("close", resolve);
  });
  preview.kill();
  await ended;
  await rm(scratch, { recursive: true, force: true });
}
