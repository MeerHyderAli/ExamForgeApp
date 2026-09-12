import { ExtractionError, type OcrInput, type OcrProvider, type OcrResult } from "./types";

/**
 * Image path (PNG/JPEG): no native text exists, so OCR is the only route.
 * Kept separate from PDF so the OCR budget and errors are explicit.
 */
export async function extractImageText(
  ocr: OcrProvider | null,
  input: Omit<OcrInput, "pageCount" | "maxPages">
): Promise<OcrResult> {
  if (!ocr) throw new ExtractionError("ocr_unavailable", "Images need OCR, which is not configured.");
  try {
    return await ocr.extractText({ ...input, pageCount: 1, maxPages: 1 });
  } catch (cause) {
    if (cause instanceof ExtractionError) throw cause;
    throw new ExtractionError("ocr_failed", "OCR failed for the image.", cause);
  }
}
