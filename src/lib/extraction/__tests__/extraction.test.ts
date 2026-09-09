/** Phase 11B extraction library — pure unit tests (no network, no DB). */
import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DOCX_MIME } from "@/types/document";

import { htmlToText } from "../docx";
import { detectMimeType, extractDocument, ExtractionError, normalizeText, parseProcessingLimits, scoreTextQuality, type OcrProvider } from "../index";
import { JPEG_BYTES, makeDocx, makeImageOnlyPdf, makePdf, PNG_BYTES, SYLLABUS_LINES } from "./fixtures";

const limits = parseProcessingLimits({});
const relaxed = { ...limits, minCharacters: 50, minQualityScore: 50 };

const fakeOcr = (text: string, calls: { n: number } = { n: 0 }): OcrProvider => ({
  name: "fake",
  async extractText(input) {
    calls.n++;
    const pages = Math.min(input.pageCount ?? 1, input.maxPages);
    return { text: Array.from({ length: pages }, (_, i) => `Page ${i + 1}\n${text}\nScanned copy ${i + 1}`).join("\f"), pagesProcessed: pages };
  },
});

describe("extraction: config", () => {
  it("defaults and validation", () => {
    assert.equal(limits.maxOcrPages, 20);
    assert.equal(limits.minQualityScore, 60);
    assert.equal(parseProcessingLimits({ DOCUMENT_MAX_OCR_PAGES: "5" }).maxOcrPages, 5);
    assert.throws(() => parseProcessingLimits({ DOCUMENT_MIN_TEXT_QUALITY_SCORE: "150" }));
    assert.throws(() => parseProcessingLimits({ DOCUMENT_PROCESSING_TIMEOUT_MS: "1" }));
  });
});

describe("extraction: detection", () => {
  it("magic bytes decide the type", () => {
    assert.equal(detectMimeType(makePdf([["x"]])), "application/pdf");
    assert.equal(detectMimeType(PNG_BYTES), "image/png");
    assert.equal(detectMimeType(JPEG_BYTES), "image/jpeg");
    assert.equal(detectMimeType(new TextEncoder().encode("hello")), null);
  });
  it("declared vs actual mismatch → unsupported_file (fake extension cannot smuggle content)", async () => {
    await assert.rejects(extractDocument({ bytes: PNG_BYTES, declaredMimeType: "application/pdf", limits, ocr: null }), (e: ExtractionError) => e.code === "unsupported_file");
  });
});

describe("extraction: normalisation (23)", () => {
  it("collapses whitespace, keeps headings/numbering/paragraphs, drops page numbers and repeated headers", () => {
    const raw = "VTU Syllabus 2022\nMODULE   1\n\n\n1.    Explain the concept...\nPage 1\f" + "VTU Syllabus 2022\nMODULE 2\n2 )  Derive the equa-\ntion of motion\nPage 2 of 3\f" + "VTU Syllabus 2022\n\u2022 bullet item\n3\f";
    const out = normalizeText(raw);
    assert.equal(out, "MODULE 1\n\n1. Explain the concept...\n\nMODULE 2\n2. Derive the equation of motion\n\n- bullet item");
  });
  it("removes control chars / BOM / replacement glyphs and normalises unicode", () => {
    assert.equal(normalizeText("\ufeffSchr\u00f6dinger\u0000 equation\r\n\r\n\r\n\r\nNext"), "Schrödinger equation\n\nNext");
    assert.equal(normalizeText("Schro\u0308dinger"), "Schrödinger");
  });
});

describe("extraction: quality (24, 25)", () => {
  const good = SYLLABUS_LINES.join("\n");
  it("real academic text scores high; garbage and page stubs fail", () => {
    const g = scoreTextQuality(good, { minCharacters: 200 });
    assert.ok(g.score >= 80, `good text scored ${g.score}: ${g.reasons}`);
    const boxes = scoreTextQuality("□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□□", { minCharacters: 200 });
    assert.ok(boxes.score < 20, `boxes scored ${boxes.score}`);
    const stubs = scoreTextQuality("Page 1\n\nPage 2\n\n", { minCharacters: 200 });
    assert.ok(stubs.score < 40, `stubs scored ${stubs.score}`);
    assert.equal(scoreTextQuality("", { minCharacters: 200 }).score, 0);
    const symbols = scoreTextQuality("%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%% $$$$$$$$$$$$$$$$$$$$$$ ###### ".repeat(5), { minCharacters: 200 });
    assert.ok(symbols.score < 30, `symbols scored ${symbols.score}`);
  });
  it("is deterministic", () => {
    assert.deepEqual(scoreTextQuality(good, { minCharacters: 200 }), scoreTextQuality(good, { minCharacters: 200 }));
  });
});

