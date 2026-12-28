import { field, HttpError, requireObject } from "./http.js";
import { recordId } from "./records.js";

export async function listMemory(db, owner) {
  return (
    await db
      .prepare(
        "SELECT id, note, updated_at FROM personal_memory WHERE owner = ? ORDER BY updated_at DESC, id",
      )
      .bind(owner)
      .all()
  ).results;
}

export async function saveMemory(db, owner, input, id) {
  const note = field(requireObject(input).note, "memory note", 300, true).replace(/\s+/g, " ");
  if (id) {
    const revised = await db
      .prepare(
        `UPDATE OR IGNORE personal_memory SET note = ?, updated_at = ?
      WHERE owner = ? AND id = ? RETURNING id, note, updated_at`,
      )
      .bind(note, new Date().toISOString(), owner, recordId(id))
      .first();
    if (revised) return revised;
    if ((await listMemory(db, owner)).some((item) => item.id === id))
      throw new HttpError(409, "that memory already exists.");
    throw new HttpError(404, "memory not found.");
  }
  const added = await db
    .prepare(
      `INSERT INTO personal_memory (owner, id, note, updated_at)
    SELECT ?, ?, ?, ? WHERE (SELECT count(*) FROM personal_memory WHERE owner = ?) < 100
    ON CONFLICT (owner, note) DO NOTHING RETURNING id, note, updated_at`,
    )
    .bind(owner, crypto.randomUUID(), note, new Date().toISOString(), owner)
    .first();
  if (added) return added;
  const previous = await db
    .prepare("SELECT id, note, updated_at FROM personal_memory WHERE owner = ? AND note = ?")
    .bind(owner, note)
    .first();
  if (previous) return previous;
  throw new HttpError(409, "memory is full. remove a note before saving another.");
}

export async function forgetMemory(db, owner, id) {
  const removed = await db
    .prepare("DELETE FROM personal_memory WHERE owner = ? AND id = ?")
    .bind(owner, recordId(id))
    .run();
  if (!removed.meta.changes) throw new HttpError(404, "memory not found.");
}

export async function memoryForReply(db, owner, question) {
  const terms = new Set(question.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []);
  return (await listMemory(db, owner))
    .map(({ note }) => {
      const words = new Set(note.toLowerCase().match(/[\p{L}\d]{4,}/gu) ?? []);
      return { note, matches: [...terms].filter((word) => words.has(word)).length };
    })
    .sort((a, b) => b.matches - a.matches)
    .slice(0, 8)
    .map(({ note }) => note);
}
