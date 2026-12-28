import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { openDatabase } from "../scripts/sqlite-d1.js";
import { fromTemplate, importRecords, listRecords, normalizeRecord, updateRecord } from "../src/records.js";

const sql = readFileSync(new URL("../migrations/0001_records.sql", import.meta.url), "utf8");

test("template import keeps source provenance and date-only deadlines", () => {
  const task = normalizeRecord(
    fromTemplate({
      id: "assignment",
      title: "Assignment",
      kind: "assignment",
      due_date: "2027-02-28",
      due_at: null,
      source_reference: "Syllabus p. 4",
      last_verified_at: "2027-02-10T16:00:00Z",
    }),
  );
  assert.equal(task.kind, "task");
  assert.equal(task.dueDate, "2027-02-28");
  assert.equal(task.dueAt, null);
  assert.equal(task.source, "Syllabus p. 4");
  assert.equal(task.lastVerifiedAt, "2027-02-10T16:00:00Z");
  const opportunity = normalizeRecord(
    fromTemplate({
      employer: "Sample Studio",
      role: "Design Intern",
      published_deadline_date: "2027-02-28",
      personal_target_date: "2027-02-25",
      listing_url: "https://example.org/job",
    }),
  );
  assert.equal(opportunity.personalTargetDate, "2027-02-25");
  assert.equal(opportunity.dueDate, "2027-02-28");
  assert.equal(opportunity.source, "https://example.org/job");
});

test("invalid dates and unzoned deadline times are rejected", () => {
  const task = { kind: "task", title: "Task" };
  for (const deadline of [
    { dueDate: "2027-02-29" },
    { dueAt: "2027-02-01T09:00" },
    { dueAt: "2027-02-01T09:00Z", dueDate: "2027-02-01" },
  ])
    assert.throws(() => normalizeRecord({ ...task, ...deadline }), { status: 400 });
});

test("imports are atomic, isolated by owner and protected against stale edits", async (t) => {
  const db = openDatabase(":memory:", [{ name: "records", sql }]);
  t.after(() => db.close());
  const task = { id: "t1", kind: "task", title: "First task" };
  await importRecords(db, "alice", [task]);
  await assert.rejects(importRecords(db, "alice", [{ ...task, id: "t2" }, task]), { status: 409 });
  assert.deepEqual(
    (await listRecords(db, "alice")).map((record) => record.id),
    ["t1"],
  );
  assert.deepEqual(await listRecords(db, "bob"), []);
  await assert.rejects(updateRecord(db, "bob", "t1", { version: 1, title: "Other owner" }), { status: 404 });
  await importRecords(db, "bob", [task]);
  const update = await updateRecord(db, "alice", "t1", { version: 1, status: "completed" });
  assert.equal(update.version, 2);
  await assert.rejects(updateRecord(db, "alice", "t1", { version: 1, status: "blocked" }), { status: 409 });
  assert.equal((await listRecords(db, "alice"))[0].status, "completed");
  assert.equal((await listRecords(db, "bob"))[0].status, "not_started");
});
