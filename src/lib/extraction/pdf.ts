import { extractText, getDocumentProxy } from "unpdf";

import { ExtractionError, type ExtractedText } from "./types";

/**
 * Native PDF text via `unpdf` (a serverless-friendly build of Mozilla's
 * pdf.js: no canvas/DOM, ESM, typed, MIT). Deterministic, no network, no AI.
 * Returns pages joined with form feeds so normalisation can detect page
 * furniture. Throws typed errors; never returns partial garbage silently.
 */
export async function extractPdfText(bytes: Uint8Array, opts: { maxPages: number }): Promise<ExtractedText> {
  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(new Uint8Array(bytes));
  } catch (cause) {
    throw new ExtractionError("invalid_document", "The PDF could not be opened.", cause);
  }
  const pageCount = pdf.numPages;
  if (pageCount > opts.maxPages) {
    throw new ExtractionError("too_many_pages", `PDF has ${pageCount} pages; the limit is ${opts.maxPages}.`);
  }
  try {
    const { text } = await extractText(pdf, { mergePages: false });
    return { text: (text as string[]).join("\f"), pageCount };
  } catch (cause) {
    throw new ExtractionError("extraction_failed", "PDF text extraction failed.", cause);
  }
}

/** Cheap probe used by tests/diagnostics. */
export async function pdfPageCount(bytes: Uint8Array): Promise<number> {
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  return pdf.numPages;
}