describe("extraction: PDF (18, 21, 22, 41, 43)", () => {
  it("text PDF → pdf_native, no OCR call, page count kept", async () => {
    const calls = { n: 0 };
    const out = await extractDocument({ bytes: makePdf([SYLLABUS_LINES.slice(0, 6), SYLLABUS_LINES.slice(6)]), declaredMimeType: "application/pdf", limits: relaxed, ocr: fakeOcr("x", calls) });
    assert.equal(out.method, "pdf_native");
    assert.equal(out.pageCount, 2);
    assert.equal(out.ocrPages, null);
    assert.equal(calls.n, 0, "OCR must not run for a good text PDF");
    assert.ok(out.text.includes("MODULE 1") && out.text.includes("6. Write functions"));
    assert.ok(out.qualityScore >= 50 && out.wordCount > 40);
  });
  it("scanned PDF (no text layer) → OCR fallback with page budget", async () => {
    const calls = { n: 0 };
    const out = await extractDocument({ bytes: makeImageOnlyPdf(3), declaredMimeType: "application/pdf", limits: relaxed, ocr: fakeOcr(SYLLABUS_LINES.join("\n"), calls) });
    assert.equal(out.method, "ocr");
    assert.equal(calls.n, 1);
    assert.equal(out.ocrPages, 3);
    assert.equal(out.pageCount, 3);
  });
  it("scanned PDF without an OCR provider → ocr_unavailable (no silent empty extraction)", async () => {
    await assert.rejects(extractDocument({ bytes: makeImageOnlyPdf(1), declaredMimeType: "application/pdf", limits: relaxed, ocr: null }), (e: ExtractionError) => e.code === "ocr_unavailable");
  });
  it("page limits: too many pages → too_many_pages; OCR page budget enforced separately", async () => {
    await assert.rejects(extractDocument({ bytes: makePdf([["a"], ["b"], ["c"]]), declaredMimeType: "application/pdf", limits: { ...relaxed, maxPages: 2 }, ocr: null }), (e: ExtractionError) => e.code === "too_many_pages");
    await assert.rejects(extractDocument({ bytes: makeImageOnlyPdf(4), declaredMimeType: "application/pdf", limits: { ...relaxed, maxOcrPages: 2 }, ocr: fakeOcr("text") }), (e: ExtractionError) => e.code === "too_many_pages" && /OCR/.test(e.message));
  });
  it("garbage OCR output fails quality → insufficient_text; oversize text → too_much_text (never truncated)", async () => {
    await assert.rejects(extractDocument({ bytes: makeImageOnlyPdf(1), declaredMimeType: "application/pdf", limits: relaxed, ocr: fakeOcr("□□□□ □□□□ □□□□") }), (e: ExtractionError) => e.code === "insufficient_text");
    const long = SYLLABUS_LINES.join("\n").repeat(40);
    await assert.rejects(extractDocument({ bytes: makeImageOnlyPdf(1), declaredMimeType: "application/pdf", limits: { ...relaxed, maxCharacters: 10_000 }, ocr: fakeOcr(long) }), (e: ExtractionError) => e.code === "too_much_text");
  });
  it("corrupt PDF → invalid_document", async () => {
    await assert.rejects(extractDocument({ bytes: new TextEncoder().encode("%PDF-1.4 garbage"), declaredMimeType: "application/pdf", limits: relaxed, ocr: null }), (e: ExtractionError) => e.code === "invalid_document");
  });
});

describe("extraction: DOCX (19)", () => {
  it("headings, paragraphs, numbered lists and tables come out as readable text; no OCR", async () => {
    const calls = { n: 0 };
    const bytes = await makeDocx([
      { kind: "h", text: "MODULE 1" },
      { kind: "p", text: "Quantum Physics" },
      { kind: "ol", items: ["Explain Schrödinger's wave equation.", "Derive the expression for de Broglie wavelength."] },
      { kind: "ul", items: ["Heisenberg uncertainty principle"] },
      { kind: "table", rows: [["Question", "Marks"], ["Explain wave-particle duality with examples.", "10"]] },
      { kind: "p", text: SYLLABUS_LINES.join(" ") },
    ]);
    assert.equal(detectMimeType(bytes), DOCX_MIME);
    const out = await extractDocument({ bytes, declaredMimeType: DOCX_MIME, limits: relaxed, ocr: fakeOcr("x", calls) });
    assert.equal(out.method, "docx_native");
    assert.equal(calls.n, 0);
    assert.ok(out.text.startsWith("MODULE 1\n\nQuantum Physics\n\n1. Explain Schrödinger's wave equation.\n2. Derive"), out.text);
    assert.ok(out.text.includes("- Heisenberg uncertainty principle"));
    assert.ok(out.text.includes("Question | Marks\nExplain wave-particle duality with examples. | 10"), out.text);
  });
  it("htmlToText handles entities and nested lists", () => {
    assert.equal(htmlToText("<p>A &amp; B &#8217;s</p><ol><li>one<ol><li>nested</li></ol></li><li>two</li></ol>"), "A & B ’s\n\n1. one\n  1. nested\n2. two");
  });
  it("a zip that is not a DOCX → invalid_document", async () => {
    const { default: JSZip } = await import("jszip");
    const z = new JSZip();
    z.file("hello.txt", "hi");
    const bytes = new Uint8Array(await z.generateAsync({ type: "uint8array" }));
    await assert.rejects(extractDocument({ bytes, declaredMimeType: DOCX_MIME, limits: relaxed, ocr: null }), (e: ExtractionError) => e.code === "invalid_document");
  });
});

describe("extraction: images (20)", () => {
  it("PNG/JPEG go straight to OCR; without OCR → ocr_unavailable", async () => {
    const calls = { n: 0 };
    const out = await extractDocument({ bytes: JPEG_BYTES, declaredMimeType: "image/jpeg", limits: relaxed, ocr: fakeOcr(SYLLABUS_LINES.join("\n"), calls) });
    assert.equal(out.method, "ocr");
    assert.equal(calls.n, 1);
    assert.equal(out.pageCount, 1);
    await assert.rejects(extractDocument({ bytes: PNG_BYTES, declaredMimeType: "image/png", limits: relaxed, ocr: null }), (e: ExtractionError) => e.code === "ocr_unavailable");
  });
  it("OCR provider errors are wrapped as ocr_failed", async () => {
    const broken: OcrProvider = { name: "broken", extractText: async () => { throw new Error("vendor said no: key=abc"); } };
    await assert.rejects(extractDocument({ bytes: PNG_BYTES, declaredMimeType: "image/png", limits: relaxed, ocr: broken }), (e: ExtractionError) => e.code === "ocr_failed" && !e.message.includes("key=abc"));
  });
});
