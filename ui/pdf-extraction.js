import { getDocumentProxy } from "unpdf";
import { noText, pdfPages, textCharacters, tooMuchText } from "../src/document-limits.js";

self.onmessage = async ({ data: file }) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const pdf = await getDocumentProxy(bytes, {
      isEvalSupported: false,
      disableFontFace: true,
      useWasm: false,
    });
    try {
      if (pdf.numPages > pdfPages) {
        self.postMessage({ error: `upload a pdf of ${pdfPages} pages or fewer.` });
        return;
      }
      let length = 0;
      const pages = [];
      for (let number = 1; number <= pdf.numPages; number++) {
        const page = await pdf.getPage(number);
        try {
          const { items } = await page.getTextContent();
          const text = items
            .map((item) => (item.str ?? "") + (item.hasEOL ? "\n" : ""))
            .join("")
            .trim();
          length += text.length + Number(Boolean(text) && pages.length > 0);
          if (length > textCharacters) {
            self.postMessage({ error: tooMuchText });
            return;
          }
          if (text) pages.push(text);
        } finally {
          page.cleanup();
        }
        if (number === 1 || number % 10 === 0) self.postMessage({ page: number, total: pdf.numPages });
      }
      if (pages.length) self.postMessage({ text: pages.join("\n") });
      else self.postMessage({ error: noText });
    } finally {
      await pdf.loadingTask.destroy();
    }
  } catch (error) {
    self.postMessage({
      error:
        error?.name === "PasswordException"
          ? "unlock this pdf before uploading it."
          : "this pdf could not be read. try a searchable pdf or a text export.",
    });
  }
};
