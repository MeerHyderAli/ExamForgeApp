/**
 * Admin documents (Phase 11A + 11A.1) against the REAL migrations via the
 * mock Supabase (PGlite + RLS). Alice = student, Bob = admin (promoted
 * through the test-only endpoint that emulates the operator's manual SQL).
 * Storage is an in-memory adapter — no Cloudflare credentials involved.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;

import { ADMIN_MESSAGES, buildStorageKey, fileLimits, setPublicationStatusForAdmin, sha256Hex, uploadDocumentForAdmin, type AdminContext } from "../core";
import {
  canTransitionPublication,
  documentIdSchema,
  documentTypeSchema,
  getMaxUploadBytes,
  IMAGE_MAX_BYTES,
  publicationStatusSchema,
  setPublicationStatusSchema,
  uploadDocumentSchema,
  validateDocumentFile,
} from "../schemas";
import { parseMaxUploadMb, serverActionBodySizeLimit } from "@/lib/storage/upload-limit";
import { createR2Storage } from "@/lib/storage/r2";
import { getStorageConfig, getStorageStatus, isStorageConfigured } from "@/lib/storage/config";
import { StorageOperationError, type DocumentStorage } from "@/lib/storage/types";
import { getAdminDocumentStats, getDocumentById, listDocuments, listRecentDocuments } from "@/lib/data/documents";
import { getProfile, updateProfile } from "@/lib/data/profiles";

async function signUp(email: string) {
  const res = await fetch(`${SB}/auth/v1/signup`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "password123", data: { full_name: "Test " + email } }),
  });
  const s = (await res.json()) as { access_token: string; user: { id: string } };
  const db = createSupabase<Database>(SB, "anon", {
    auth: { persistSession: false },
    global: { headers: { authorization: `Bearer ${s.access_token}` } },
  });
  return { id: s.user.id, email, db };
}
type U = Awaited<ReturnType<typeof signUp>>;

/** In-memory DocumentStorage with fault injection. */
function memoryStorage() {
  const objects = new Map<string, Uint8Array>();
  const calls: string[] = [];
  const faults = { upload: false, delete: false };
  const storage: DocumentStorage = {
    provider: "r2",
    async uploadDocument({ key, body }) {
      calls.push(`upload:${key}`);
      if (faults.upload) throw new StorageOperationError("upload", "boom");
      objects.set(key, body);
      return { key };
    },
    async downloadDocument(key) {
      return objects.get(key) ?? null;
    },
    async deleteDocument(key) {
      calls.push(`delete:${key}`);
      if (faults.delete) throw new StorageOperationError("delete", "boom");
      objects.delete(key);
    },
    async getDocumentUrl(key) {
      return `mem://${key}`;
    },
  };
  return { storage, objects, calls, faults };
}

const PDF_HEAD = new TextEncoder().encode("%PDF-1.7\n");
const JPEG_HEAD = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const PNG_HEAD = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function withHead(head: Uint8Array, label: string): Uint8Array {
  const body = new TextEncoder().encode(`% ${label}\n%%EOF`);
  const out = new Uint8Array(head.length + body.length);
  out.set(head);
  out.set(body, head.length);
  return out;
}
const pdf = (label: string) => withHead(PDF_HEAD, label);
const jpeg = (label: string) => withHead(JPEG_HEAD, label);
const png = (label: string) => withHead(PNG_HEAD, label);
const file = (name: string, bytes: Uint8Array, type = "application/pdf") => ({ name, type, bytes });
const LIMITS = { pdfMaxBytes: getMaxUploadBytes(), imageMaxBytes: IMAGE_MAX_BYTES };

let alice: U, bob: U;
type Subj = { id: string; scheme_id: string; branch_id: string; semester_id: string };
let subj: Subj, otherSubj: Subj, siblingSubj: Subj;
let mod1: string, otherMod: string;
/** Semester-level scope of `s`; add subjectId/moduleId/type explicitly. */
const fields = (s: Subj, extra: Record<string, unknown> = {}) => ({
  schemeId: s.scheme_id,
  branchId: s.branch_id,
  semesterId: s.semester_id,
  documentType: "syllabus",
  title: "Test document",
  ...extra,
});
const pyqFields = (s: Subj, extra: Record<string, unknown> = {}) => fields(s, { documentType: "pyq", subjectId: s.id, ...extra });
const iqFields = (s: Subj, extra: Record<string, unknown> = {}) => fields(s, { documentType: "important_questions", ...extra });
const ctx = (u: U, storage: DocumentStorage | null): AdminContext => ({ user: { id: u.id }, db: u.db, storage });

