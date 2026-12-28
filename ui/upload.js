import { api } from "./api.js";
import {
  fileExtensions,
  noText,
  pdfBytes,
  textBytes,
  textCharacters,
  tooMuchText,
} from "../src/document-limits.js";

function readPdf(file, onProgress) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./pdf-extraction.js", import.meta.url), { type: "module" });
    const timeout = setTimeout(
      () =>
        finish(reject, new Error("reading this pdf took too long. try a smaller section or a text export.")),
      120_000,
    );
    function finish(settle, result) {
      clearTimeout(timeout);
      worker.terminate();
      settle(result);
    }
    worker.onmessage = ({ data }) => {
      if (data.error) finish(reject, new Error(data.error));
      else if (typeof data.text === "string") finish(resolve, data.text);
      else onProgress(`reading page ${data.page} of ${data.total}…`);
    };
    worker.onerror = () =>
      finish(reject, new Error("pearl couldn’t start the pdf reader. reload the page and retry."));
    worker.postMessage(file);
  });
}

export async function uploadFiles(scope, files, onProgress) {
  const errors = [];
  const uploaded = [];
  let skipped = 0;
  for (const [index, file] of files.entries()) {
    const report = (message) => onProgress(`file ${index + 1} of ${files.length} · ${message}`);
    try {
      const extension = file.name.split(".").at(-1)?.toLowerCase();
      if (!fileExtensions.includes(extension)) throw new Error("upload a pdf, txt, md, or csv file.");
      if (file.size > (extension === "pdf" ? pdfBytes : textBytes)) {
        throw new Error(extension === "pdf" ? "pdfs can be up to 25 mb." : tooMuchText);
      }
      report("reading…");
      const text = (extension === "pdf" ? await readPdf(file, report) : await file.text()).trim();
      if (!text || text.includes("\0")) throw new Error(noText);
      if (text.length > textCharacters) throw new Error(tooMuchText);
      const prepared = new File([text], file.name, { type: "text/plain" });
      if (prepared.size > textBytes) throw new Error(tooMuchText);
      report("saving…");
      const deadline = AbortSignal.timeout(60_000);
      try {
        const saved = await api(`workspaces/${scope}/files`, "POST", prepared, deadline);
        if (saved.duplicate) skipped++;
        else uploaded.unshift(saved);
      } catch (error) {
        if (deadline.aborted) throw new Error("saving timed out. check manage files before retrying.");
        throw error;
      }
    } catch (error) {
      errors.push(`${file.name}: ${error.message}`);
    }
  }
  return { errors, uploaded, skipped };
}
