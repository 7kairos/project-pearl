import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { openDatabase } from "../scripts/sqlite-d1.js";
import { createApp } from "../src/app.js";
import { addEvent, getEvent, normalizeEvent, sendDueReminders, updateEvent } from "../src/calendar.js";
import { interpretSchedule } from "../src/calendar-intake.js";
import { forecastFor } from "../src/weather.js";
import {
  addWorkspaceFile,
  createChat,
  createSubject,
  createSubjectFolder,
  deleteSubject,
  listSubjects,
  saveTurn,
  updateSubject,
  workspace,
} from "../src/workspaces.js";
import { readDocument } from "../src/documents.js";
import { subjectHref, subjectLinks, subjectSegment } from "../ui/subject-links.js";

const directory = new URL("../migrations/", import.meta.url);
const migrations = readdirSync(directory)
  .sort()
  .map((name) => ({
    name,
    sql: readFileSync(new URL(name, directory), "utf8"),
  }));
const baseUrl = "https://pearl.example.org";

test("coursework URLs use readable names and distinguish duplicate names from numbered classes", () => {
  const courses = [
    { id: "original", name: "Discrete Math & Computing" },
    { id: "other", name: "Discrete Math & Computing" },
    { id: "part-two", name: "Discrete Math & Computing 2" },
    { id: "lang", name: "日本語" },
  ];
  const [original, duplicate, numbered, language] = subjectLinks(courses);
  assert.equal(subjectHref(original), "#coursework/discrete-math-computing");
  assert.equal(subjectHref(duplicate), "#coursework/discrete-math-computing-3");
  assert.equal(subjectHref(numbered), "#coursework/discrete-math-computing-2");
  assert.equal(subjectSegment(subjectHref(language).split("/").at(-1)), "日本語");
  assert.equal(subjectSegment("bad%2froute"), null);
});

test("exact uploads are skipped in the same workspace and revised content is retained", async (t) => {
  const db = openDatabase(":memory:", migrations);
  t.after(() => db.close());
  const classA = await createSubject(db, "alice", { name: "class a" });
  const classB = await createSubject(db, "alice", { name: "class b" });
  const upload = (owner, scope, name, content) => addWorkspaceFile(db, owner, scope, name, content);
  const [saved, repeat] = await Promise.all([
    upload("alice", classA.id, "Lecture.pdf", "same notes"),
    upload("alice", classA.id, "lecture.pdf", "same notes"),
  ]);
  assert.equal(saved.id, repeat.id);
  assert.equal([saved, repeat].filter((item) => item.duplicate).length, 1);
  assert.equal((await upload("alice", classA.id, "Lecture.pdf", "revised notes")).duplicate, undefined);
  assert.equal((await upload("alice", classB.id, "Lecture.pdf", "same notes")).duplicate, undefined);
  assert.equal((await workspace(db, "alice", classA.id)).files.length, 2);
});

