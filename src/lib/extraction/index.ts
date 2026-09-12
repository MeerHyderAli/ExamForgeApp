import { DOCX_MIME, type DocumentMimeType } from "@/types/document";

import type { ProcessingLimits } from "./config";
import { extractDocxText } from "./docx";
import { extractImageText } from "./image";
import { countWords, normalizeText } from "./normalize";
import { extractPdfText } from "./pdf";
import { scoreTextQuality } from "./quality";
import { ExtractionError, type ExtractionOutcome, type OcrProvider } from "./types";

export { getProcessingLimits, parseProcessingLimits, type ProcessingLimits } from "./config";
export { normalizeText, countWords } from "./normalize";
export { scoreTextQuality, isUsableText, type QualityReport } from "./quality";
export { getOcrProvider } from "./ocr";
export * from "./types";

/** Server-authoritative file-type detection from magic bytes (never trusts the stored MIME alone). */
export function detectMimeType(bytes: Uint8Array): DocumentMimeType | null {
  const h = bytes.subarray(0, 8);
  const starts = (sig: number[]) => sig.every((b, i) => h[i] === b);
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  if (starts([0x50, 0x4b, 0x03, 0x04])) return DOCX_MIME;
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  return null;
}

export interface ExtractParams {
  bytes: Uint8Array;
  /** MIME recorded at upload; must agree with the detected type. */
  declaredMimeType: string;
  limits: ProcessingLimits;
  ocr: OcrProvider | null;
  signal?: AbortSignal;
}

function finish(
  method: ExtractionOutcome["method"],
  rawText: string,
  pageCount: number | null,
  ocrPages: number | null,
  limits: ProcessingLimits
): ExtractionOutcome {
  const text = normalizeText(rawText);
  if (text.length > limits.maxCharacters) {
    throw new ExtractionError("too_much_text", `Extracted text is ${text.length} characters; the limit is ${limits.maxCharacters}.`);
  }
  const quality = scoreTextQuality(text, { minCharacters: limits.minCharacters });
  if (quality.score < limits.minQualityScore) {
    throw new ExtractionError("insufficient_text", `Extracted text is not usable (quality ${quality.score}/100: ${quality.reasons.join(", ") || "low"}).`);
  }
  return { method, text, pageCount, ocrPages, qualityScore: quality.score, characterCount: text.length, wordCount: countWords(text) };
}

/**
 * Cheapest-first strategy:
 *   PDF  → native text → quality gate → (OCR fallback only if insufficient)
 *   DOCX → native text (never OCR)
 *   Image → OCR
 * No AI is involved unless the registered OCR provider is AI-based.
 */
export async function extractDocument(p: ExtractParams): Promise<ExtractionOutcome> {
  const detected = detectMimeType(p.bytes);
  if (!detected || detected !== p.declaredMimeType) {
    throw new ExtractionError("unsupported_file", detected ? `File content is ${detected}, not ${p.declaredMimeType}.` : "Unrecognised file content.");
  }
  p.signal?.throwIfAborted();

  if (detected === DOCX_MIME) {
    const { text } = await extractDocxText(p.bytes);
    return finish("docx_native", text, null, null, p.limits);
  }

  if (detected === "application/pdf") {
    const native = await extractPdfText(p.bytes, { maxPages: p.limits.maxPages });
    const normalised = normalizeText(native.text);
    const quality = scoreTextQuality(normalised, { minCharacters: p.limits.minCharacters });
    if (quality.score >= p.limits.minQualityScore) {
      return finish("pdf_native", native.text, native.pageCount, null, p.limits);
    }
    // Scanned / image-only PDF → OCR fallback within budget.
    if (!p.ocr) {
      throw new ExtractionError("ocr_unavailable", `The PDF has no usable text layer (quality ${quality.score}/100) and OCR is not configured.`);
    }
    if ((native.pageCount ?? 0) > p.limits.maxOcrPages) {
      throw new ExtractionError("too_many_pages", `Scanned PDF has ${native.pageCount} pages; OCR is limited to ${p.limits.maxOcrPages}.`);
    }
    p.signal?.throwIfAborted();
    let ocr;
    try {
      ocr = await p.ocr.extractText({ mimeType: detected, bytes: p.bytes, pageCount: native.pageCount, maxPages: p.limits.maxOcrPages, signal: p.signal });
    } catch (cause) {
      if (cause instanceof ExtractionError) throw cause;
      throw new ExtractionError("ocr_failed", "OCR failed for the PDF.", cause);
    }
    return finish("ocr", ocr.text, native.pageCount, ocr.pagesProcessed, p.limits);
  }

  // Images
  const ocr = await extractImageText(p.ocr, { mimeType: detected, bytes: p.bytes, signal: p.signal });
  return finish("ocr", ocr.text, 1, ocr.pagesProcessed, p.limits);
}
