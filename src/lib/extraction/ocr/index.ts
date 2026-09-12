import type { OcrProvider } from "../types";

/**
 * OCR provider factory (Phase 11B).
 *
 * Priority the brief asks for: local/free → AI vision → external vendor.
 * In this phase NO provider is bundled by default:
 *  - a local engine (e.g. tesseract.js) adds ~10 MB of WASM + language data
 *    and needs worker threads that are awkward in serverless Next.js;
 *  - AI vision would consume the answer-generation providers' quotas.
 * Both were deliberately deferred; the interface is stable and the pipeline
 * fails with a clear `ocr_unavailable` code until one is registered here.
 *
 * `DOCUMENT_OCR_PROVIDER` selects the implementation ("none" default). Tests
 * inject providers directly through the processing context.
 */
export function getOcrProvider(raw: string | undefined = process.env.DOCUMENT_OCR_PROVIDER): OcrProvider | null {
  const name = (raw ?? "none").trim().toLowerCase();
  switch (name) {
    case "":
    case "none":
      return null;
    default:
      // Unknown value: refuse loudly rather than silently skipping OCR.
      throw new Error(`Unsupported DOCUMENT_OCR_PROVIDER "${raw}". Supported: none.`);
  }
}
