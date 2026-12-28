import { field, HttpError, requireObject } from "./http.js";
import { recordId } from "./records.js";
import { singleCareerChats } from "./career-lanes.js";
import { textCharacters } from "./document-limits.js";

export async function listSubjects(db, owner) {
  return (
    await db
      .prepare(
        "SELECT id, name, folder_id AS folderId FROM subjects WHERE owner = ? ORDER BY created_at, name",
      )
      .bind(owner)
      .all()
  ).results;
}

export async function listSubjectFolders(db, owner) {
  return (
    await db
      .prepare("SELECT id, name FROM subject_folders WHERE owner = ? ORDER BY name, id")
      .bind(owner)
      .all()
  ).results;
}

export async function createSubjectFolder(db, owner, input) {
  const name = field(requireObject(input).name, "folder name", 100, true);
  const folder = await db
    .prepare(
      `INSERT INTO subject_folders (owner, id, name) VALUES (?, ?, ?)
    ON CONFLICT (owner, name) DO NOTHING RETURNING id, name`,
    )
    .bind(owner, `folder-${crypto.randomUUID()}`, name)
    .first();
  if (!folder) throw new HttpError(409, "a folder with that name already exists.");
  return folder;
}

export async function updateSubjectFolder(db, owner, id, input) {
  const name = field(requireObject(input).name, "folder name", 100, true);
  const key = [owner, recordId(id)];
  const folder = await db
    .prepare("UPDATE OR IGNORE subject_folders SET name = ? WHERE owner = ? AND id = ? RETURNING id, name")
    .bind(name, ...key)
    .first();
  if (folder) return folder;
  if (
    !(await db
      .prepare("SELECT 1 FROM subject_folders WHERE owner = ? AND id = ?")
      .bind(...key)
      .first())
  ) {
    throw new HttpError(404, "folder not found.");
  }
  throw new HttpError(409, "a folder with that name already exists.");
}

export async function deleteSubjectFolder(db, owner, id) {
  const key = [owner, recordId(id)];
  const [removed] = await db.batch([
    db.prepare("DELETE FROM subject_folders WHERE owner = ? AND id = ?").bind(...key),
    db.prepare("UPDATE subjects SET folder_id = NULL WHERE owner = ? AND folder_id = ?").bind(...key),
  ]);
  if (!removed.meta.changes) throw new HttpError(404, "folder not found.");
}

export async function createSubject(db, owner, input) {
  const name = field(requireObject(input).name, "subject name", 100, true);
  const folderId = input.folderId == null || input.folderId === "" ? null : recordId(input.folderId);
  const id = `course-${crypto.randomUUID()}`;
  const saved = await db
    .prepare(
      `INSERT INTO subjects (owner, id, name, created_at, folder_id)
    SELECT ?, ?, ?, ?, ? WHERE ? IS NULL OR EXISTS (SELECT 1 FROM subject_folders WHERE owner = ? AND id = ?)`,
    )
    .bind(owner, id, name, new Date().toISOString(), folderId, folderId, owner, folderId)
    .run();
  if (!saved.meta.changes) throw new HttpError(404, "folder not found.");
  return { id, name, folderId };
}

export async function updateSubject(db, owner, id, input) {
  const { name, folderId } = requireObject(input);
  if (name === undefined && folderId === undefined)
    throw new HttpError(400, "choose a subject name or folder.");
  const nextName = name === undefined ? null : field(name, "subject name", 100, true);
  const folder = folderId == null || folderId === "" ? null : recordId(folderId);
  const key = [owner, recordId(id)];
  const updated = await db
    .prepare(
      `UPDATE subjects SET name = coalesce(?, name),
    folder_id = CASE WHEN ? THEN ? ELSE folder_id END WHERE owner = ? AND id = ?
    AND (? IS NULL OR EXISTS (SELECT 1 FROM subject_folders WHERE owner = ? AND id = ?))
    RETURNING id, name, folder_id AS folderId`,
    )
    .bind(nextName, Number(folderId !== undefined), folder, ...key, folder, owner, folder)
    .first();
  if (updated) return updated;
  if (
    folder &&
    (await db
      .prepare("SELECT 1 FROM subjects WHERE owner = ? AND id = ?")
      .bind(...key)
      .first())
  ) {
    throw new HttpError(404, "folder not found.");
  }
  throw new HttpError(404, "subject not found.");
}