test("personal memory is intentional, shared across eligible chats, and scoped by owner", async (t) => {
  const DB = openDatabase(":memory:", migrations);
  t.after(() => DB.close());
  let context;
  const env = {
    DB,
    AI: {
      async run(_, { messages }) {
        const input = JSON.parse(messages.at(-1).content);
        if ("message" in input) return { response: { quote: null } };
        context = input;
        return { response: "sample reply" };
      },
    },
  };
  const app = createApp({
    authenticate: (req) => req.headers.get("X-Test-Owner"),
    policy: { workflows: { studying: "studying", career: "career", coursework: "coursework" } },
  });
  const call = (path, method = "GET", input, owner = "alice") =>
    app(
      new Request(baseUrl + "/api/" + path, {
        method,
        headers: { Origin: baseUrl, "X-Test-Owner": owner, "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      env,
    );
  const chat = await createChat(DB, "alice", "studying", {});
  const career = await createChat(DB, "alice", "career", { lane: "advice" });
  const course = await createSubject(DB, "alice", { name: "sample course" });
  const courseChat = await createChat(DB, "alice", course.id, {});
  const send = (scope, id, question) => call(`workspaces/${scope}/chats/${id}`, "POST", { question });
  await send("studying", chat.id, "I prefer quiet rooms.");
  assert.equal((await (await call("memory")).json()).length, 0);
  const saved = await send("studying", chat.id, "remember that i prefer hands-on examples");
  assert.match((await saved.json()).reply, /saved to your memory/);
  const [item] = await (await call("memory")).json();
  assert.equal((await (await call("memory", "GET", undefined, "bob")).json()).length, 0);
  assert.equal((await call(`memory/${item.id}`, "DELETE", undefined, "bob")).status, 404);
  await send("career", career.id, "how should i prepare?");
  assert.deepEqual(context.memory.personalNotes, ["i prefer hands-on examples"]);
  await send(course.id, courseChat.id, "how should i prepare?");
  assert.equal(context.memory.personalNotes, undefined);
  assert.equal((await call(`memory/${item.id}`, "PATCH", { note: "i prefer diagrams" })).status, 200);
  await send("career", career.id, "any tips?");
  assert.deepEqual(context.memory.personalNotes, ["i prefer diagrams"]);
  assert.equal((await call(`memory/${item.id}`, "DELETE")).status, 200);
  await send("career", career.id, "what examples help?");
  assert.equal(context.memory.personalNotes, undefined);
});

test("chat offers grounded memory suggestions and saves only after confirmation", async (t) => {
  const DB = openDatabase(":memory:", migrations);
  t.after(() => DB.close());
  let inspected = 0;
  let candidate = "I prefer practice problems with worked examples";
  const env = {
    DB,
    AI: {
      async run(_, { messages }) {
        const input = JSON.parse(messages.at(-1).content);
        if ("message" in input) {
          inspected++;
          assert.deepEqual(Object.keys(input), ["message", "savedNotes"]);
          return { response: JSON.stringify({ quote: candidate }) };
        }
        return { response: "sample reply" };
      },
    },
  };
  const app = createApp({
    authenticate: () => "alice",
    policy: {
      workflows: {
        studying: "studying",
        career: "career",
        coursework: "coursework",
      },
    },
  });
  const call = (path, method = "GET", body) =>
    app(
      new Request(`${baseUrl}/api/${path}`, {
        method,
        headers: { Origin: baseUrl, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      env,
    ).then((response) => response.json());
  const general = await createChat(DB, "alice", "studying", {});
  const career = await createChat(DB, "alice", "career", { lane: "advice" });
  const course = await createSubject(DB, "alice", { name: "sample subject" });
  const isolated = await createChat(DB, "alice", course.id, {});
  const send = (scope, id, question) => call(`workspaces/${scope}/chats/${id}`, "POST", { question });

  assert.equal(
    (await send("studying", general.id, `${candidate}. can you help me study?`)).suggestedNote,
    candidate,
  );
  assert.deepEqual(await call("memory"), []);
  assert.equal((await send(course.id, isolated.id, candidate)).suggestedNote, undefined);
  assert.equal((await send("career", career.id, `off the record, ${candidate}`)).suggestedNote, undefined);
  assert.equal(inspected, 1);
  assert.equal((await send("career", career.id, "I have a meeting at 4 pm.")).suggestedNote, undefined);
  await call("memory", "POST", { note: candidate });
  assert.equal((await call("memory")).length, 1);
  assert.equal((await send("studying", general.id, candidate)).suggestedNote, undefined);
  candidate = "my email is demo@example.test";
  assert.equal((await send("career", career.id, candidate)).suggestedNote, undefined);
});

test("coursework folders restrict ownership and subject deletion removes only its own material", async (t) => {
  const db = openDatabase(":memory:", migrations);
  t.after(() => db.close());
  const course = await createSubject(db, "owner", { name: "test course" });
  const another = await createSubject(db, "owner", { name: "another course" });
  const folder = await createSubjectFolder(db, "owner", { name: "spring 2027" });
  const foreign = await createSubjectFolder(db, "different owner", { name: "private folder" });
  await assert.rejects(updateSubject(db, "owner", course.id, { folderId: foreign.id }), { status: 404 });
  await assert.rejects(createSubjectFolder(db, "owner", { name: "Spring 2027" }), { status: 409 });
  const edited = await updateSubject(db, "owner", course.id, { folderId: folder.id, name: "renamed" });
  assert.deepEqual({ ...edited }, { id: course.id, name: "renamed", folderId: folder.id });
  await addWorkspaceFile(db, "owner", course.id, "example.txt", "example course text");
  await addWorkspaceFile(db, "owner", another.id, "keep.txt", "other course text");
  const chat = await createChat(db, "owner", course.id, {});
  await saveTurn(db, "owner", course.id, chat.id, "sample question", { reply: "sample", sources: [] });
  await assert.rejects(deleteSubject(db, "different owner", course.id), { status: 404 });
  await deleteSubject(db, "owner", course.id);
  for (const table of ["workspace_files", "workspace_chats", "workspace_turns"]) {
    assert.equal(
      (
        await db
          .prepare(`SELECT count(*) AS n FROM ${table} WHERE owner = ? AND scope = ?`)
          .bind("owner", course.id)
          .first()
      ).n,
      0,
    );
  }
  await assert.rejects(createChat(db, "owner", course.id, {}), { status: 404 });
  assert.deepEqual(
    (await listSubjects(db, "owner")).map((item) => item.id),
    [another.id],
  );
  assert.equal((await workspace(db, "owner", another.id, "coursework")).files.length, 1);
});

test("folder and file controls are owner-scoped and deleting a folder preserves subject content", async (t) => {
  const DB = openDatabase(":memory:", migrations);
  t.after(() => DB.close());
  const app = createApp({ authenticate: (req) => req.headers.get("X-Test-Owner"), policy: {} });
  async function call(path, method = "GET", input, owner = "owner") {
    return app(
      new Request(`${baseUrl}/api/${path}`, {
        method,
        headers: { Origin: baseUrl, "X-Test-Owner": owner, "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      { DB },
    );
  }
  const folder = await createSubjectFolder(DB, "owner", { name: "term folder" });
  await createSubjectFolder(DB, "owner", { name: "other folder" });
  const subject = await createSubject(DB, "owner", { name: "sample subject", folderId: folder.id });
  const chat = await createChat(DB, "owner", subject.id, {});
  await saveTurn(DB, "owner", subject.id, chat.id, "sample question", {
    reply: "sample answer",
    sources: [],
  });
  const file = await addWorkspaceFile(DB, "owner", subject.id, "sample.txt", "sample notes");
  const careerFile = await addWorkspaceFile(DB, "owner", "career", "portfolio.txt", "sample portfolio");
  const folderPath = `subject-folders/${folder.id}`;
  const subjectFile = `workspaces/${subject.id}/files/${file.id}`;
  const careerFilePath = `workspaces/career/files/${careerFile.id}`;

  assert.equal((await call(folderPath, "PATCH", { name: "Other Folder" })).status, 409);
  assert.equal((await call(folderPath, "PATCH", { name: "foreign" }, "other")).status, 404);
  assert.equal((await call(folderPath, "DELETE", undefined, "other")).status, 404);
  const renamed = await (await call(folderPath, "PATCH", { name: "updated term" })).json();
  assert.equal(renamed.id, folder.id);
  assert.equal(renamed.name, "updated term");
  assert.equal((await listSubjects(DB, "owner"))[0].folderId, folder.id);

  assert.equal((await call(folderPath, "DELETE")).status, 200);
  assert.equal((await listSubjects(DB, "owner"))[0].folderId, null);
  await assert.rejects(updateSubject(DB, "owner", subject.id, { folderId: folder.id }), { status: 404 });
  await assert.rejects(createSubject(DB, "owner", { name: "missing folder", folderId: folder.id }), {
    status: 404,
  });
  assert.equal(
    (await (await call(`workspaces/${subject.id}/chats/${chat.id}`)).json()).turns[0].answer,
    "sample answer",
  );
  assert.equal((await call(subjectFile, "PATCH", { name: "foreign.txt" }, "other")).status, 404);
  assert.equal(
    (await call(`workspaces/career/files/${file.id}`, "PATCH", { name: "wrong scope.txt" })).status,
    404,
  );
  assert.equal((await call(careerFilePath, "DELETE", undefined, "other")).status, 404);
  assert.equal((await call(subjectFile, "PATCH", { name: "  " })).status, 400);
  assert.deepEqual(await (await call(subjectFile, "PATCH", { name: "updated notes.txt" })).json(), {
    id: file.id,
    name: "updated notes.txt",
    length: "sample notes".length,
  });
  assert.equal(
    (await DB.prepare("SELECT content FROM workspace_files WHERE id = ?").bind(file.id).first()).content,
    "sample notes",
  );
  assert.equal((await call(careerFilePath, "DELETE")).status, 200);
  assert.deepEqual((await workspace(DB, "owner", "career", null)).files, []);
  assert.equal((await workspace(DB, "owner", subject.id, null)).files[0].name, "updated notes.txt");
});

test("career opens one ongoing chat per fixed lane and retains access to previous chats", async (t) => {
  const DB = openDatabase(":memory:", migrations);
  t.after(() => DB.close());
  const insert = DB.prepare(`INSERT INTO workspace_chats (owner, scope, id, lane, title, updated_at)
    VALUES ('owner', 'career', ?, 'search', ?, ?)`);
  await insert.bind("old-search", "earlier search", "2027-01-01").run();
  await insert.bind("extra-search", "another search", "2027-01-02").run();
  const app = createApp({ authenticate: () => "owner", policy: {} });
  function call(path, method = "GET", body) {
    return app(
      new Request(`${baseUrl}/api/workspaces/career${path}`, {
        method,
        headers: { Origin: baseUrl, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }),
      { DB },
    );
  }
  const open = (lane) => call("/chats", "POST", { lane }).then((response) => response.json());
  assert.equal((await open("search")).id, "old-search");
  const advisors = await Promise.all(Array.from({ length: 4 }, () => open("advice")));
  assert.equal(new Set(advisors.map((chat) => chat.id)).size, 1);
  assert.equal(advisors[0].title, "career advisor");
  assert.notEqual((await open("applications")).id, (await open("applications")).id);
  const { chats } = await (await call("")).json();
  assert.deepEqual(
    chats.filter((chat) => chat.lane === "search").map((chat) => chat.id),
    ["old-search", "extra-search"],
  );
  assert.equal(chats.filter((chat) => chat.lane === "advice").length, 1);
  assert.equal((await (await call("/chats/extra-search")).json()).archived, 1);
  assert.equal((await call("/chats/extra-search", "POST", { question: "sample question" })).status, 409);
});

test("subject files and chats are isolated, and career lanes share only career context", async (t) => {
  const DB = openDatabase(":memory:", migrations);
  t.after(() => DB.close());
  const captured = [];
  const env = {
    DB,
    AI: {
      async run(_, { messages }) {
        const input = JSON.parse(messages.at(-1).content);
        if ("message" in input) return { response: { quote: null } };
        captured.push(input);
        return { response: "sample response" };
      },
    },
  };
  const app = createApp({
    authenticate: (req) => req.headers.get("X-Test-Owner"),
    policy: { project: "pearl", workflows: { coursework: "coursework", career: "career" } },
  });
  async function call(path, method = "GET", input, owner = "alice") {
    const headers = { Origin: baseUrl, "X-Test-Owner": owner };
    if (typeof input === "string") headers["X-Pearl-File-Name"] = "syllabus.txt";
    else headers["Content-Type"] = "application/json";
    return app(
      new Request(baseUrl + "/api/" + path, {
        method,
        headers,
        body: typeof input === "string" ? input : JSON.stringify(input),
      }),
      env,
    );
  }
  const history = await (await call("subjects", "POST", { name: "History" })).json();
  const math = await (await call("subjects", "POST", { name: "Math" })).json();
  const addFile = (scope, contents) => call(`workspaces/${scope}/files`, "POST", contents);
  assert.equal((await addFile(history.id, "Historical analysis notes")).status, 201);
  assert.equal((await addFile(math.id, "Algebra syllabus notes")).status, 201);
  assert.equal((await addFile("career", "Design portfolio evidence")).status, 201);
  const route = (scope) => `workspaces/${scope}/chats`;
  async function chat(scope, lane) {
    return (await (await call(route(scope), "POST", { lane })).json()).id;
  }
  const historyChat = await chat(history.id);
  const mathChat = await chat(math.id);
  const adviceChat = await chat("career", "advice");
  const searchChat = await chat("career", "search");
  await call(`${route(math.id)}/${mathChat}`, "POST", { question: "Explain algebra." });
  await call(`${route("career")}/${adviceChat}`, "POST", { question: "I prefer accessibility work." });
  await call(`${route("career")}/${searchChat}`, "POST", { question: "Find a design internship." });
  await call(`${route(history.id)}/${historyChat}`, "POST", { question: "What does my syllabus say?" });
  const career = JSON.stringify(captured[2].memory);
  const coursework = JSON.stringify(captured[3].memory);
  assert.match(career, /Design portfolio evidence|accessibility work/);
  assert.match(career, /accessibility work/);
  assert.doesNotMatch(career, /Algebra|Historical analysis/);
  assert.match(coursework, /Historical analysis/);
  assert.doesNotMatch(coursework, /Algebra|accessibility|portfolio/);
  const saved = await (await call(`${route(history.id)}/${historyChat}`)).json();
  assert.equal(saved.turns[0].answer, "sample response");
  assert.equal((await call(`${route(history.id)}/${mathChat}`)).status, 404);
  assert.equal((await call(`workspaces/${history.id}`, "GET", undefined, "bob")).status, 404);
});

test("legible pdf and text uploads extract only usable text", async () => {
  const stream = "BT /F1 14 Tf 10 70 Td (Test syllabus) Tj ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 120 100] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let source = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = source.length;
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, "0") + " 00000 n \n";
  });
  source += `xref\n0 6\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${source.length}\n%%EOF\n`;
  const uploaded = await readDocument(
    new Request(baseUrl, { method: "POST", headers: { "X-Pearl-File-Name": "syllabus.pdf" }, body: source }),
  );
  assert.match(uploaded.text, /Test syllabus/);
  await assert.rejects(
    readDocument(
      new Request(baseUrl, {
        method: "POST",
        headers: { "X-Pearl-File-Name": "syllabus.pdf" },
        body: "not pdf",
      }),
    ),
    { status: 422 },
  );
  const textUpload = (body) =>
    readDocument(
      new Request(baseUrl, {
        method: "POST",
        headers: { "X-Pearl-File-Name": "syllabus.pdf", "X-Pearl-Extracted-Text": "1" },
        body,
      }),
    );
  const prepared = "sample notes\n".repeat(23_500);
  assert.deepEqual(await textUpload(prepared), { name: "syllabus.pdf", text: prepared });
  await assert.rejects(textUpload("a".repeat(400_001)), { status: 413 });
  await assert.rejects(textUpload("漢".repeat(300_001)), { status: 413 });
});

test("schedule planning only enables direct saves for clear new appointments", async (t) => {
  const DB = openDatabase(":memory:", migrations);
  t.after(() => DB.close());
  const env = {
    DB,
    AI: {
      async run() {
        return {
          response: JSON.stringify({
            reply: "ready",
            autoCreate: true,
            events: [{ title: "design meeting", startLocal: "2027-01-13T10:00" }],
          }),
        };
      },
    },
  };
  const now = new Date("2027-01-12T20:00:00Z");
  const plan = (text) => interpretSchedule(env, "test-owner", { text, timezone: "America/Los_Angeles" }, now);
  assert.equal((await plan("i have a design meeting tomorrow at 10 am")).autoCreate, true);
  assert.equal((await plan("i have a design meeting tomorrow")).autoCreate, false);
  assert.equal((await plan("maybe move the design meeting tomorrow at 10 am")).autoCreate, false);
  assert.equal((await DB.prepare("SELECT count(*) AS count FROM calendar_events").bind().first()).count, 0);
});

test("saved chats can be renamed, pinned, and deleted without leaking or reviving their messages", async (t) => {
  const DB = openDatabase(":memory:", migrations);
  t.after(() => DB.close());
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const env = {
    DB,
    AI: {
      async run(_, { messages }) {
        if (JSON.parse(messages.at(-1).content).request === "hold this reply") {
          started.resolve();
          await finish.promise;
        }
        return { response: "sample response" };
      },
    },
  };
  const app = createApp({
    authenticate: (req) => req.headers.get("X-Test-Owner"),
    policy: { project: "pearl", workflows: { studying: "studying", career: "career" } },
  });
  function call(path, method = "GET", input, owner = "alice") {
    return app(
      new Request(`${baseUrl}/api/${path}`, {
        method,
        headers: { Origin: baseUrl, "X-Test-Owner": owner, "Content-Type": "application/json" },
        body: JSON.stringify(input),
      }),
      env,
    );
  }
  const base = "workspaces/studying";
  const first = await (await call(`${base}/chats`, "POST", {})).json();
  const second = await (await call(`${base}/chats`, "POST", {})).json();
  const path = `${base}/chats/${first.id}`;
  assert.equal((await call(path, "PATCH", { pinned: true }, "bob")).status, 404);
  assert.equal((await call(`workspaces/career/chats/${first.id}`, "DELETE")).status, 404);
  assert.equal((await call(path, "PATCH", { pinned: "true" })).status, 400);
  assert.equal((await call(path, "PATCH", { title: " " })).status, 400);
  const updated = await (await call(path, "PATCH", { title: "new chat", pinned: true })).json();
  assert.equal(updated.pinned, 1);
  assert.equal((await (await call(path, "POST", { question: "first message" })).json()).title, "new chat");
  assert.equal(
    (await (await call(`${base}/chats/${second.id}`, "POST", { question: "second message" })).json()).title,
    "second message",
  );
  assert.equal((await (await call(base)).json()).chats[0].id, first.id);
  assert.equal((await (await call(path, "PATCH", { pinned: false })).json()).pinned, 0);

  const inflight = call(path, "POST", { question: "hold this reply" });
  await started.promise;
  try {
    assert.equal((await call(path, "DELETE", undefined, "bob")).status, 404);
    assert.equal((await call(path, "DELETE")).status, 200);
  } finally {
    finish.resolve();
  }
  assert.equal((await inflight).status, 404);
  assert.equal((await call(path)).status, 404);
  assert.equal(
    (
      await DB.prepare("SELECT count(*) AS count FROM workspace_turns WHERE chat_id = ?")
        .bind(first.id)
        .first()
    ).count,
    0,
  );
  assert.deepEqual(
    (await (await call(base)).json()).chats.map((chat) => chat.id),
    [second.id],
  );
});

test("natural language drafts do not write, local times account for DST, and calendar writes are versioned", async (t) => {
  const DB = openDatabase(":memory:", migrations);
  t.after(() => DB.close());
  const env = { DB, PEARL_DEMO: true };
  const now = new Date("2027-03-13T21:00:00Z");
  const draft = await interpretSchedule(
    env,
    "owner",
    { text: "i have a test tomorrow at 8am", timezone: "America/New_York" },
    now,
  );
  assert.equal(draft.events[0].startLocal, "2027-03-14T08:00");
  assert.equal((await DB.prepare("SELECT count(*) AS count FROM calendar_events").bind().first()).count, 0);
  const event = await addEvent(env, "owner", draft.events[0]);
  assert.equal(event.startAt, "2027-03-14T12:00:00.000Z");
  assert.throws(() => normalizeEvent({ ...draft.events[0], startLocal: "2027-03-14T02:30" }, false), {
    status: 400,
  });
  await assert.rejects(getEvent(DB, "another owner", event.id), { status: 404 });
  const updated = await updateEvent(env, "owner", event.id, { ...event, title: "Updated exam" });
  assert.equal(updated.version, 2);
  await assert.rejects(updateEvent(env, "owner", event.id, event), { status: 409 });
});

test("email reminders are opt-in and are claimed once for the authorized destination", async (t) => {
  const DB = openDatabase(":memory:", migrations);
  t.after(() => DB.close());
  const sent = [];
  const env = {
    DB,
    EMAIL: {
      send: async (message) => {
        sent.push(message);
        return { messageId: "synthetic-email" };
      },
    },
    EMAIL_FROM: "pearl@example.org",
    ACCESS_OWNER_EMAIL: "student@example.org",
    REMINDER_EMAIL_ENABLED: "true",
  };
  const input = { title: "Exam", startLocal: "2027-02-01T14:00", timezone: "UTC", remindMinutes: 30 };
  await addEvent(env, "owner", input);
  const event = await addEvent(env, "owner", { ...input, email: true });
  const now = new Date("2027-02-01T13:35:00Z");
  await sendDueReminders({ ...env, ACCESS_OWNER_EMAIL: "other@example.org" }, now);
  assert.equal(sent.length, 0);
  await Promise.all([sendDueReminders(env, now), sendDueReminders(env, now)]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, "student@example.org");
  assert.equal((await getEvent(DB, "owner", event.id)).emailState, "sent");
});

test("weather uses the event hour and returns grounded advice without transmitting event notes", async () => {
  const startAt = "2027-02-01T14:30:00Z";
  const requests = [];
  const data = await forecastFor(
    { startAt, weatherCity: "Troy, New York", notes: "private", title: "personal event" },
    new Date("2027-02-01T12:00:00Z"),
    async (url) => {
      requests.push(url.href);
      if (url.hostname.startsWith("geocoding"))
        return Response.json({
          results: [{ name: "Troy", admin1: "New York", latitude: 42.7, longitude: -73.7 }],
        });
      return Response.json({
        hourly: {
          time: [Date.parse("2027-02-01T14:00:00Z") / 1000],
          temperature_2m: [7],
          weather_code: [63],
          precipitation_probability: [80],
        },
      });
    },
  );
  assert.match(data.advice, /umbrella/);
  assert.equal(data.condition, "rain");
  assert.ok(requests.every((url) => !/private|personal/.test(url)));
});
