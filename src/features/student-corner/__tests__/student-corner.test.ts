/**
 * Student Corner foundation (Phase 11A.1) against the REAL migrations via
 * the mock Supabase (PGlite + RLS). Alice = onboarded student, Carol =
 * student in another semester, Bob = admin who uploads/publishes. Storage is
 * an in-memory adapter — no Cloudflare credentials involved.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;

import { setPublicationStatusForAdmin, uploadDocumentForAdmin, type AdminContext } from "@/features/admin/core";
import { getDocumentById } from "@/lib/data/documents";
import { updateProfile } from "@/lib/data/profiles";
import {
  getPublishedDocumentForProfile,
  getStudentDocumentStorageKey,
  listPublishedDocumentsForProfile,
} from "@/lib/data/student-documents";
import type { DocumentStorage } from "@/lib/storage/types";

import {
  getMyResource,
  getMyResourceUrl,
  listMyResources,
  listMySubjects,
  loadStudentCorner,
  resourceFiltersSchema,
  STUDENT_MESSAGES,
  STUDENT_URL_TTL_SECONDS,
  type StudentContext,
} from "../core";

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

function memoryStorage() {
  const urls: { key: string; ttl?: number; downloadAs?: string }[] = [];
  const storage: DocumentStorage = {
    provider: "r2",
    async uploadDocument({ key }) {
      return { key };
    },
    async downloadDocument() {
      return null;
    },
    async deleteDocument() {},
    async getDocumentUrl(key, options) {
      urls.push({ key, ttl: options?.expiresInSeconds, downloadAs: options?.downloadAs });
      return `mem://${key}?sig=x`;
    },
  };
  return { storage, urls };
}

const pdfFile = (name: string, label: string) => {
  const bytes = new TextEncoder().encode(`%PDF-1.7\n% ${label}\n%%EOF`);
  return { name, type: "application/pdf", bytes };
};

type Subj = { id: string; scheme_id: string; branch_id: string; semester_id: string };
let alice: U, bob: U, carol: U;
let subj: Subj, siblingSubj: Subj, otherSubj: Subj;
let mod1: string;
const scopeOf = (s: Subj) => ({ scheme_id: s.scheme_id, branch_id: s.branch_id, semester_id: s.semester_id });
const adminCtx = (storage: DocumentStorage): AdminContext => ({ user: { id: bob.id }, db: bob.db, storage });
const sctx = (u: U, s: Subj, storage: DocumentStorage | null): StudentContext => ({ db: u.db, scope: scopeOf(s), storage });

let pubSubject: string, pubSemester: string, pubModule: string, draftIn: string, archivedIn: string, pubOther: string;

describe("Student Corner foundation (real migrations)", () => {
  let mock: ChildProcess;
  const mem = memoryStorage();
  before(async () => {
    mock = spawn("node", ["supabase/tests/mock-supabase.mjs"], { stdio: ["ignore", "pipe", "inherit"] });
    await new Promise<void>((resolve, reject) => {
      mock.stdout!.on("data", (d: Buffer) => d.toString().includes("mock supabase on") && resolve());
      mock.on("exit", (c) => reject(new Error(`mock exited ${c}`)));
      setTimeout(() => reject(new Error("mock supabase did not start")), 20_000);
    });
    alice = await signUp("alice@test.dev");
    bob = await signUp("bob@test.dev");
    carol = await signUp("carol@test.dev");
    const { data } = await alice.db.from("subjects").select("id, scheme_id, branch_id, semester_id").order("name").limit(50);
    subj = data![0]!;
    siblingSubj = data!.find((s) => s.semester_id === subj.semester_id && s.id !== subj.id)!;
    otherSubj = data!.find((s) => s.semester_id !== subj.semester_id)!;
    const { data: mods } = await alice.db.from("modules").select("id, subject_id").eq("subject_id", subj.id).order("number");
    mod1 = mods![0]!.id;
    await fetch(`${SB}/__test/set-role`, { method: "POST", body: JSON.stringify({ userId: bob.id, role: "admin" }) });
    // Onboard alice into subj's scope and carol into otherSubj's scope.
    await updateProfile(alice.db, alice.id, { ...scopeOf(subj), onboarding_completed: true });
    await updateProfile(carol.db, carol.id, { ...scopeOf(otherSubj), onboarding_completed: true });

    const up = async (fields: Record<string, unknown>, label: string) => {
      const r = await uploadDocumentForAdmin(adminCtx(mem.storage), fields, pdfFile(`${label}.pdf`, label));
      assert.equal(r.ok, true, `fixture upload failed: ${JSON.stringify(r)}`);
      return (r as { ok: true; document: { id: string } }).document.id;
    };
    const publish = async (id: string) => {
      const r = await setPublicationStatusForAdmin(adminCtx(mem.storage), { documentId: id, status: "published" });
      assert.equal(r.ok, true);
    };
    const base = (s: Subj) => ({ schemeId: s.scheme_id, branchId: s.branch_id, semesterId: s.semester_id });
    pubSubject = await up({ ...base(subj), documentType: "pyq", subjectId: subj.id, title: "PYQ 2025", examYear: 2025, examSession: "jan", adminNotes: "top secret", sourceUrl: "https://example.com/internal" }, "pubSubject");
    pubSemester = await up({ ...base(subj), documentType: "syllabus", title: "Semester syllabus" }, "pubSemester");
    pubModule = await up({ ...base(subj), documentType: "important_questions", subjectId: subj.id, moduleId: mod1, title: "IQ module 1" }, "pubModule");
    draftIn = await up({ ...base(subj), documentType: "pyq", subjectId: subj.id, title: "Draft PYQ" }, "draftIn");
    archivedIn = await up({ ...base(subj), documentType: "pyq", subjectId: siblingSubj.id, title: "Archived PYQ" }, "archivedIn");
    pubOther = await up({ ...base(otherSubj), documentType: "syllabus", title: "Other semester syllabus" }, "pubOther");
    for (const id of [pubSubject, pubSemester, pubModule, pubOther]) await publish(id);
    await publish(archivedIn);
    const r = await setPublicationStatusForAdmin(adminCtx(mem.storage), { documentId: archivedIn, status: "archived" });
    assert.equal(r.ok, true);
  });
  after(() => mock?.kill());

  // -------------------------------------------------------------- scoping
  it("38/39/40. student sees only PUBLISHED documents of their own scheme/branch/semester", async () => {
    const r = await listMyResources(sctx(alice, subj, null));
    assert.equal(r.ok, true);
    const ids = (r as { ok: true; items: { id: string }[] }).items.map((d) => d.id).sort();
    assert.deepEqual(ids, [pubSubject, pubSemester, pubModule].sort());
  });
  it("36/37. drafts and archived documents are invisible; published ones are accessible", async () => {
    assert.equal(await getPublishedDocumentForProfile(alice.db, scopeOf(subj), draftIn), null);
    assert.equal(await getPublishedDocumentForProfile(alice.db, scopeOf(subj), archivedIn), null);
    assert.ok(await getPublishedDocumentForProfile(alice.db, scopeOf(subj), pubSubject));
    assert.deepEqual(await getMyResource(sctx(alice, subj, null), draftIn), { ok: false, message: STUDENT_MESSAGES.notFound });
  });
  it("41. guessing an ID from another scope yields the same 'not found' as a missing id", async () => {
    const other = await getMyResource(sctx(alice, subj, null), pubOther);
    const missing = await getMyResource(sctx(alice, subj, null), crypto.randomUUID());
    const garbage = await getMyResource(sctx(alice, subj, null), "1 or 1=1");
    assert.deepEqual(other, missing);
    assert.deepEqual(garbage, missing);
    // carol (other semester) sees her own published doc, never alice's
    const c = await listMyResources(sctx(carol, otherSubj, null));
    assert.deepEqual((c as { ok: true; items: { id: string }[] }).items.map((d) => d.id), [pubOther]);
  });
  it("client-supplied scope cannot widen the query: the database enforces the profile scope", async () => {
    // Alice's context is forged with carol's scope — the view still returns only alice's rows.
    const forged = await listPublishedDocumentsForProfile(alice.db, scopeOf(otherSubj));
    assert.deepEqual(forged, []);
    assert.equal(await getPublishedDocumentForProfile(alice.db, scopeOf(otherSubj), pubOther), null);
    // A student who is not onboarded sees nothing even with a plausible scope.
    const dave = await signUp("dave@test.dev");
    assert.deepEqual(await listPublishedDocumentsForProfile(dave.db, scopeOf(subj)), []);
    // Anonymous: no access at all.
    const anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
    const { error } = await anon.from("student_documents").select("*");
    assert.ok(error);
  });

  // ------------------------------------------------------------ filtering
  it("42. subject filter returns only that subject's documents; type and module filters narrow further", async () => {
    const bySubject = await listMyResources(sctx(alice, subj, null), { subjectId: subj.id });
    assert.deepEqual((bySubject as { ok: true; items: { id: string }[] }).items.map((d) => d.id).sort(), [pubSubject, pubModule].sort());
    const byType = await listMyResources(sctx(alice, subj, null), { documentType: "syllabus" });
    assert.deepEqual((byType as { ok: true; items: { id: string }[] }).items.map((d) => d.id), [pubSemester]);
    const byModule = await listMyResources(sctx(alice, subj, null), { subjectId: subj.id, moduleId: mod1 });
    assert.deepEqual((byModule as { ok: true; items: { id: string }[] }).items.map((d) => d.id), [pubModule]);
    const sibling = await listMyResources(sctx(alice, subj, null), { subjectId: siblingSubj.id });
    assert.deepEqual((sibling as { ok: true; items: unknown[] }).items, [], "archived sibling doc must not appear");
  });
  it("43. includeSemesterWide adds semester-level documents, distinguishable by subject_id === null", async () => {
    const r = await listMyResources(sctx(alice, subj, null), { subjectId: subj.id, includeSemesterWide: true });
    assert.equal(r.ok, true);
    const items = (r as { ok: true; items: { id: string; subject_id: string | null }[] }).items;
    assert.deepEqual(items.map((d) => d.id).sort(), [pubSubject, pubModule, pubSemester].sort());
    const semesterWide = items.filter((d) => d.subject_id === null).map((d) => d.id);
    assert.deepEqual(semesterWide, [pubSemester]);
    // with a type filter the semester-wide part is filtered too
    const typed = await listMyResources(sctx(alice, subj, null), { subjectId: subj.id, includeSemesterWide: true, documentType: "pyq" });
    assert.deepEqual((typed as { ok: true; items: { id: string }[] }).items.map((d) => d.id), [pubSubject]);
  });
  it("filters are validated: unknown keys, bad ids and unknown types are rejected", () => {
    assert.equal(resourceFiltersSchema.safeParse({ publicationStatus: "draft" }).success, false);
    assert.equal(resourceFiltersSchema.safeParse({ schemeId: "x" }).success, false);
    assert.equal(resourceFiltersSchema.safeParse({ documentType: "notes" }).success, false);
    assert.equal(resourceFiltersSchema.safeParse({ subjectId: "1 or 1=1" }).success, false);
    assert.equal(resourceFiltersSchema.safeParse({ documentType: "pyq", limit: 20 }).success, true);
  });

  // ---------------------------------------------------------- safe DTOs
  it("20/44. student responses never contain admin notes, source URL, storage key, hash, uploader, processing or status fields", async () => {
    const admin = (await getDocumentById(bob.db, pubSubject))!;
    assert.equal(admin.admin_notes, "top secret");
    const r = await getMyResource(sctx(alice, subj, null), pubSubject);
    assert.equal(r.ok, true);
    const item = (r as { ok: true; item: Record<string, unknown> }).item;
    const json = JSON.stringify(item);
    for (const k of ["admin_notes", "source_url", "storage_key", "storage_provider", "sha256", "uploaded_by", "error_message", "original_filename", "processing_status", "analysis_enabled", "publication_status"]) {
      assert.ok(!(k in item), `${k} leaked`);
      assert.ok(!json.includes(k), `${k} leaked in JSON`);
    }
    assert.ok(!json.includes("top secret") && !json.includes("example.com/internal"));
    assert.equal(item.title, "PYQ 2025");
    assert.equal(item.exam_year, 2025);
    assert.equal(item.document_type, "pyq");
    // Even a direct query naming the column fails: the view has no such column.
    const { error } = await alice.db.from("student_documents").select("id, admin_notes" as "id").eq("id", pubSubject);
    assert.ok(error, "selecting admin_notes through the student view must fail");
  });
  it("students cannot write through the view or the base table", async () => {
    const { error: e1 } = await alice.db.from("student_documents").update({ title: "hacked" } as never).eq("id", pubSubject);
    assert.ok(e1);
    const { data: e2 } = await alice.db.from("document_sources").update({ publication_status: "archived" }).eq("id", pubSubject).select();
    const { data: still } = await alice.db.from("document_sources").update({ analysis_enabled: false } as never).eq("id", pubSubject).select();
    assert.deepEqual(e2 ?? [], [], "RLS must hide the row from a student UPDATE");
    assert.deepEqual(still ?? [], []);
    assert.equal((await getDocumentById(bob.db, pubSubject))!.publication_status, "published");
    assert.equal((await getDocumentById(bob.db, pubSubject))!.title, "PYQ 2025");
  });

  // ---------------------------------------------------------- signed URLs
  it("45. signed URL for a published in-scope document: short TTL, key never returned", async () => {
    const r = await getMyResourceUrl(sctx(alice, subj, mem.storage), pubSubject);
    assert.equal(r.ok, true);
    const last = mem.urls.at(-1)!;
    assert.equal(last.ttl, STUDENT_URL_TTL_SECONDS);
    assert.ok(last.key.startsWith("documents/"));
    assert.equal((r as { ok: true; url: string }).url, `mem://${last.key}?sig=x`);
    const item = (await getMyResource(sctx(alice, subj, mem.storage), pubSubject)) as { ok: true; item: Record<string, unknown> };
    assert.ok(!("storage_key" in item.item));
  });
  it("46/47. no URL for drafts, archived documents, other-scope documents, unknown ids, non-onboarded or anonymous callers", async () => {
    const before = mem.urls.length;
    for (const id of [draftIn, archivedIn, pubOther, crypto.randomUUID(), "nope"]) {
      assert.deepEqual(await getMyResourceUrl(sctx(alice, subj, mem.storage), id), { ok: false, message: STUDENT_MESSAGES.notFound }, id);
    }
    // key resolver itself refuses (defence in depth, independent of the view query)
    assert.equal(await getStudentDocumentStorageKey(alice.db, draftIn), null);
    assert.equal(await getStudentDocumentStorageKey(alice.db, pubOther), null);
    assert.equal(await getStudentDocumentStorageKey(carol.db, pubSubject), null);
    assert.ok(await getStudentDocumentStorageKey(carol.db, pubOther));
    const dave = await signUp("dave2@test.dev");
    assert.equal(await getStudentDocumentStorageKey(dave.db, pubSubject), null);
    const anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
    const { error } = await anon.rpc("get_student_document_key", { doc_id: pubSubject });
    assert.ok(error);
    assert.equal(mem.urls.length, before, "storage must not be asked to sign anything");
  });
  it("storage not configured → clear message, still authorization-checked first", async () => {
    assert.deepEqual(await getMyResourceUrl(sctx(alice, subj, null), pubSubject), { ok: false, message: STUDENT_MESSAGES.storageUnavailable });
    assert.deepEqual(await getMyResourceUrl(sctx(alice, subj, null), draftIn), { ok: false, message: STUDENT_MESSAGES.notFound });
  });

  // -------------------------------------------------- page load (11A.2)
  it("loadStudentCorner: resources + subject tree, both scoped to the student's semester; storage key absent", async () => {
    const data = await loadStudentCorner(sctx(alice, subj, null));
    assert.equal(data.resources.ok, true);
    assert.equal(data.subjects.ok, true);
    const res = (data.resources as { ok: true; items: Record<string, unknown>[] }).items;
    assert.deepEqual(res.map((d) => d.id).sort(), [pubSubject, pubSemester, pubModule].sort());
    assert.ok(!JSON.stringify(data).includes("documents/"), "storage key must not be in the page payload");
    assert.ok(!JSON.stringify(data).includes("storage_key"));
    const tree = (data.subjects as { ok: true; items: { id: string; semester_id: string; modules: { id: string }[] }[] }).items;
    assert.ok(tree.every((s) => s.semester_id === subj.semester_id));
    assert.ok(tree.find((s) => s.id === subj.id)!.modules.some((m) => m.id === mod1));
    // carol: other semester → different tree, different resources
    const c = await loadStudentCorner(sctx(carol, otherSubj, null));
    assert.deepEqual((c.resources as { ok: true; items: { id: string }[] }).items.map((d) => d.id), [pubOther]);
  });
  it("17. download disposition: attachment name derived from the title, still authorized and short-lived", async () => {
    const r = await getMyResourceUrl(sctx(alice, subj, mem.storage), pubSubject, { disposition: "download" });
    assert.equal(r.ok, true);
    const last = mem.urls.at(-1)!;
    assert.equal(last.ttl, STUDENT_URL_TTL_SECONDS);
    assert.equal(last.downloadAs, "PYQ 2025.pdf");
    const inline = await getMyResourceUrl(sctx(alice, subj, mem.storage), pubSubject);
    assert.equal(inline.ok, true);
    assert.equal(mem.urls.at(-1)!.downloadAs, undefined);
    assert.deepEqual(await getMyResourceUrl(sctx(alice, subj, mem.storage), draftIn, { disposition: "download" }), { ok: false, message: STUDENT_MESSAGES.notFound });
  });

  // ------------------------------------------------------------ subjects
  it("subjects come from the student's own semester", async () => {
    const r = await listMySubjects(sctx(alice, subj, null));
    assert.equal(r.ok, true);
    const items = (r as { ok: true; items: { semester_id: string }[] }).items;
    assert.ok(items.length >= 2 && items.every((s) => s.semester_id === subj.semester_id));
  });
});
