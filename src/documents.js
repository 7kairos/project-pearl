import { extractText, getDocumentProxy } from "unpdf";
import { HttpError } from "./http.js";
import { fileExtensions, noText, textBytes, textCharacters, tooMuchText } from "./document-limits.js";

export async function readDocument(request) {
  const extracted = request.headers.get("X-Pearl-Extracted-Text") === "1";
  const maxBytes = extracted ? textBytes : 4_000_000;
  const name = request.headers.get("X-Pearl-File-Name");
  let filename;
  try {
    filename = decodeURIComponent(name ?? "");
  } catch {
    throw new HttpError(400, "file name is invalid.");
  }
  const extension = filename.split(".").pop()?.toLowerCase();
  if (!fileExtensions.includes(extension)) throw new HttpError(415, "upload a pdf, txt, md, or csv file.");
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400, "select a file to upload.");
  const parts = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel();
      throw new HttpError(
        413,
        extracted ? tooMuchText : "reload pearl to use the larger browser upload limit.",
      );
    }
    parts.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  let text;
  if (extension === "pdf" && !extracted) {
    try {
      const document = await getDocumentProxy(bytes, {
        isEvalSupported: false,
        disableFontFace: true,
        stopAtErrors: true,
      });
      try {
        if (document.numPages > 60) throw new HttpError(413, "upload a pdf of 60 pages or fewer.");
        ({ text } = await extractText(document, { mergePages: true }));
      } finally {
        await document.loadingTask.destroy();
      }
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(422, "this pdf could not be read. try a text export.");
    }
  } else {
    text = new TextDecoder().decode(bytes);
  }
  if (!text.trim() || text.includes("\0")) throw new HttpError(422, noText);
  if (text.length > textCharacters) throw new HttpError(413, tooMuchText);
  return { name: filename, text };
}
