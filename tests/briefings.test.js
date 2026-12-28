import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openDatabase } from "../scripts/sqlite-d1.js";
import {
  buildBriefing,
  deliverBriefings,
  getBriefingInbox,
  getBriefingSettings,
  saveBriefingSettings,
} from "../src/briefings.js";
import { importRecords } from "../src/records.js";

const migrations = ["0001_records", "0002_briefings"].map((name) => ({
  name,
  sql: readFileSync(new URL(`../migrations/${name}.sql`, import.meta.url), "utf8"),
}));
const settings = { enabled: true, timezone: "America/Los_Angeles", deliveryHour: 8 };

test("briefings keep date-only deadlines, timed deadlines and unknown deadlines distinct", () => {
  const task = { kind: "task", status: "not_started", source: "Syllabus" };
  const now = new Date("2027-03-14T15:00:00Z");
  const briefing = buildBriefing(
    [
      { ...task, title: "Same day", dueDate: "2027-03-14" },
      { ...task, title: "Past time", dueAt: "2027-03-14T07:59:00-07:00" },
      { ...task, title: "Unknown" },
      { ...task, title: "Completed", status: "completed", dueDate: "2027-03-06" },
      { ...task, title: "Outside window", dueDate: "2027-03-22" },
    ],
    settings.timezone,
    now,
  );
  assert.equal(briefing.date, "2027-03-14");
  assert.deepEqual(
    briefing.items.map(({ title, overdue }) => [title, overdue]),
    [
      ["Past time", true],
      ["Same day", false],
    ],
  );
  assert.equal(briefing.unknownDeadlines, 1);
});

test("briefing delivery is opt-in, follows the local clock, deduplicates and pauses", async (t) => {
  const db = openDatabase(":memory:", migrations);
  t.after(() => db.close());
  assert.equal((await getBriefingSettings(db, "alice")).enabled, false);
  await assert.rejects(saveBriefingSettings(db, "alice", settings, false), { status: 409 });
  await assert.rejects(saveBriefingSettings(db, "alice", { ...settings, timezone: "Local" }, true), {
    status: 400,
  });
  await saveBriefingSettings(db, "alice", settings, true);
  await importRecords(db, "alice", [{ kind: "task", title: "Alice task", dueDate: "2027-03-14" }]);
  await importRecords(db, "bob", [{ kind: "task", title: "Bob task", dueDate: "2027-03-14" }]);
  await deliverBriefings(db, false, new Date("2027-03-14T15:00:00Z"));
  await deliverBriefings(db, true, new Date("2027-03-14T14:00:00Z"));
  assert.deepEqual(await getBriefingInbox(db, "alice"), []);
  await Promise.all([
    deliverBriefings(db, true, new Date("2027-03-14T15:00:00Z")),
    deliverBriefings(db, true, new Date("2027-03-14T15:00:00Z")),
  ]);
  const inbox = await getBriefingInbox(db, "alice");
  assert.equal(inbox.length, 1);
  assert.deepEqual(
    inbox[0].items.map((item) => item.title),
    ["Alice task"],
  );
  assert.deepEqual(await getBriefingInbox(db, "bob"), []);
  await saveBriefingSettings(db, "alice", { ...settings, enabled: false }, false);
  await deliverBriefings(db, true, new Date("2027-03-15T15:00:00Z"));
  assert.equal((await getBriefingInbox(db, "alice")).length, 1);
});