export async function deleteSubject(db, owner, id) {
  if (!id.startsWith("course-")) throw new HttpError(404, "subject not found.");
  const key = [owner, recordId(id)];
  const [deleted] = await db.batch([
    db.prepare("DELETE FROM subjects WHERE owner = ? AND id = ?").bind(...key),
    db.prepare("DELETE FROM workspace_turns WHERE owner = ? AND scope = ?").bind(...key),
    db.prepare("DELETE FROM workspace_chats WHERE owner = ? AND scope = ?").bind(...key),
    db.prepare("DELETE FROM workspace_files WHERE owner = ? AND scope = ?").bind(...key),
  ]);
  if (!deleted.meta.changes) throw new HttpError(404, "subject not found.");
}

export async function requireScope(db, owner, scope) {
  if (scope === "career" || scope === "studying") return;
  if (
    !scope.startsWith("course-") ||
    !(await db
      .prepare("SELECT 1 FROM subjects WHERE owner = ? AND id = ?")
      .bind(owner, recordId(scope))
      .first())
  )
    throw new HttpError(404, "subject not found.");
}

export async function workspace(db, owner, scope, lane) {
  await requireScope(db, owner, scope);
  const files = await db
    .prepare(
      "SELECT id, name, length(content) AS length FROM workspace_files WHERE owner = ? AND scope = ? ORDER BY created_at DESC",
    )
    .bind(owner, scope)
    .all();
  const selectedLane = scope === "career" ? lane : scope === "studying" ? "studying" : "coursework";
  const chats = await db
    .prepare(
      `SELECT id, title, lane, pinned, updated_at FROM workspace_chats
    WHERE owner = ? AND scope = ? AND (? IS NULL OR lane = ?)
    ORDER BY CASE WHEN scope = 'career' AND lane IN ('search', 'advice') THEN rowid END, pinned DESC, updated_at DESC, id`,
    )
    .bind(owner, scope, selectedLane, selectedLane)
    .all();
  return { files: files.results, chats: chats.results };
}

export async function createChat(db, owner, scope, input) {
  await requireScope(db, owner, scope);
  const lane =
    scope === "career" ? requireObject(input).lane : scope === "studying" ? "studying" : "coursework";
  const singleton = scope === "career" && Object.hasOwn(singleCareerChats, lane);
  if (scope === "career" && !singleton && lane !== "applications")
    throw new HttpError(400, "choose a career chat.");
  const id = crypto.randomUUID();
  if (singleton) {
    await db
      .prepare(
        `INSERT INTO workspace_chats (owner, scope, id, lane, title, updated_at, title_custom)
      SELECT ?, 'career', ?, ?, ?, ?, 1 WHERE NOT EXISTS (
        SELECT 1 FROM workspace_chats WHERE owner = ? AND scope = 'career' AND lane = ?)`,
      )
      .bind(owner, id, lane, singleCareerChats[lane], new Date().toISOString(), owner, lane)
      .run();
    const chat = await db
      .prepare(
        `SELECT id, lane, title, pinned FROM workspace_chats
      WHERE owner = ? AND scope = 'career' AND lane = ? ORDER BY rowid LIMIT 1`,
      )
      .bind(owner, lane)
      .first();
    if (!chat) throw new HttpError(409, "the chat changed. open it again.");
    return chat;
  }
  const created = await db
    .prepare(
      `INSERT INTO workspace_chats (owner, scope, id, lane, title, updated_at)
    SELECT ?, ?, ?, ?, ?, ? WHERE ? IN ('career', 'studying') OR EXISTS (SELECT 1 FROM subjects WHERE owner = ? AND id = ?)`,
    )
    .bind(owner, scope, id, lane, "new chat", new Date().toISOString(), scope, owner, scope)
    .run();
  if (!created.meta.changes) throw new HttpError(404, "subject not found.");
  return { id, lane, title: "new chat", pinned: 0 };
}