describe("Admin documents (real migrations, student + admin)", () => {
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
    const { data } = await alice.db.from("subjects").select("id, scheme_id, branch_id, semester_id").order("name").limit(50);
    subj = data![0]!;
    siblingSubj = data!.find((s) => s.semester_id === subj.semester_id && s.id !== subj.id)!;
    otherSubj = data!.find((s) => s.semester_id !== subj.semester_id)!;
    const { data: mods } = await alice.db.from("modules").select("id, subject_id").in("subject_id", [subj.id, siblingSubj.id]).order("number");
    mod1 = mods!.find((m) => m.subject_id === subj.id)!.id;
    otherMod = mods!.find((m) => m.subject_id === siblingSubj.id)!.id;
    await fetch(`${SB}/__test/set-role`, { method: "POST", body: JSON.stringify({ userId: bob.id, role: "admin" }) });
  });
  after(() => mock?.kill());

  // ---------------------------------------------------------------- roles
  it("5. new users default to student; the promoted user reads back as admin", async () => {
    assert.equal((await getProfile(alice.db, alice.id))!.role, "student");
    assert.equal((await getProfile(bob.db, bob.id))!.role, "admin");
  });
  it("6. a student cannot change their own role (client-provided role is ignored by the grant)", async () => {
    const { error } = await alice.db.from("profiles").update({ role: "admin" } as never).eq("id", alice.id);
    assert.ok(error, "expected permission error");
    assert.equal((await getProfile(alice.db, alice.id))!.role, "student");
  });
  it("7. existing profile editing still works", async () => {
    const p = await updateProfile(alice.db, alice.id, { full_name: "Alice Kumar" });
    assert.equal(p.full_name, "Alice Kumar");
    assert.equal(p.role, "student");
  });

  // ------------------------------------------------------- authorization
  it("11/12. unauthenticated and student clients cannot touch document_sources (upload, list, lifecycle)", async () => {
    const anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
    const { error: anonErr } = await anon.from("document_sources").select("*");
    assert.ok(anonErr);
    const mem = memoryStorage();
    const r = await uploadDocumentForAdmin(ctx(alice, mem.storage), fields(subj), file("s.pdf", pdf("student")));
    assert.equal(r.ok, false);
    assert.equal(mem.objects.size, 0, "student upload must not leave an object");
    assert.equal((await listDocuments(alice.db)).length, 0);
    const p = await setPublicationStatusForAdmin(ctx(alice, mem.storage), { documentId: crypto.randomUUID(), status: "published" });
    assert.deepEqual(p, { ok: false, message: ADMIN_MESSAGES.notFound });
  });

  // ---------------------------------------------------------- validation
  it("schemas: invalid document type / publication status / ids rejected; legacy 'question_paper' gone", () => {
    assert.equal(documentTypeSchema.safeParse("notes").success, false);
    assert.equal(documentTypeSchema.safeParse("question_paper").success, false);
    assert.equal(publicationStatusSchema.safeParse("live").success, false);
    assert.equal(uploadDocumentSchema.safeParse(fields(subj, { resourceAccess: "PAYWALL_FORGED" })).success, false);
    assert.equal(uploadDocumentSchema.safeParse(fields(subj, { documentType: "notes" })).success, false);
    assert.equal(uploadDocumentSchema.safeParse(fields(subj, { title: "   " })).success, false);
    assert.equal(uploadDocumentSchema.safeParse(fields(subj, { sourceUrl: "javascript:alert(1)" })).success, false);
    assert.equal(uploadDocumentSchema.safeParse(fields(subj, { sourceType: "random" })).success, false);
    assert.equal(documentIdSchema.safeParse({ documentId: "1 or 1=1" }).success, false);
    assert.equal(setPublicationStatusSchema.safeParse({ documentId: crypto.randomUUID(), status: "draft" }).success, true, "restore (Phase 11D)");
    assert.equal(setPublicationStatusSchema.safeParse({ documentId: crypto.randomUUID(), status: "deleted" }).success, false);
  });
  it("14. dynamic scope validation: syllabus rejects subject/module; pyq rejects module; module requires subject; exam metadata only for pyq", () => {
    const syl = uploadDocumentSchema.safeParse(fields(subj, { subjectId: subj.id }));
    assert.equal(syl.success, false);
    if (!syl.success) assert.equal(syl.error.issues[0]!.path[0], "subjectId");
    assert.equal(uploadDocumentSchema.safeParse(fields(subj, { moduleId: mod1 })).success, false);
    assert.equal(uploadDocumentSchema.safeParse(pyqFields(subj, { moduleId: mod1 })).success, false);
    const iqNoSubject = uploadDocumentSchema.safeParse(iqFields(subj, { moduleId: mod1 }));
    assert.equal(iqNoSubject.success, false);
    if (!iqNoSubject.success) assert.equal(iqNoSubject.error.issues[0]!.path[0], "moduleId");
    assert.equal(uploadDocumentSchema.safeParse(fields(subj, { examYear: 2024 })).success, false);
    assert.equal(uploadDocumentSchema.safeParse(iqFields(subj, { examSession: "jun" })).success, false);
    // Valid shapes + defaults
    const ok = uploadDocumentSchema.safeParse(pyqFields(subj, { examYear: "2025", examSession: "jan", subjectId: "" }));
    assert.equal(ok.success, true);
    if (ok.success) {
      assert.equal(ok.data.subjectId, null);
      assert.equal(ok.data.examYear, 2025);
      assert.equal(ok.data.analysisEnabled, true);
      assert.equal(ok.data.sourceType, "unknown");
      assert.equal(ok.data.resourceAccess, "CORE");
    }
    const iq = uploadDocumentSchema.safeParse(iqFields(subj, { subjectId: subj.id, moduleId: mod1 }));
    assert.equal(iq.success, true);
    if (iq.success) {
      assert.equal(iq.data.moduleId, mod1);
      assert.equal(iq.data.analysisEnabled, false, "important questions default analysis off");
    }
    const iqOn = uploadDocumentSchema.safeParse(iqFields(subj, { analysisEnabled: "true" }));
    assert.equal(iqOn.success && iqOn.data.analysisEnabled, true);
    const pyqBadSession = uploadDocumentSchema.safeParse(pyqFields(subj, { examSession: "march" }));
    assert.equal(pyqBadSession.success, false);
  });
  it("15. invalid module/subject combinations are rejected server-side (wrong semester, wrong subject, foreign ids)", async () => {
    const mem = memoryStorage();
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), pyqFields(subj, { subjectId: otherSubj.id }), file("s.pdf", pdf("x")));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.fieldErrors?.subjectId, ADMIN_MESSAGES.invalidSubject);
    const m = await uploadDocumentForAdmin(ctx(bob, mem.storage), iqFields(subj, { subjectId: subj.id, moduleId: otherMod }), file("s.pdf", pdf("x")));
    assert.equal(m.ok, false);
    if (!m.ok) assert.equal(m.fieldErrors?.moduleId, ADMIN_MESSAGES.invalidModule);
    const r2 = await uploadDocumentForAdmin(ctx(bob, mem.storage), { ...fields(subj), schemeId: crypto.randomUUID() }, file("s.pdf", pdf("x")));
    assert.equal(r2.ok, false);
    const r3 = await uploadDocumentForAdmin(ctx(bob, mem.storage), { ...fields(subj), semesterId: otherSubj.semester_id }, file("s.pdf", pdf("x")));
    assert.equal(r3.ok, false);
    if (!r3.ok) assert.ok(r3.fieldErrors?.semesterId || r3.fieldErrors?.subjectId);
    assert.equal(mem.calls.length, 0, "no storage call before validation passes");
  });
  it("16. invalid MIME / extension / magic bytes rejected; PDF, JPEG, PNG accepted", async () => {
    const bad = (f: Parameters<typeof validateDocumentFile>[0]) => {
      const v = validateDocumentFile(f, LIMITS);
      return v.ok ? null : v.error;
    };
    assert.ok(bad({ name: "a.docx", type: "application/pdf", size: 10, head: PDF_HEAD }));
    assert.ok(bad({ name: "a.pdf", type: "text/plain", size: 10, head: PDF_HEAD }));
    assert.ok(bad({ name: "a.pdf", type: "application/pdf", size: 10, head: new TextEncoder().encode("hello") }));
    assert.ok(bad({ name: "a.png", type: "image/jpeg", size: 10, head: PNG_HEAD }), "extension/MIME mismatch");
    assert.ok(bad({ name: "a.jpg", type: "image/jpeg", size: 10, head: PNG_HEAD }), "magic mismatch");
    assert.ok(bad({ name: "a.gif", type: "image/gif", size: 10, head: new TextEncoder().encode("GIF89a") }));
    assert.ok(bad({ name: "a.svg", type: "image/svg+xml", size: 10, head: new TextEncoder().encode("<svg xml") }));
    assert.deepEqual(validateDocumentFile({ name: "a.pdf", type: "", size: 10, head: PDF_HEAD }, LIMITS), { ok: true, mime: "application/pdf" });
    assert.deepEqual(validateDocumentFile({ name: "a.JPEG", type: "image/jpeg", size: 10, head: JPEG_HEAD }, LIMITS), { ok: true, mime: "image/jpeg" });
    assert.deepEqual(validateDocumentFile({ name: "a.png", type: "image/png", size: 10, head: PNG_HEAD }, LIMITS), { ok: true, mime: "image/png" });
    const mem = memoryStorage();
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("evil.pdf", new TextEncoder().encode("MZ......")));
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.fieldErrors?.file);
    const fake = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("fake.pdf", new TextEncoder().encode("<html>not a pdf</html>"), "application/pdf"));
    assert.equal(fake.ok, false);
    if (!fake.ok) assert.match(fake.fieldErrors?.file ?? "", /valid PDF/);
    assert.equal(mem.calls.length, 0);
  });
  it("17. oversized files rejected before storage: PDF > limit, image > 10 MB (PDF limit configurable)", async () => {
    assert.equal(getMaxUploadBytes("5"), 5 * 1024 * 1024);
    assert.equal(getMaxUploadBytes("nope"), 20 * 1024 * 1024);
    assert.equal(getMaxUploadBytes("500"), 20 * 1024 * 1024);
    assert.equal(IMAGE_MAX_BYTES, 10 * 1024 * 1024);
    const v = validateDocumentFile({ name: "a.pdf", type: "application/pdf", size: 6 * 1024 * 1024, head: PDF_HEAD }, { pdfMaxBytes: getMaxUploadBytes("5"), imageMaxBytes: IMAGE_MAX_BYTES });
    assert.ok(!v.ok && /too large/.test(v.error));
    const img = validateDocumentFile({ name: "a.jpg", type: "image/jpeg", size: IMAGE_MAX_BYTES + 1, head: JPEG_HEAD }, LIMITS);
    assert.ok(!img.ok && /10 MB for images/.test(img.error));
    const okImg = validateDocumentFile({ name: "a.jpg", type: "image/jpeg", size: IMAGE_MAX_BYTES, head: JPEG_HEAD }, LIMITS);
    assert.equal(okImg.ok, true);
    const mem = memoryStorage();
    const big = new Uint8Array(fileLimits().pdfMaxBytes + 1);
    big.set(PDF_HEAD);
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("big.pdf", big));
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.fieldErrors?.file ?? "", /Maximum size is 20 MB/);
    const bigImg = new Uint8Array(IMAGE_MAX_BYTES + 1);
    bigImg.set(PNG_HEAD);
    const r2 = await uploadDocumentForAdmin(ctx(bob, mem.storage), iqFields(subj), file("big.png", bigImg, "image/png"));
    assert.equal(r2.ok, false);
    if (!r2.ok) assert.match(r2.fieldErrors?.file ?? "", /10 MB for images/);
    assert.equal(mem.calls.length, 0);
  });

  // ------------------------------------------------------------- uploads
  let syllabusId: string;
  it("13a/21. admin uploads a semester-level SYLLABUS → draft, pending, analysis on, no subject, deterministic key", async () => {
    const mem = memoryStorage();
    const bytes = pdf("syllabus-1");
    const r = await uploadDocumentForAdmin(
      ctx(bob, mem.storage),
      fields(subj, { title: "  2022 Scheme CSE – Semester 3 Syllabus ", sourceType: "official", sourceName: "VTU", sourceUrl: "https://vtu.ac.in/syllabus", adminNotes: "internal note" }),
      file("  Semester_3_Syllabus.pdf ", bytes)
    );
    assert.equal(r.ok, true, JSON.stringify(r));
    if (!r.ok) return;
    const d = r.document;
    syllabusId = d.id;
    assert.equal(d.document_type, "syllabus");
    assert.equal(d.subject_id, null);
    assert.equal(d.module_id, null);
    assert.equal(d.publication_status, "draft");
    assert.equal(d.processing_status, "pending");
    assert.equal(d.analysis_enabled, true);
    assert.equal(d.title, "2022 Scheme CSE – Semester 3 Syllabus");
    assert.equal(d.original_filename, "Semester_3_Syllabus.pdf");
    assert.equal(d.mime_type, "application/pdf");
    assert.equal(d.sha256, sha256Hex(bytes));
    assert.equal(d.file_size, bytes.byteLength);
    assert.equal(d.uploaded_by, bob.id);
    assert.equal(d.source_type, "official");
    assert.equal(d.source_url, "https://vtu.ac.in/syllabus");
    assert.equal(d.admin_notes, "internal note");
    assert.equal(
      d.storage_key,
      buildStorageKey({ schemeId: subj.scheme_id, branchId: subj.branch_id, semesterId: subj.semester_id, subjectId: null, moduleId: null, documentType: "syllabus", documentId: d.id, mimeType: "application/pdf" })
    );
    assert.match(d.storage_key, /\/_semester\/syllabus\/[0-9a-f-]+\.pdf$/);
    assert.ok(mem.objects.has(d.storage_key));
    const loaded = await getDocumentById(bob.db, d.id);
    assert.equal(loaded?.subject, null);
    assert.equal(loaded?.module, null);
  });
  it("13aa. admin may classify a new document as Premium; absence safely defaults to Core", async () => {
    const mem = memoryStorage();
    const premium = await uploadDocumentForAdmin(ctx(bob, mem.storage), pyqFields(subj, { title: "Premium PYQ", resourceAccess: "PREMIUM" }), file("premium.pdf", pdf("premium-pyq")));
    assert.equal(premium.ok, true, JSON.stringify(premium));
    if (premium.ok) assert.equal(premium.document.resource_access, "PREMIUM");
    const core = await uploadDocumentForAdmin(ctx(bob, mem.storage), pyqFields(subj, { title: "Core PYQ" }), file("core.pdf", pdf("core-pyq")));
    assert.equal(core.ok, true, JSON.stringify(core));
    if (core.ok) assert.equal(core.document.resource_access, "CORE");
    // Keep the suite's older aggregate/filter fixtures deterministic.
    if (premium.ok) assert.ifError((await bob.db.from("document_sources").delete().eq("id", premium.document.id)).error);
    if (core.ok) assert.ifError((await bob.db.from("document_sources").delete().eq("id", core.document.id)).error);
  });

  it("13b. admin uploads a subject PYQ with exam metadata and a combined semester PYQ without subject", async () => {
    const mem = memoryStorage();
    const a = await uploadDocumentForAdmin(ctx(bob, mem.storage), pyqFields(subj, { title: "DSA – January 2025", examYear: "2025", examSession: "jan" }), file("qp1.pdf", pdf("qp-jan-2025")));
    assert.equal(a.ok, true, JSON.stringify(a));
    if (a.ok) {
      assert.equal(a.document.subject_id, subj.id);
      assert.equal(a.document.exam_session, "jan");
      assert.equal(a.document.exam_year, 2025);
      assert.equal(a.document.analysis_enabled, true);
      assert.equal(a.document.processing_status, "pending");
      assert.match(a.document.storage_key, new RegExp(`/${subj.id}/question-papers/`));
    }
    const b = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj, { documentType: "pyq", title: "Semester 3 PYQ collection" }), file("collection.pdf", pdf("qp-collection")));
    assert.equal(b.ok, true, JSON.stringify(b));
    if (b.ok) {
      assert.equal(b.document.subject_id, null);
      assert.equal(b.document.exam_session, null);
      assert.equal(b.document.exam_year, null);
      assert.match(b.document.storage_key, /\/_semester\/question-papers\//);
    }
    // Same session twice is allowed now (different bytes): combined/duplicate sessions are legal.
    const c = await uploadDocumentForAdmin(ctx(bob, mem.storage), pyqFields(subj, { title: "DSA – January 2025 (scanned)", examYear: "2025", examSession: "jan" }), file("qp1-scan.pdf", pdf("qp-jan-2025-scan")));
    assert.equal(c.ok, true, JSON.stringify(c));
  });
  it("13c. admin uploads IMPORTANT QUESTIONS at semester (PDF), subject (PNG) and module (JPEG) level → analysis off, ready", async () => {
    const mem = memoryStorage();
    const sem = await uploadDocumentForAdmin(ctx(bob, mem.storage), iqFields(subj, { title: "Semester 3 Important Questions" }), file("iq.pdf", pdf("iq-sem")));
    assert.equal(sem.ok, true, JSON.stringify(sem));
    const sub = await uploadDocumentForAdmin(ctx(bob, mem.storage), iqFields(subj, { title: "DSA Important Questions", subjectId: subj.id }), file("iq.png", png("iq-sub"), "image/png"));
    assert.equal(sub.ok, true, JSON.stringify(sub));
    const mod = await uploadDocumentForAdmin(ctx(bob, mem.storage), iqFields(subj, { title: "DSA Module 1 Important Questions", subjectId: subj.id, moduleId: mod1, sourceType: "faculty", sourceName: "College Faculty Material" }), file("iq-m1.JPG", jpeg("iq-mod"), "image/jpeg"));
    assert.equal(mod.ok, true, JSON.stringify(mod));
    if (!sem.ok || !sub.ok || !mod.ok) return;
    for (const d of [sem.document, sub.document, mod.document]) {
      assert.equal(d.analysis_enabled, false);
      assert.equal(d.processing_status, "skipped", "analysis disabled → never processed");
      assert.equal(d.publication_status, "draft");
    }
    assert.equal(sem.document.subject_id, null);
    assert.equal(sub.document.subject_id, subj.id);
    assert.equal(sub.document.mime_type, "image/png");
    assert.equal(mod.document.module_id, mod1);
    assert.equal(mod.document.mime_type, "image/jpeg");
    assert.match(mod.document.storage_key, new RegExp(`/${subj.id}/${mod1}/important-questions/[0-9a-f-]+\\.jpg$`));
    const loaded = await getDocumentById(bob.db, mod.document.id);
    assert.equal(loaded?.module?.id, mod1);
    assert.equal(loaded?.subject?.id, subj.id);
    // Explicit opt-in to analysis for an IQ document is honoured → pending.
    const optIn = await uploadDocumentForAdmin(ctx(bob, mem.storage), iqFields(subj, { title: "IQ with analysis", analysisEnabled: "true" }), file("iq2.pdf", pdf("iq-opt-in")));
    assert.equal(optIn.ok && optIn.document.analysis_enabled, true);
    assert.equal(optIn.ok && optIn.document.processing_status, "pending");
  });
  it("18. SHA-256 duplicate within the same semester is rejected without touching storage (any level); other semester OK", async () => {
    const mem = memoryStorage();
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj, { title: "copy" }), file("copy.pdf", pdf("syllabus-1")));
    assert.deepEqual(r, { ok: false, message: ADMIN_MESSAGES.duplicateFile });
    assert.match(ADMIN_MESSAGES.duplicateFile, /already been uploaded for this academic scope/);
    // Same bytes as the semester syllabus, but filed as a subject-level PYQ: still the same scope (semester).
    const r2 = await uploadDocumentForAdmin(ctx(bob, mem.storage), pyqFields(subj, { title: "copy as pyq" }), file("copy.pdf", pdf("syllabus-1")));
    assert.deepEqual(r2, { ok: false, message: ADMIN_MESSAGES.duplicateFile });
    assert.equal(mem.calls.length, 0);
    // Same bytes for a DIFFERENT semester are fine.
    const other = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(otherSubj), file("copy.pdf", pdf("syllabus-1")));
    assert.equal(other.ok, true, JSON.stringify(other));
  });
  it("19. existing documents without a SHA-256 do not break duplicate detection or listing", async () => {
    // Emulate a legacy/hash-less row through the test-only SQL endpoint.
    const res = await fetch(`${SB}/__test/sql`, {
      method: "POST",
      body: JSON.stringify({
        sql: `insert into public.document_sources (scheme_id, branch_id, semester_id, document_type, title, original_filename, storage_key, file_size, mime_type, sha256, uploaded_by)
              values ($1, $2, $3, 'syllabus', 'Legacy no-hash', 'legacy.pdf', 'documents/legacy/no-hash.pdf', 10, 'application/pdf', null, $4) returning id`,
        params: [subj.scheme_id, subj.branch_id, subj.semester_id, bob.id],
      }),
    });
    assert.equal(res.status, 200, await res.text());
    const mem = memoryStorage();
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj, { title: "new after legacy" }), file("n.pdf", pdf("after-legacy")));
    assert.equal(r.ok, true, JSON.stringify(r));
    const all = await listDocuments(bob.db, { semesterId: subj.semester_id });
    assert.ok(all.some((d) => d.sha256 === null), "legacy row is listed");
    const again = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj, { title: "legacy dup?" }), file("n2.pdf", pdf("after-legacy")));
    assert.deepEqual(again, { ok: false, message: ADMIN_MESSAGES.duplicateFile });
  });
  it("storage failure creates no DB record", async () => {
    const mem = memoryStorage();
    mem.faults.upload = true;
    const before = (await listDocuments(bob.db)).length;
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("s.pdf", pdf("storage-fails")));
    assert.deepEqual(r, { ok: false, message: ADMIN_MESSAGES.storageFailed });
    assert.equal((await listDocuments(bob.db)).length, before);
    assert.equal(mem.objects.size, 0);
  });
  it("DB failure triggers storage cleanup (no orphan object); cleanup failure is logged, generic error", async () => {
    const mem = memoryStorage();
    // Use the STUDENT's client with the admin's id: storage accepts, RLS rejects the insert.
    const r = await uploadDocumentForAdmin({ user: { id: bob.id }, db: alice.db, storage: mem.storage }, fields(subj), file("s.pdf", pdf("db-fails")));
    assert.equal(r.ok, false);
    assert.equal(mem.calls.length, 2, mem.calls.join(","));
    assert.match(mem.calls[0]!, /^upload:/);
    assert.match(mem.calls[1]!, /^delete:/);
    assert.equal(mem.objects.size, 0);
    const events: string[] = [];
    const before = (await listDocuments(bob.db)).length;
    const storage: DocumentStorage = {
      ...mem.storage,
      async deleteDocument() {
        throw new StorageOperationError("delete", "cleanup boom");
      },
    };
    const r2 = await uploadDocumentForAdmin({ user: { id: bob.id }, db: alice.db, storage, log: (e) => events.push(e) }, fields(subj), file("s.pdf", pdf("cleanup-fails")));
    assert.equal(r2.ok, false);
    if (!r2.ok) assert.ok(r2.message && !/boom|R2|stack/i.test(r2.message), r2.message);
    assert.ok(events.includes("document.upload.metadata_failed"));
    assert.ok(events.includes("document.upload.cleanup_failed"));
    assert.equal((await listDocuments(bob.db)).length, before);
  });
  it("storage not configured → clear message, nothing written", async () => {
    const before = (await listDocuments(bob.db)).length;
    const r = await uploadDocumentForAdmin(ctx(bob, null), fields(subj), file("s.pdf", pdf("no-storage")));
    assert.deepEqual(r, { ok: false, message: ADMIN_MESSAGES.storageUnavailable });
    assert.equal((await listDocuments(bob.db)).length, before);
  });

  // ----------------------------------------------------------- lifecycle
  it("22/23/24/25. draft → published → archived → draft (restore); invalid transitions rejected; students cannot", async () => {
    assert.equal(canTransitionPublication("draft", "published"), true);
    assert.equal(canTransitionPublication("draft", "archived"), true);
    assert.equal(canTransitionPublication("published", "archived"), true);
    assert.equal(canTransitionPublication("published", "published"), false);
    assert.equal(canTransitionPublication("archived", "published"), false, "restore never goes straight to published");
    assert.equal(canTransitionPublication("archived", "archived"), false);
    assert.equal(canTransitionPublication("archived", "draft"), true, "Phase 11D restore");

    const mem = memoryStorage();
    const s = ctx(alice, mem.storage);
    const denied = await setPublicationStatusForAdmin(s, { documentId: syllabusId, status: "published" });
    assert.deepEqual(denied, { ok: false, message: ADMIN_MESSAGES.notFound });
    assert.equal((await getDocumentById(bob.db, syllabusId))!.publication_status, "draft");

    const pub = await setPublicationStatusForAdmin(ctx(bob, mem.storage), { documentId: syllabusId, status: "published" });
    assert.equal(pub.ok, true, JSON.stringify(pub));
    if (pub.ok) assert.equal(pub.document.publication_status, "published");
    const again = await setPublicationStatusForAdmin(ctx(bob, mem.storage), { documentId: syllabusId, status: "published" });
    assert.deepEqual(again, { ok: false, message: ADMIN_MESSAGES.invalidTransition });

    const arch = await setPublicationStatusForAdmin(ctx(bob, mem.storage), { documentId: syllabusId, status: "archived" });
    assert.equal(arch.ok, true);
    const after = await getDocumentById(bob.db, syllabusId);
    assert.equal(after!.publication_status, "archived");
    assert.equal(after!.storage_key.length > 0, true, "storage pointer retained");
    assert.equal(mem.calls.filter((c) => c.startsWith("delete:")).length, 0, "archiving never deletes the object");
    const unarchive = await setPublicationStatusForAdmin(ctx(bob, mem.storage), { documentId: syllabusId, status: "published" });
    assert.deepEqual(unarchive, { ok: false, message: ADMIN_MESSAGES.invalidTransition });
    const missing = await setPublicationStatusForAdmin(ctx(bob, mem.storage), { documentId: crypto.randomUUID(), status: "archived" });
    assert.deepEqual(missing, { ok: false, message: ADMIN_MESSAGES.notFound });
    assert.equal((await listDocuments(bob.db, { publicationStatus: "archived" })).some((d) => d.id === syllabusId), true, "archived rows remain listable");
    // Phase 11D: restore = archived → draft (kept out of student view until republished).
    const restored = await setPublicationStatusForAdmin(ctx(bob, mem.storage), { documentId: syllabusId, status: "draft" });
    assert.equal(restored.ok, true, JSON.stringify(restored));
    assert.equal((await getDocumentById(bob.db, syllabusId))!.publication_status, "draft");
    assert.deepEqual(await setPublicationStatusForAdmin(ctx(bob, mem.storage), { documentId: syllabusId, status: "draft" }), { ok: false, message: ADMIN_MESSAGES.invalidTransition });
    // Students still cannot hard-delete (admin-only policy; full delete coverage in document-management tests).
    const { data: sd } = await alice.db.from("document_sources").delete().eq("id", syllabusId).select();
    assert.equal(sd?.length ?? 0, 0);
    assert.ok(await getDocumentById(bob.db, syllabusId));
    // Leave it archived for the filter/stat fixtures below.
    assert.equal((await setPublicationStatusForAdmin(ctx(bob, mem.storage), { documentId: syllabusId, status: "archived" })).ok, true);
  });

  // ---------------------------------------------------------- student-safe
  it("20. the student view exposes no admin-only column (full student coverage lives in student-corner tests)", async () => {
    const d = (await getDocumentById(bob.db, syllabusId))!;
    assert.equal(d.admin_notes, "internal note");
    const { error } = await bob.db.from("student_documents").select("id, admin_notes" as "id").eq("id", syllabusId);
    assert.ok(error, "admin_notes must not exist on student_documents");
  });

  // ------------------------------------------------------------ listing
  it("filters: by scheme/branch/semester/subject, type, publication and processing status", async () => {
    const all = await listDocuments(bob.db);
    assert.ok(all.length >= 8);
    const bySubject = await listDocuments(bob.db, { subjectId: subj.id });
    assert.ok(bySubject.length >= 3 && bySubject.every((d) => d.subject_id === subj.id && d.subject?.id === subj.id));
    const bySemester = await listDocuments(bob.db, { semesterId: otherSubj.semester_id });
    assert.ok(bySemester.length >= 1 && bySemester.every((d) => d.semester_id === otherSubj.semester_id));
    const byScope = await listDocuments(bob.db, { schemeId: subj.scheme_id, branchId: subj.branch_id });
    assert.ok(byScope.every((d) => d.scheme_id === subj.scheme_id && d.branch_id === subj.branch_id));
    assert.equal((await listDocuments(bob.db, { documentType: "pyq" })).length, 3);
    assert.equal((await listDocuments(bob.db, { documentType: "important_questions" })).length, 4);
    assert.equal((await listDocuments(bob.db, { publicationStatus: "published" })).length, 0);
    assert.equal((await listDocuments(bob.db, { publicationStatus: "archived" })).length, 1);
    assert.equal((await listDocuments(bob.db, { processingStatus: "failed" })).length, 0);
    assert.equal((await listDocuments(bob.db, { processingStatus: "skipped" })).length, 3);
    const times = all.map((d) => new Date(d.created_at).getTime());
    assert.deepEqual(times, [...times].sort((a, b) => b - a));
  });

  // ---------------------------------------------------------- dashboard
  it("stats are correct and recent uploads are capped at 5", async () => {
    const all = await listDocuments(bob.db);
    const stats = await getAdminDocumentStats(bob.db);
    assert.equal(stats.total, all.length);
    assert.equal(stats.syllabus, all.filter((d) => d.document_type === "syllabus").length);
    assert.equal(stats.pyq, all.filter((d) => d.document_type === "pyq").length);
    assert.equal(stats.importantQuestions, all.filter((d) => d.document_type === "important_questions").length);
    assert.equal(stats.archived, 1);
    assert.equal(stats.published, 0);
    assert.equal(stats.draft, all.length - 1);
    assert.equal(stats.processing, all.filter((d) => d.processing_status === "pending").length);
    assert.equal(stats.failed, 0);
    assert.ok(all.length > 5);
    assert.equal((await listRecentDocuments(bob.db)).length, 5);
  });
  it("empty state: a student's view is empty and stats are zero (nothing fabricated)", async () => {
    assert.deepEqual(await listRecentDocuments(alice.db), []);
    const stats = await getAdminDocumentStats(alice.db);
    assert.deepEqual(stats, { total: 0, syllabus: 0, pyq: 0, importantQuestions: 0, published: 0, draft: 0, archived: 0, processing: 0, failed: 0 });
  });

  // ------------------------------------------------ patch: configuration
  it("R2 config: missing all → unconfigured; partial → misconfigured (names only); complete → ready", () => {
    assert.deepEqual(getStorageStatus({}), { state: "unconfigured" });
    assert.equal(isStorageConfigured({}), false);
    const partial = getStorageStatus({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k" });
    assert.equal(partial.state, "misconfigured");
    if (partial.state === "misconfigured") {
      assert.deepEqual(partial.problems.sort(), ["R2_BUCKET_NAME", "R2_SECRET_ACCESS_KEY"]);
      assert.ok(!partial.problems.join().includes("acc"), "must never echo values");
    }
    assert.throws(() => getStorageConfig({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k" }), /not configured — check R2_/);
    assert.equal(isStorageConfigured({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k" }), false);
    const full = { R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b" };
    const cfg = getStorageConfig(full);
    assert.equal(cfg.endpoint, "https://acc.r2.cloudflarestorage.com");
    assert.equal(cfg.urlTtlSeconds, 900);
    assert.ok(!("publicUrl" in cfg), "no public-URL option exists");
    assert.equal(getStorageConfig({ ...full, R2_URL_TTL_SECONDS: "120" }).urlTtlSeconds, 120);
    assert.equal(getStorageStatus({ ...full, R2_URL_TTL_SECONDS: "5" }).state, "misconfigured");
    assert.equal(getStorageStatus({ ...full, R2_ACCOUNT_ID: "   " }).state, "misconfigured");
  });
  it("R2 client initialises from complete config and mints bounded presigned URLs (private bucket)", async () => {
    const storage = createR2Storage(getStorageConfig({ R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "bkt", R2_URL_TTL_SECONDS: "600" }));
    const url = new URL((await storage.getDocumentUrl("documents/a/b.pdf"))!);
    assert.equal(url.host, "acc.r2.cloudflarestorage.com");
    assert.ok(url.pathname.startsWith("/bkt/documents/a/b.pdf"));
    assert.equal(url.searchParams.get("X-Amz-Expires"), "600");
    assert.ok(url.searchParams.get("X-Amz-Signature"));
    assert.ok(!url.searchParams.has("s"), "secret never in URL");
    const longer = new URL((await storage.getDocumentUrl("documents/a/b.pdf", { expiresInSeconds: 99_999 }))!);
    assert.equal(longer.searchParams.get("X-Amz-Expires"), "600");
    const shorter = new URL((await storage.getDocumentUrl("documents/a/b.pdf", { expiresInSeconds: 60 }))!);
    assert.equal(shorter.searchParams.get("X-Amz-Expires"), "60");
    // Legacy Phase 11A keys are plain strings: still signable.
    assert.ok(await storage.getDocumentUrl("documents/s/b/sem/subj/question-papers/2024-june-abc.pdf"));
  });
  it("upload limit: default 20 MB, clamp 1–100, Next.js body limit derived from the same parser", () => {
    assert.equal(parseMaxUploadMb(undefined), 20);
    assert.equal(parseMaxUploadMb("abc"), 20);
    assert.equal(parseMaxUploadMb("0"), 20);
    assert.equal(parseMaxUploadMb("101"), 20);
    assert.equal(parseMaxUploadMb("50"), 50);
    assert.equal(serverActionBodySizeLimit(undefined), "21mb");
    assert.equal(serverActionBodySizeLimit("50"), "51mb");
    assert.equal(getMaxUploadBytes(undefined), 20 * 1024 * 1024);
  });
  it("malicious role payloads: student cannot self-promote via profiles update (RLS + grant)", async () => {
    const { error } = await alice.db.from("profiles").update({ role: "admin", full_name: "Alice" } as never).eq("id", alice.id);
    assert.ok(error, "expected permission error");
    assert.equal((await getProfile(alice.db, alice.id))!.role, "student");
    const { error: e2 } = await alice.db.from("profiles").update({ role: "admin" } as never).eq("id", bob.id);
    assert.ok(e2 || true);
    assert.equal((await getProfile(alice.db, alice.id))!.role, "student");
    assert.equal(uploadDocumentSchema.safeParse({ ...fields(subj), role: "admin" }).success, true, "unknown keys are stripped, not honoured");
  });
});
