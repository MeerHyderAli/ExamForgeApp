/**
 * Document processing (Phase 11B) against the REAL migrations via the mock
 * Supabase (PGlite + RLS). Bob = admin, Alice = student. Storage is an
 * in-memory adapter, OCR is a fake provider — no Cloudflare / vendor
 * credentials involved. Pure extraction logic is covered in
 * src/lib/extraction/__tests__.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;

import { ACCEPTED_FILE_TYPES_ATTR, ACCEPTED_FILE_TYPES_LABEL, getMaxUploadBytes, IMAGE_MAX_BYTES, validateDocumentFile } from "@/features/admin/schemas";
import { setPublicationStatusForAdmin, uploadDocumentForAdmin, type AdminContext } from "@/features/admin/core";
import { getExtractionByDocumentId, listExtractionsByDocumentIds } from "@/lib/data/document-extractions";
import { getDocumentById } from "@/lib/data/documents";
import { updateProfile } from "@/lib/data/profiles";
import { makeDocx, makeImageOnlyPdf, makePdf, SYLLABUS_LINES } from "@/lib/extraction/__tests__/fixtures";
import { ExtractionError, parseProcessingLimits, type OcrProvider } from "@/lib/extraction";
import { StorageOperationError, type DocumentStorage } from "@/lib/storage/types";
import { DOCX_MIME, isAnalysisReady } from "@/types/document";

import { getDocumentExtractionForAdmin, processDocumentForAdmin, PROCESSING_ERROR_LABELS, PROCESSING_MESSAGES, type ProcessingContext } from "../core";

async function signUp(email: string) {
  const res = await fetch(`${SB}/auth/v1/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "password123", data: { full_name: "Test " + email } }),
  });
  const s = (await res.json()) as { access_token: string; user: { id: string } };
  const db = createSupabase<Database>(SB, "anon", { auth: { persistSession: false }, global: { headers: { authorization: `Bearer ${s.access_token}` } } });
  return { id: s.user.id, email, db };
}
type U = Awaited<ReturnType<typeof signUp>>;

function memoryStorage() {
  const objects = new Map<string, Uint8Array>();
  const downloads: string[] = [];
  const faults = { download: false };
  const storage: DocumentStorage = {
    provider: "r2",
    async uploadDocument({ key, body }) {
      objects.set(key, body);
      return { key };
    },
    async downloadDocument(key) {
      downloads.push(key);
      if (faults.download) throw new StorageOperationError("download", "boom");
      return objects.get(key) ?? null;
    },
    async deleteDocument(key) {
      objects.delete(key);
    },
    async getDocumentUrl(key) {
      return `mem://${key}`;
    },
  };
  return { storage, objects, downloads, faults };
}

const okOcr = (calls: { n: number } = { n: 0 }): OcrProvider => ({
  name: "fake",
  async extractText(input) {
    calls.n++;
    const pages = Math.min(input.pageCount ?? 1, input.maxPages);
    return { text: Array.from({ length: pages }, () => SYLLABUS_LINES.join("\n")).join("\f"), pagesProcessed: pages };
  },
});

const LIMITS = { ...parseProcessingLimits({}), minCharacters: 50, minQualityScore: 50 };
const UPLOAD_LIMITS = { pdfMaxBytes: getMaxUploadBytes(), imageMaxBytes: IMAGE_MAX_BYTES };

let alice: U, bob: U;
type Subj = { id: string; scheme_id: string; branch_id: string; semester_id: string };
let subj: Subj;
let mem: ReturnType<typeof memoryStorage>;
let seq = 0;

const fields = (extra: Record<string, unknown> = {}) => ({
  schemeId: subj.scheme_id,
  branchId: subj.branch_id,
  semesterId: subj.semester_id,
  documentType: "syllabus",
  title: `Doc ${++seq}`,
  ...extra,
});
const adminCtx = (u: U): AdminContext => ({ user: { id: u.id }, db: u.db, storage: mem.storage });
const pctx = (u: U, over: Partial<ProcessingContext> = {}): ProcessingContext => ({ user: { id: u.id }, db: u.db, storage: mem.storage, ocr: null, limits: LIMITS, ...over });

/** Uploads dedupe by SHA-256 within a semester, so every fixture gets a unique trailing salt (ignored by all parsers). */
function salted(bytes: Uint8Array): Uint8Array {
  const salt = new TextEncoder().encode(`\n%salt-${++seq}-${Date.now()}\n`);
  const out = new Uint8Array(bytes.length + salt.length);
  out.set(bytes);
  out.set(salt, bytes.length);
  return out;
}
async function upload(name: string, bytes: Uint8Array, type: string, extra: Record<string, unknown> = {}) {
  const r = await uploadDocumentForAdmin(adminCtx(bob), fields(extra), { name, type, bytes: salted(bytes) });
  assert.ok(r.ok, `upload failed: ${JSON.stringify(r)}`);
  return r.document.id;
}