export async function getChat(db, owner, scope, id) {
  await requireScope(db, owner, scope);
  const chat = await db
    .prepare(
      `SELECT id, title, lane, pinned, scope = 'career' AND lane IN ('search', 'advice') AND EXISTS (
      SELECT 1 FROM workspace_chats AS earlier WHERE earlier.owner = chat.owner AND earlier.scope = chat.scope
      AND earlier.lane = chat.lane AND earlier.rowid < chat.rowid
    ) AS archived FROM workspace_chats AS chat WHERE owner = ? AND scope = ? AND id = ?`,
    )
    .bind(owner, scope, recordId(id))
    .first();
  if (!chat) throw new HttpError(404, "chat not found.");
  const { results } = await db
    .prepare(
      "SELECT question, answer, sources FROM workspace_turns WHERE owner = ? AND scope = ? AND chat_id = ? ORDER BY position DESC LIMIT 80",
    )
    .bind(owner, scope, id)
    .all();
  return { ...chat, turns: results.reverse().map((row) => ({ ...row, sources: JSON.parse(row.sources) })) };
}

export async function updateChat(db, owner, scope, id, input) {
  await requireScope(db, owner, scope);
  const { title, pinned } = requireObject(input);
  if (title === undefined && pinned === undefined) throw new HttpError(400, "choose a title or pin state.");
  if (pinned !== undefined && typeof pinned !== "boolean")
    throw new HttpError(400, "pinned must be true or false.");
  const name = title === undefined ? null : field(title, "chat title", 100, true);
  const chat = await db
    .prepare(
      `UPDATE workspace_chats SET title = coalesce(?, title),
    title_custom = CASE WHEN ? IS NULL THEN title_custom ELSE 1 END, pinned = coalesce(?, pinned)
    WHERE owner = ? AND scope = ? AND id = ? RETURNING id, title, lane, pinned`,
    )
    .bind(name, name, pinned === undefined ? null : Number(pinned), owner, scope, recordId(id))
    .first();
  if (!chat) throw new HttpError(404, "chat not found.");
  return chat;
}

export async function deleteChat(db, owner, scope, id) {
  await requireScope(db, owner, scope);
  const key = [owner, scope, recordId(id)];
  const [deleted] = await db.batch([
    db.prepare("DELETE FROM workspace_chats WHERE owner = ? AND scope = ? AND id = ?").bind(...key),
    db.prepare("DELETE FROM workspace_turns WHERE owner = ? AND scope = ? AND chat_id = ?").bind(...key),
  ]);
  if (!deleted.meta.changes) throw new HttpError(404, "chat not found.");
}

export async function saveTurn(db, owner, scope, chatId, question, result) {
  const now = new Date().toISOString();
  const key = [owner, scope, chatId];
  const [updated] = await db.batch([
    db
      .prepare(
        `UPDATE workspace_chats SET updated_at = ?, title = CASE WHEN title = 'new chat' AND title_custom = 0
        AND NOT EXISTS (SELECT 1 FROM workspace_turns WHERE owner = ? AND scope = ? AND chat_id = ?)
        THEN ? ELSE title END WHERE owner = ? AND scope = ? AND id = ?`,
      )
      .bind(now, ...key, question.replace(/\s+/g, " ").slice(0, 64), ...key),
    db
      .prepare(
        `INSERT INTO workspace_turns (owner, scope, chat_id, question, answer, sources, created_at)
      SELECT owner, scope, id, ?, ?, ?, ? FROM workspace_chats WHERE owner = ? AND scope = ? AND id = ?`,
      )
      .bind(question, result.reply, JSON.stringify(result.sources), now, ...key),
  ]);
  if (!updated.meta.changes) throw new HttpError(404, "chat not found.");
  return db
    .prepare("SELECT title FROM workspace_chats WHERE owner = ? AND scope = ? AND id = ?")
    .bind(...key)
    .first();
}

