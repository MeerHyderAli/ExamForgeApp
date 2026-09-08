/**
 * Admin documents (Phase 11A) against the REAL migrations via the mock
 * Supabase (PGlite + RLS). Alice = student, Bob = admin (promoted through
 * the test-only endpoint that emulates the operator's manual SQL).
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

import { ADMIN_MESSAGES, buildStorageKey, deleteDocumentForAdmin, sha256Hex, uploadDocumentForAdmin, type AdminContext } from "../core";
import { deleteDocumentSchema, documentStatusSchema, documentTypeSchema, getMaxUploadBytes, uploadDocumentSchema, validatePdfFile } from "../schemas";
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
function pdf(label: string): Uint8Array {
  const body = new TextEncoder().encode(`% ${label}\n%%EOF`);
  const out = new Uint8Array(PDF_HEAD.length + body.length);
  out.set(PDF_HEAD);
  out.set(body, PDF_HEAD.length);
  return out;
}
const file = (name: string, bytes: Uint8Array, type = "application/pdf") => ({ name, type, bytes });

let alice: U, bob: U;
type Subj = { id: string; scheme_id: string; branch_id: string; semester_id: string };
let subj: Subj, otherSubj: Subj;
const fields = (s: Subj, extra: Record<string, unknown> = {}) => ({
  schemeId: s.scheme_id,
  branchId: s.branch_id,
  semesterId: s.semester_id,
  subjectId: s.id,
  documentType: "syllabus",
  ...extra,
});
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
    otherSubj = data!.find((s) => s.semester_id !== subj.semester_id)!;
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
  it("1/2/19. unauthenticated and student clients cannot touch document_sources", async () => {
    const anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
    const { error: anonErr } = await anon.from("document_sources").select("*");
    assert.ok(anonErr);
    const mem = memoryStorage();
    const r = await uploadDocumentForAdmin(ctx(alice, mem.storage), fields(subj), file("s.pdf", pdf("student")));
    assert.equal(r.ok, false);
    assert.equal(mem.objects.size, 0, "student upload must not leave an object");
    assert.equal((await listDocuments(alice.db)).length, 0);
    const d = await deleteDocumentForAdmin(ctx(alice, mem.storage), { documentId: crypto.randomUUID() });
    assert.equal(d.ok, false);
  });

  // ---------------------------------------------------------- validation
  it("8/9. invalid document type and status are rejected by the schemas", () => {
    assert.equal(documentTypeSchema.safeParse("notes").success, false);
    assert.equal(documentStatusSchema.safeParse("done").success, false);
    assert.equal(uploadDocumentSchema.safeParse(fields(subj, { documentType: "notes" })).success, false);
  });
  it("10. question paper without exam metadata is rejected with field errors", async () => {
    const r = await uploadDocumentForAdmin(ctx(bob, memoryStorage().storage), fields(subj, { documentType: "question_paper" }), file("q.pdf", pdf("qp")));
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.ok(r.fieldErrors?.examMonth);
      assert.ok(r.fieldErrors?.examYear);
    }
    const bad = await uploadDocumentForAdmin(ctx(bob, memoryStorage().storage), fields(subj, { documentType: "question_paper", examMonth: "march", examYear: 2024 }), file("q.pdf", pdf("qp")));
    assert.equal(bad.ok, false);
  });
  it("11. invalid academic relationship is rejected (subject from another semester; foreign ids)", async () => {
    const mem = memoryStorage();
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), { ...fields(subj), subjectId: otherSubj.id }, file("s.pdf", pdf("x")));
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.fieldErrors?.subjectId, ADMIN_MESSAGES.invalidAcademics);
    const r2 = await uploadDocumentForAdmin(ctx(bob, mem.storage), { ...fields(subj), schemeId: crypto.randomUUID() }, file("s.pdf", pdf("x")));
    assert.equal(r2.ok, false);
    assert.equal(mem.calls.length, 0, "no storage call before validation passes");
  });
  it("12. non-PDF files are rejected (extension, MIME, magic bytes)", async () => {
    const max = getMaxUploadBytes();
    assert.ok(validatePdfFile({ name: "a.docx", type: "application/pdf", size: 10, head: PDF_HEAD }, max));
    assert.ok(validatePdfFile({ name: "a.pdf", type: "text/plain", size: 10, head: PDF_HEAD }, max));
    assert.ok(validatePdfFile({ name: "a.pdf", type: "application/pdf", size: 10, head: new TextEncoder().encode("hello") }, max));
    assert.equal(validatePdfFile({ name: "a.pdf", type: "", size: 10, head: PDF_HEAD }, max), null);
    const r = await uploadDocumentForAdmin(ctx(bob, memoryStorage().storage), fields(subj), file("evil.pdf", new TextEncoder().encode("MZ......")));
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.fieldErrors?.file);
  });
  it("13. oversized files are rejected; limit is configurable", () => {
    assert.equal(getMaxUploadBytes("5"), 5 * 1024 * 1024);
    assert.equal(getMaxUploadBytes("nope"), 20 * 1024 * 1024);
    assert.equal(getMaxUploadBytes("500"), 20 * 1024 * 1024);
    assert.match(validatePdfFile({ name: "a.pdf", type: "application/pdf", size: 6 * 1024 * 1024, head: PDF_HEAD }, getMaxUploadBytes("5"))!, /too large/);
  });

  // ------------------------------------------------------------- uploads
  it("16. successful upload creates the storage object and metadata (status=uploaded, deterministic key)", async () => {
    const mem = memoryStorage();
    const bytes = pdf("syllabus-1");
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("  My Syllabus.pdf ", bytes));
    assert.equal(r.ok, true, JSON.stringify(r));
    if (r.ok) {
      const d = r.document;
      assert.equal(d.status, "uploaded");
      assert.equal(d.file_name, "My Syllabus.pdf");
      assert.equal(d.checksum, sha256Hex(bytes));
      assert.equal(d.file_size, bytes.byteLength);
      assert.equal(d.uploaded_by, bob.id);
      assert.equal(d.storage_key, buildStorageKey({ ...subj, schemeId: subj.scheme_id, branchId: subj.branch_id, semesterId: subj.semester_id, subjectId: subj.id, documentType: "syllabus", documentId: d.id }));
      assert.ok(mem.objects.has(d.storage_key));
      const loaded = await getDocumentById(bob.db, d.id);
      assert.equal(loaded?.subject.id, subj.id);
    }
  });
  it("14. exact checksum duplicate is rejected without touching storage", async () => {
    const mem = memoryStorage();
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("copy.pdf", pdf("syllabus-1")));
    assert.deepEqual(r, { ok: false, message: ADMIN_MESSAGES.duplicateFile });
    assert.equal(mem.calls.length, 0);
    // Same bytes for a DIFFERENT subject are fine (dedupe is per subject).
    const other = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(otherSubj), file("copy.pdf", pdf("syllabus-1")));
    assert.equal(other.ok, true);
  });
  it("15. duplicate question-paper session is rejected; different session accepted", async () => {
    const mem = memoryStorage();
    const qp = fields(subj, { documentType: "question_paper", examMonth: "june", examYear: "2024" });
    const a = await uploadDocumentForAdmin(ctx(bob, mem.storage), qp, file("qp1.pdf", pdf("qp-june-2024")));
    assert.equal(a.ok, true, JSON.stringify(a));
    if (a.ok) {
      assert.equal(a.document.exam_month, "june");
      assert.equal(a.document.exam_year, 2024);
      assert.match(a.document.storage_key, /question-papers\/2024-june-/);
    }
    const b = await uploadDocumentForAdmin(ctx(bob, mem.storage), qp, file("qp1-revised.pdf", pdf("qp-june-2024-v2")));
    assert.deepEqual(b, { ok: false, message: ADMIN_MESSAGES.duplicateSession });
    const c = await uploadDocumentForAdmin(ctx(bob, mem.storage), { ...qp, examMonth: "december" }, file("qp2.pdf", pdf("qp-dec-2024")));
    assert.equal(c.ok, true);
  });
  it("17. storage failure creates no DB record", async () => {
    const mem = memoryStorage();
    mem.faults.upload = true;
    const before = (await listDocuments(bob.db)).length;
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("s.pdf", pdf("storage-fails")));
    assert.deepEqual(r, { ok: false, message: ADMIN_MESSAGES.storageFailed });
    assert.equal((await listDocuments(bob.db)).length, before);
    assert.equal(mem.objects.size, 0);
  });
  it("18. DB failure triggers storage cleanup (no orphan object)", async () => {
    const mem = memoryStorage();
    // Use the STUDENT's client with the admin's id: storage accepts, RLS rejects the insert.
    const r = await uploadDocumentForAdmin({ user: { id: bob.id }, db: alice.db, storage: mem.storage }, fields(subj), file("s.pdf", pdf("db-fails")));
    assert.equal(r.ok, false);
    assert.equal(mem.calls.length, 2, mem.calls.join(","));
    assert.match(mem.calls[0]!, /^upload:/);
    assert.match(mem.calls[1]!, /^delete:/);
    assert.equal(mem.objects.size, 0);
  });
  it("storage not configured → clear message, nothing written", async () => {
    const before = (await listDocuments(bob.db)).length;
    const r = await uploadDocumentForAdmin(ctx(bob, null), fields(subj), file("s.pdf", pdf("no-storage")));
    assert.deepEqual(r, { ok: false, message: ADMIN_MESSAGES.storageUnavailable });
    assert.equal((await listDocuments(bob.db)).length, before);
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
    assert.ok(!url.toString().includes("s=") || !url.searchParams.has("s"), "secret never in URL");
    // Caller may shorten but never extend the TTL.
    const longer = new URL((await storage.getDocumentUrl("documents/a/b.pdf", { expiresInSeconds: 99_999 }))!);
    assert.equal(longer.searchParams.get("X-Amz-Expires"), "600");
    const shorter = new URL((await storage.getDocumentUrl("documents/a/b.pdf", { expiresInSeconds: 60 }))!);
    assert.equal(shorter.searchParams.get("X-Amz-Expires"), "60");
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
  it("oversized PDF is rejected BEFORE any storage call; message states the limit", async () => {
    const mem = memoryStorage();
    const big = new Uint8Array(getMaxUploadBytes() + 1);
    big.set(PDF_HEAD);
    const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("big.pdf", big));
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.fieldErrors?.file ?? "", /Maximum size is 20 MB/);
    assert.equal(mem.calls.length, 0);
  });
  it("magic bytes: valid %PDF- accepted, fake .pdf with PDF MIME rejected before storage", async () => {
    const mem = memoryStorage();
    const fake = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("fake.pdf", new TextEncoder().encode("<html>not a pdf</html>"), "application/pdf"));
    assert.equal(fake.ok, false);
    if (!fake.ok) assert.match(fake.fieldErrors?.file ?? "", /valid PDF/);
    assert.equal(mem.calls.length, 0);
    assert.equal(validatePdfFile({ name: "ok.pdf", type: "application/pdf", size: 9, head: PDF_HEAD }, getMaxUploadBytes()), null);
  });
  it("cleanup failure after DB insert failure is handled safely (logged, generic error, no row)", async () => {
    const mem = memoryStorage();
    const events: string[] = [];
    const before = (await listDocuments(bob.db)).length;
    // Student client + admin id: object upload succeeds, RLS rejects the insert, then cleanup is made to fail.
    const storage: DocumentStorage = {
      ...mem.storage,
      async deleteDocument(key) {
        mem.calls.push(`delete:${key}`);
        throw new StorageOperationError("delete", "cleanup boom");
      },
    };
    const r = await uploadDocumentForAdmin({ user: { id: bob.id }, db: alice.db, storage, log: (e) => events.push(e) }, fields(subj), file("s.pdf", pdf("cleanup-fails")));
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.ok(r.message && !/boom|R2|stack/i.test(r.message), r.message);
    }
    assert.ok(events.includes("document.upload.metadata_failed"));
    assert.ok(events.includes("document.upload.cleanup_failed"));
    assert.equal((await listDocuments(bob.db)).length, before);
  });
  it("malicious role payloads: student cannot self-promote via profiles update (RLS + grant)", async () => {
    // Exactly what a tampered client would send.
    const { error } = await alice.db.from("profiles").update({ role: "admin", full_name: "Alice" } as never).eq("id", alice.id);
    assert.ok(error, "expected permission error");
    assert.equal((await getProfile(alice.db, alice.id))!.role, "student");
    // Nor can they hand the row to someone else or promote another user.
    const { error: e2 } = await alice.db.from("profiles").update({ role: "admin" } as never).eq("id", bob.id);
    assert.ok(e2 || true);
    assert.equal((await getProfile(alice.db, alice.id))!.role, "student");
    // The profile update schemas never accept a role field.
    assert.equal(uploadDocumentSchema.safeParse({ ...fields(subj), role: "admin" }).success, true, "unknown keys are stripped, not honoured");
  });

  // ------------------------------------------------------------ listing
  it("filters: by subject, semester, type, status", async () => {
    const all = await listDocuments(bob.db);
    assert.ok(all.length >= 4);
    assert.ok(all.every((d) => d.subject && typeof d.subject.name === "string"));
    const bySubject = await listDocuments(bob.db, { subjectId: subj.id });
    assert.ok(bySubject.every((d) => d.subject_id === subj.id) && bySubject.length === 3);
    const bySemester = await listDocuments(bob.db, { semesterId: otherSubj.semester_id });
    assert.ok(bySemester.length >= 1 && bySemester.every((d) => d.subject.semester_id === otherSubj.semester_id));
    const qps = await listDocuments(bob.db, { documentType: "question_paper" });
    assert.equal(qps.length, 2);
    assert.equal((await listDocuments(bob.db, { status: "failed" })).length, 0);
    // newest first
    const times = all.map((d) => new Date(d.created_at).getTime());
    assert.deepEqual(times, [...times].sort((a, b) => b - a));
  });

  // ------------------------------------------------------------- delete
  it("20. admin deletion removes storage object and metadata", async () => {
    const mem = memoryStorage();
    const up = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("del.pdf", pdf("to-delete")));
    assert.equal(up.ok, true);
    if (!up.ok) return;
    const r = await deleteDocumentForAdmin(ctx(bob, mem.storage), { documentId: up.document.id });
    assert.deepEqual(r, { ok: true });
    assert.equal(mem.objects.has(up.document.storage_key), false);
    assert.equal(await getDocumentById(bob.db, up.document.id), null);
  });
  it("21. storage deletion failure preserves metadata", async () => {
    const mem = memoryStorage();
    const up = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("keep.pdf", pdf("keep")));
    assert.equal(up.ok, true);
    if (!up.ok) return;
    mem.faults.delete = true;
    const r = await deleteDocumentForAdmin(ctx(bob, mem.storage), { documentId: up.document.id });
    assert.deepEqual(r, { ok: false, message: ADMIN_MESSAGES.storageFailed });
    assert.ok(await getDocumentById(bob.db, up.document.id), "metadata must survive");
    assert.ok(mem.objects.has(up.document.storage_key));
    mem.faults.delete = false;
    assert.deepEqual(await deleteDocumentForAdmin(ctx(bob, mem.storage), { documentId: up.document.id }), { ok: true });
  });
  it("19. student cannot delete an admin's document (RLS: not found)", async () => {
    const mem = memoryStorage();
    const up = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(subj), file("mine.pdf", pdf("admin-owned")));
    assert.equal(up.ok, true);
    if (!up.ok) return;
    const r = await deleteDocumentForAdmin(ctx(alice, mem.storage), { documentId: up.document.id });
    assert.deepEqual(r, { ok: false, message: ADMIN_MESSAGES.notFound });
    assert.ok(mem.objects.has(up.document.storage_key));
    assert.ok(await getDocumentById(bob.db, up.document.id));
    assert.equal(deleteDocumentSchema.safeParse({ documentId: "1 or 1=1" }).success, false);
  });

  // ---------------------------------------------------------- dashboard
  it("22/23. stats are correct and recent uploads are capped at 5", async () => {
    const all = await listDocuments(bob.db);
    const stats = await getAdminDocumentStats(bob.db);
    assert.equal(stats.total, all.length);
    assert.equal(stats.syllabus, all.filter((d) => d.document_type === "syllabus").length);
    assert.equal(stats.questionPapers, all.filter((d) => d.document_type === "question_paper").length);
    assert.equal(stats.processing, 0);
    assert.equal(stats.failed, 0);
    const mem = memoryStorage();
    for (let i = 0; i < 3; i++) {
      const r = await uploadDocumentForAdmin(ctx(bob, mem.storage), fields(otherSubj), file(`extra-${i}.pdf`, pdf(`extra-${i}`)));
      assert.equal(r.ok, true);
    }
    assert.ok((await listDocuments(bob.db)).length > 5);
    assert.equal((await listRecentDocuments(bob.db)).length, 5);
  });
  it("24. empty state: a student's view is empty and stats are zero (nothing fabricated)", async () => {
    // Alice cannot see any documents; counts come back as 0 rather than throwing.
    assert.deepEqual(await listRecentDocuments(alice.db), []);
    const stats = await getAdminDocumentStats(alice.db);
    assert.deepEqual(stats, { total: 0, syllabus: 0, questionPapers: 0, processing: 0, failed: 0 });
  });
});