const GOOD_PDF = () => makePdf([SYLLABUS_LINES.slice(0, 6), SYLLABUS_LINES.slice(6)]);

describe("Document processing (real migrations, admin + student)", () => {
  let mock: ChildProcess;
  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
      mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
      setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
    });
    alice = await signUp("alice@test.dev");
    bob = await signUp("bob@test.dev");
    const { data } = await alice.db.from("subjects").select("id, scheme_id, branch_id, semester_id").order("name").limit(1);
    subj = data![0]!;
    await fetch(`${SB}/__test/set-role`, { method: "POST", body: JSON.stringify({ userId: bob.id, role: "admin" }) });
    // Alice is an onboarded student in the same scope, so student_documents is populated for her.
    await updateProfile(alice.db, alice.id, { scheme_id: subj.scheme_id, branch_id: subj.branch_id, semester_id: subj.semester_id, onboarding_completed: true });
    mem = memoryStorage();
  });
  after(() => mock?.kill());

  // ------------------------------------------------------ upload validation (1–7)
  it("1–4. upload accepts PDF/DOCX/JPG/PNG; DOCX validated by extension + MIME + magic bytes", async () => {
    const docx = await makeDocx([{ kind: "p", text: "hello" }]);
    assert.equal(validateDocumentFile({ name: "a.docx", type: DOCX_MIME, size: docx.byteLength, head: docx.slice(0, 16) }, UPLOAD_LIMITS).ok, true);
    // browsers sometimes send octet-stream / zip for .docx — tolerated only with the .docx extension and ZIP signature
    assert.equal(validateDocumentFile({ name: "a.docx", type: "application/octet-stream", size: docx.byteLength, head: docx.slice(0, 16) }, UPLOAD_LIMITS).ok, true);
    const pdf = GOOD_PDF();
    assert.equal(validateDocumentFile({ name: "a.pdf", type: "application/pdf", size: pdf.byteLength, head: pdf.slice(0, 16) }, UPLOAD_LIMITS).ok, true);
    assert.equal(ACCEPTED_FILE_TYPES_LABEL, "PDF, DOCX, PNG, JPG, JPEG");
    assert.ok(ACCEPTED_FILE_TYPES_ATTR.includes(".docx") && ACCEPTED_FILE_TYPES_ATTR.includes(DOCX_MIME));
  });
  it("5–7. fake extension / wrong MIME / non-DOCX zip / bad bytes are rejected", async () => {
    const docx = await makeDocx([{ kind: "p", text: "hello" }]);
    const pdf = GOOD_PDF();
    const exe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(validateDocumentFile({ name: "virus.docx", type: DOCX_MIME, size: exe.byteLength, head: exe.slice(0, 16) }, UPLOAD_LIMITS).ok, false, "MZ bytes with .docx");
    assert.equal(validateDocumentFile({ name: "paper.pdf", type: "application/pdf", size: docx.byteLength, head: docx.slice(0, 16) }, UPLOAD_LIMITS).ok, false, "docx bytes as .pdf");
    assert.equal(validateDocumentFile({ name: "paper.docx", type: "application/pdf", size: docx.byteLength, head: docx.slice(0, 16) }, UPLOAD_LIMITS).ok, false, "docx with pdf MIME");
    assert.equal(validateDocumentFile({ name: "paper.doc", type: "application/msword", size: docx.byteLength, head: docx.slice(0, 16) }, UPLOAD_LIMITS).ok, false, "legacy .doc");
    assert.equal(validateDocumentFile({ name: "a.pdf", type: "application/octet-stream", size: pdf.byteLength, head: pdf.slice(0, 16) }, UPLOAD_LIMITS).ok, false, "octet-stream only tolerated for docx");
    assert.equal(validateDocumentFile({ name: "a.zip", type: "application/zip", size: docx.byteLength, head: docx.slice(0, 16) }, UPLOAD_LIMITS).ok, false);
  });
  it("uploaded DOCX is stored with a .docx key and the validated MIME; analysis_enabled decides pending vs skipped", async () => {
    const id = await upload("syllabus.docx", await makeDocx([{ kind: "p", text: "x" }]), "application/octet-stream");
    const doc = (await getDocumentById(bob.db, id))!;
    assert.ok(doc.storage_key.endsWith(`${id}.docx`), doc.storage_key);
    assert.equal(doc.mime_type, DOCX_MIME);
    assert.equal(doc.processing_status, "pending");
    const off = await upload("s.pdf", GOOD_PDF(), "application/pdf", { analysisEnabled: false });
    assert.equal((await getDocumentById(bob.db, off))!.processing_status, "skipped");
  });

  // ------------------------------------------------------ migration / RLS (8–17 are in db:test; API-level checks here)
  it("students cannot read document_extractions or extraction data (RLS), and student_documents has no text", async () => {
    const id = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    await setPublicationStatusForAdmin(adminCtx(bob), { documentId: id, status: "published" });
    const r = await processDocumentForAdmin(pctx(bob), id);
    assert.ok(r.ok, JSON.stringify(r));
    const { data, error } = await alice.db.from("document_extractions").select("*");
    assert.ok(error || (data ?? []).length === 0, "student must see nothing");
    const { data: sd } = await alice.db.from("student_documents").select("*").eq("id", id).maybeSingle();
    assert.ok(sd, "published doc visible to student");
    assert.equal("extracted_text" in (sd as object), false);
    assert.equal("storage_key" in (sd as object), false);
  });

  // ------------------------------------------------------ processing paths (18–25)
  it("18. text PDF → ready, pdf_native, stats persisted, publication untouched", async () => {
    const id = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    const r = await processDocumentForAdmin(pctx(bob), id);
    assert.ok(r.ok && r.status === "ready", JSON.stringify(r));
    assert.equal(r.extraction.method, "pdf_native");
    assert.equal(r.extraction.pageCount, 2);
    const doc = (await getDocumentById(bob.db, id))!;
    assert.equal(doc.processing_status, "ready");
    assert.equal(doc.publication_status, "draft");
    assert.equal(doc.error_message, null);
    const ex = (await getExtractionByDocumentId(bob.db, id))!;
    assert.equal(ex.extraction_status, "completed");
    assert.ok(ex.extracted_text!.includes("MODULE 2"));
    assert.equal(ex.character_count, ex.extracted_text!.length);
    assert.ok(ex.word_count > 40 && ex.text_quality_score! >= 50);
    assert.equal(ex.source_sha256, doc.sha256);
    assert.ok(isAnalysisReady(doc, ex, LIMITS.minQualityScore));
  });
  it("19. DOCX → docx_native with headings/numbering preserved", async () => {
    const bytes = await makeDocx([{ kind: "h", text: "MODULE 1" }, { kind: "ol", items: SYLLABUS_LINES.slice(2, 6) }, { kind: "p", text: SYLLABUS_LINES.join(" ") }]);
    const id = await upload("s.docx", bytes, DOCX_MIME);
    const r = await processDocumentForAdmin(pctx(bob), id);
    assert.ok(r.ok && r.extraction.method === "docx_native", JSON.stringify(r));
    const ex = (await getExtractionByDocumentId(bob.db, id))!;
    assert.ok(ex.extracted_text!.startsWith("MODULE 1\n\n1. "), ex.extracted_text!.slice(0, 60));
    assert.equal(ex.page_count, null);
  });
  it("20/21/22. image → OCR; scanned PDF → OCR fallback; text PDF never calls OCR", async () => {
    const calls = { n: 0 };
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    const img = await upload("scan.png", png, "image/png");
    let r = await processDocumentForAdmin(pctx(bob, { ocr: okOcr(calls) }), img);
    assert.ok(r.ok && r.extraction.method === "ocr" && r.extraction.ocrPages === 1, JSON.stringify(r));
    assert.equal(calls.n, 1);
    const scan = await upload("scan.pdf", makeImageOnlyPdf(2), "application/pdf");
    r = await processDocumentForAdmin(pctx(bob, { ocr: okOcr(calls) }), scan);
    assert.ok(r.ok && r.extraction.method === "ocr" && r.extraction.ocrPages === 2, JSON.stringify(r));
    assert.equal(calls.n, 2);
    const text = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    r = await processDocumentForAdmin(pctx(bob, { ocr: okOcr(calls) }), text);
    assert.ok(r.ok && r.extraction.method === "pdf_native");
    assert.equal(calls.n, 2, "native text must not trigger OCR");
  });
  it("OCR needed but not configured → failed with ocr_unavailable; admin sees a clear label", async () => {
    const scan = await upload("scan.pdf", makeImageOnlyPdf(1), "application/pdf");
    const r = await processDocumentForAdmin(pctx(bob), scan);
    assert.deepEqual(r, { ok: false, code: "failed", errorCode: "ocr_unavailable", message: PROCESSING_ERROR_LABELS.ocr_unavailable });
    const doc = (await getDocumentById(bob.db, scan))!;
    assert.equal(doc.processing_status, "failed");
    assert.equal(doc.error_message, PROCESSING_ERROR_LABELS.ocr_unavailable);
  });

  // ------------------------------------------------------ failure handling (26–33)
  it("26. missing object in storage → file_not_found, status failed, publication intact", async () => {
    const id = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    await setPublicationStatusForAdmin(adminCtx(bob), { documentId: id, status: "published" });
    const key = (await getDocumentById(bob.db, id))!.storage_key;
    mem.objects.delete(key);
    const r = await processDocumentForAdmin(pctx(bob), id);
    assert.ok(!r.ok && r.code === "failed" && r.errorCode === "file_not_found", JSON.stringify(r));
    const doc = (await getDocumentById(bob.db, id))!;
    assert.equal(doc.processing_status, "failed");
    assert.equal(doc.publication_status, "published");
    assert.equal((await getExtractionByDocumentId(bob.db, id))!.extraction_status, "failed");
  });
  it("storage error during download → extraction_failed, never leaves 'processing' behind", async () => {
    const id = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    mem.faults.download = true;
    const r = await processDocumentForAdmin(pctx(bob), id);
    mem.faults.download = false;
    assert.ok(!r.ok && r.code === "failed" && r.errorCode === "extraction_failed");
    assert.equal((await getDocumentById(bob.db, id))!.processing_status, "failed");
  });
  it("27. corrupted PDF → invalid_document", async () => {
    const id = await upload("s.pdf", new TextEncoder().encode("%PDF-1.4\nnot really a pdf %%EOF"), "application/pdf");
    const r = await processDocumentForAdmin(pctx(bob), id);
    assert.ok(!r.ok && r.code === "failed" && r.errorCode === "invalid_document", JSON.stringify(r));
  });
  it("28/29. OCR failure and timeout are typed; the error message never leaks internals", async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    const img = await upload("scan.png", png, "image/png");
    const broken: OcrProvider = { name: "b", extractText: async () => { throw new Error("secret=xyz"); } };
    let r = await processDocumentForAdmin(pctx(bob, { ocr: broken }), img);
    assert.ok(!r.ok && r.code === "failed" && r.errorCode === "ocr_failed");
    assert.ok(!JSON.stringify(r).includes("xyz"));
    const slow: ProcessingContext["extract"] = (p) => new Promise((resolve, reject) => {
      p.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      setTimeout(() => resolve({ method: "ocr", text: "x", pageCount: 1, ocrPages: 1, characterCount: 1, wordCount: 1, qualityScore: 100 }), 5_000);
    });
    const id = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    r = await processDocumentForAdmin(pctx(bob, { limits: { ...LIMITS, timeoutMs: 50 }, extract: slow }), id);
    assert.ok(!r.ok && r.code === "failed" && r.errorCode === "timeout", JSON.stringify(r));
    assert.equal((await getDocumentById(bob.db, id))!.error_message, PROCESSING_ERROR_LABELS.timeout);
  });
  it("30. concurrent processing → already_processing (DB-level claim)", async () => {
    const id = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    let release!: () => void;
    const gate = new Promise<void>((res) => (release = res));
    const slow: ProcessingContext["extract"] = async (p) => {
      await gate;
      const { extractDocument } = await import("@/lib/extraction");
      return extractDocument(p);
    };
    const first = processDocumentForAdmin(pctx(bob, { extract: slow }), id);
    await new Promise((r) => setTimeout(r, 150));
    assert.equal((await getDocumentById(bob.db, id))!.processing_status, "processing");
    const second = await processDocumentForAdmin(pctx(bob), id);
    assert.deepEqual(second, { ok: false, code: "already_processing", message: PROCESSING_MESSAGES.alreadyProcessing });
    release();
    const r = await first;
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal((await getDocumentById(bob.db, id))!.processing_status, "ready");
  });
  it("31/32. retry after failure succeeds; reprocess replaces (one extraction row per document)", async () => {
    const scan = await upload("scan.pdf", makeImageOnlyPdf(1), "application/pdf");
    assert.equal((await processDocumentForAdmin(pctx(bob), scan)).ok, false);
    const retry = await processDocumentForAdmin(pctx(bob, { ocr: okOcr() }), scan);
    assert.ok(retry.ok && retry.extraction.method === "ocr");
    const again = await processDocumentForAdmin(pctx(bob, { ocr: okOcr() }), scan);
    assert.ok(again.ok);
    const { data } = await bob.db.from("document_extractions").select("id").eq("document_id", scan);
    assert.equal(data!.length, 1);
    const err = (await getExtractionByDocumentId(bob.db, scan))!;
    assert.equal(err.error_code, null);
    assert.equal(err.error_message, null);
  });
  it("33. failed processing keeps the original object and publication status", async () => {
    const id = await upload("s.pdf", makeImageOnlyPdf(1), "application/pdf");
    await setPublicationStatusForAdmin(adminCtx(bob), { documentId: id, status: "published" });
    const key = (await getDocumentById(bob.db, id))!.storage_key;
    await processDocumentForAdmin(pctx(bob), id);
    assert.ok(mem.objects.has(key));
    assert.equal((await getDocumentById(bob.db, id))!.publication_status, "published");
  });
  it("skipped (analysis disabled) documents are never processed; unknown ids → not found", async () => {
    const off = await upload("s.pdf", GOOD_PDF(), "application/pdf", { analysisEnabled: false });
    assert.deepEqual(await processDocumentForAdmin(pctx(bob), off), { ok: false, code: "not_analysable", message: PROCESSING_MESSAGES.notAnalysable });
    assert.equal((await getDocumentById(bob.db, off))!.processing_status, "skipped");
    assert.deepEqual(await processDocumentForAdmin(pctx(bob), crypto.randomUUID()), { ok: false, code: "not_found", message: PROCESSING_MESSAGES.notFound });
    assert.deepEqual(await processDocumentForAdmin(pctx(bob), "1 or 1=1"), { ok: false, code: "not_found", message: PROCESSING_MESSAGES.notFound });
    const noStorage = await processDocumentForAdmin(pctx(bob, { storage: null }), await upload("s.pdf", GOOD_PDF(), "application/pdf"));
    assert.ok(!noStorage.ok && noStorage.code === "storage_unavailable");
  });

  // ------------------------------------------------------ security (34–38)
  it("34/35. a student cannot process or read extractions; nothing leaks", async () => {
    const id = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    await setPublicationStatusForAdmin(adminCtx(bob), { documentId: id, status: "published" });
    const before = mem.downloads.length;
    const r = await processDocumentForAdmin(pctx(alice), id);
    assert.deepEqual(r, { ok: false, code: "not_found", message: PROCESSING_MESSAGES.notFound });
    assert.equal(mem.downloads.length, before, "student must not cause a storage read");
    assert.equal((await getDocumentById(bob.db, id))!.processing_status, "pending");
    const d = await getDocumentExtractionForAdmin({ db: alice.db }, id);
    assert.deepEqual(d, { ok: false, message: PROCESSING_MESSAGES.notFound });
    const { data: leak } = await alice.db.from("document_extractions").select("extracted_text");
    assert.equal((leak ?? []).length, 0);
  });
  it("36/37. results carry no storage key or provider details; download happened server-side by key", async () => {
    const id = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    const r = await processDocumentForAdmin(pctx(bob), id);
    const doc = (await getDocumentById(bob.db, id))!;
    assert.ok(!JSON.stringify(r).includes(doc.storage_key));
    assert.ok(mem.downloads.includes(doc.storage_key));
    const detail = await getDocumentExtractionForAdmin({ db: bob.db }, id);
    assert.ok(detail.ok && detail.text!.includes("MODULE 1") && detail.extraction!.status === "completed");
  });
  it("batch lookup for the admin list returns one summary per processed document", async () => {
    const a = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    const b = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    await processDocumentForAdmin(pctx(bob), a);
    const map = await listExtractionsByDocumentIds(bob.db, [a, b]);
    assert.equal(map.size, 1);
    assert.equal(map.get(a)!.extraction_status, "completed");
    assert.equal(await listExtractionsByDocumentIds(bob.db, []).then((m) => m.size), 0);
  });

  // ------------------------------------------------------ limits (39–43)
  it("39–43. page / character limits fail clearly (no truncation); OCR page budget enforced", async () => {
    const big = await upload("s.pdf", makePdf([["a"], ["b"], ["c"]]), "application/pdf");
    let r = await processDocumentForAdmin(pctx(bob, { limits: { ...LIMITS, maxPages: 2 } }), big);
    assert.ok(!r.ok && r.code === "failed" && r.errorCode === "too_many_pages");
    const text = await upload("s.pdf", GOOD_PDF(), "application/pdf");
    r = await processDocumentForAdmin(pctx(bob, { limits: { ...LIMITS, maxCharacters: 100 } }), text);
    assert.ok(!r.ok && r.code === "failed" && r.errorCode === "too_much_text", JSON.stringify(r));
    assert.equal((await getExtractionByDocumentId(bob.db, text))!.extracted_text, null, "never store truncated text");
    const scan = await upload("scan.pdf", makeImageOnlyPdf(3), "application/pdf");
    r = await processDocumentForAdmin(pctx(bob, { ocr: okOcr(), limits: { ...LIMITS, maxOcrPages: 2 } }), scan);
    assert.ok(!r.ok && r.code === "failed" && r.errorCode === "too_many_pages");
    assert.ok(new ExtractionError("timeout", "x") instanceof Error);
  });
});