export async function addWorkspaceFile(db, owner, scope, name, content) {
  await requireScope(db, owner, scope);
  const id = crypto.randomUUID();
  const label = field(name, "file name", 200, true);
  const text = field(content, "extracted file text", textCharacters, true);
  const saved = await db
    .prepare(
      `WITH incoming(owner, scope, id, name, content, created_at) AS (VALUES (?, ?, ?, ?, ?, ?))
    INSERT INTO workspace_files (owner, scope, id, name, content, created_at)
    SELECT owner, scope, id, name, content, created_at FROM incoming i
    WHERE (i.scope IN ('career', 'studying') OR EXISTS (SELECT 1 FROM subjects s WHERE s.owner = i.owner AND s.id = i.scope))
      AND NOT EXISTS (
        SELECT 1 FROM workspace_files f WHERE f.owner = i.owner AND f.scope = i.scope
          AND f.name = i.name COLLATE NOCASE AND f.content = i.content
      )
    RETURNING id, name, length(content) AS length`,
    )
    .bind(owner, scope, id, label, text, new Date().toISOString())
    .first();
  if (saved) return saved;
  const duplicate = await db
    .prepare(
      `SELECT id, name, length(content) AS length FROM workspace_files
    WHERE owner = ? AND scope = ? AND name = ? COLLATE NOCASE AND content = ? ORDER BY created_at, id LIMIT 1`,
    )
    .bind(owner, scope, label, text)
    .first();
  if (duplicate) return { ...duplicate, duplicate: true };
  throw new HttpError(404, "subject not found.");
}

export async function removeWorkspaceFile(db, owner, scope, id) {
  await requireScope(db, owner, scope);
  const result = await db
    .prepare("DELETE FROM workspace_files WHERE owner = ? AND scope = ? AND id = ?")
    .bind(owner, scope, recordId(id))
    .run();
  if (!result.meta.changes) throw new HttpError(404, "file not found.");
}

export async function renameWorkspaceFile(db, owner, scope, id, input) {
  await requireScope(db, owner, scope);
  const name = field(requireObject(input).name, "file name", 200, true);
  const file = await db
    .prepare(
      `UPDATE workspace_files SET name = ? WHERE owner = ? AND scope = ? AND id = ?
    RETURNING id, name, length(content) AS length`,
    )
    .bind(name, owner, scope, recordId(id))
    .first();
  if (!file) throw new HttpError(404, "file not found.");
  return file;
}

function relevantExcerpts(items, question, limit) {
  const words = new Set(question.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []);
  const candidates = items.flatMap(({ name, text }) => {
    const chunks = [];
    for (let start = 0; start < text.length; start += 1400) {
      const excerpt = text.slice(start, start + 1550);
      const searchable = `${name} ${excerpt}`.toLowerCase();
      const score = [...words].reduce((sum, word) => sum + Number(searchable.includes(word)), 0);
      chunks.push({ name, excerpt, score });
    }
    return chunks;
  });
  candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, limit).map(({ name, excerpt }) => ({ source: name, excerpt }));
}

export async function scopedContext(db, owner, scope, chat, question) {
  // Load files from the current workspace before ranking excerpts for the model.
  const { results: files } = await db
    .prepare(
      "SELECT name, content AS text FROM workspace_files WHERE owner = ? AND scope = ? ORDER BY created_at DESC",
    )
    .bind(owner, scope)
    .all();
  const context = { files: relevantExcerpts(files, question, 12), relatedCareerChats: [] };
  if (scope === "career") {
    const terms = [...new Set(question.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? [])].slice(0, 10);
    const { results: turns } = await db
      .prepare(
        `SELECT position, question, answer FROM workspace_turns WHERE owner = ? AND scope = 'career' AND chat_id <> ?
        ORDER BY position DESC LIMIT 30`,
      )
      .bind(owner, chat.id)
      .all();
    if (terms.length) {
      const conditions = terms.map(() => "instr(lower(question || ' ' || answer), ?) > 0").join(" OR ");
      const older = await db
        .prepare(
          `SELECT position, question, answer FROM workspace_turns WHERE owner = ? AND scope = 'career' AND chat_id <> ?
          AND position < ? AND (${conditions}) ORDER BY position DESC LIMIT 50`,
        )
        .bind(owner, chat.id, turns.at(-1)?.position ?? 0, ...terms)
        .all();
      turns.push(...older.results);
    }
    context.relatedCareerChats = relevantExcerpts(
      turns.map((turn) => ({
        name: "career chat excerpt (prior assistant claims are unverified)",
        text: `user: ${turn.question}\npearl: ${turn.answer}`,
      })),
      question,
      7,
    );
  }
  return context;
}
