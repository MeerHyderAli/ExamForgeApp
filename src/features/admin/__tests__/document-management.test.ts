/**
 * Phase 11D — admin document deletion against the REAL migrations (PGlite +
 * RLS via the mock Supabase). Alice = onboarded student, Bob = admin,
 * anonymous = bare anon client. Storage is in-memory with fault injection —
 * no Cloudflare credentials anywhere.
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;

import { ADMIN_MESSAGES, deleteDocumentForAdmin, setPublicationStatusForAdmin, type AdminContext } from "../core";
import { deleteDocumentSchema } from "../schemas";
import { getMyResource, getMyResourceUrl, listMyResources, type StudentContext } from "@/features/student-corner/core";
import { createGeneration, markGenerationFailed } from "@/lib/data/important-question-generations";
import { getDocumentById } from "@/lib/data/documents";
import { updateProfile } from "@/lib/data/profiles";
import { StorageOperationError, type DocumentStorage } from "@/lib/storage/types";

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
  const calls: string[] = [];
  const faults = { delete: false };
  const storage: DocumentStorage = {
    provider: "r2",
    async uploadDocument({ key, body }) {
      objects.set(key, body);
      return { key };
    },
    async downloadDocument(key) {
      return objects.get(key) ?? null;
    },
    async deleteDocument(key) {
      calls.push(`delete:${key}`);
      if (faults.delete) throw new StorageOperationError("delete", "boom: AKIA-SECRET-should-not-leak");
      objects.delete(key); // idempotent: missing key is fine
    },
    async getDocumentUrl(key) {
      return `mem://${key}`;
    },
  };
  return { storage, objects, calls, faults };
}

let alice: U, bob: U, anon: ReturnType<typeof createSupabase<Database>>;
type Subj = { id: string; scheme_id: string; branch_id: string; semester_id: string };
let subj: Subj, otherSubj: Subj;
let mod1: string;
let keyN = 0;

const actx = (u: U, storage: DocumentStorage | null): AdminContext => ({ user: { id: u.id }, db: u.db, storage, log: () => {} });
const scopeOf = (s: Subj) => ({ scheme_id: s.scheme_id, branch_id: s.branch_id, semester_id: s.semester_id });
const sctx = (u: U, storage: DocumentStorage | null): StudentContext => ({ db: u.db, scope: scopeOf(subj), storage });

/** Insert a document directly (as admin) and optionally its extraction. Returns id + key. */
async function seedDoc(over: Partial<Database["public"]["Tables"]["document_sources"]["Insert"]> & { text?: string | null } = {}) {
  const { text = "MODULE 1\n1. Explain ADTs.", ...doc } = over;
  const storage_key = `documents/test/${crypto.randomUUID()}.pdf`;
  const { data, error } = await bob.db
    .from("document_sources")
    .insert({
      scheme_id: subj.scheme_id,
      branch_id: subj.branch_id,
      semester_id: subj.semester_id,
      subject_id: subj.id,
      document_type: "pyq",
      title: `Doc ${++keyN}`,
      original_filename: "f.pdf",
      storage_key,
      file_size: 100,
      mime_type: "application/pdf",
      uploaded_by: bob.id,
      processing_status: text === null ? "pending" : "ready",
      publication_status: "published",
      sha256: crypto.randomUUID().replace(/-/g, "").padEnd(64, "0"),
      ...doc,
    })
    .select("id")
    .single();
  assert.ifError(error);
  if (text !== null) {
    const { error: e2 } = await bob.db.from("document_extractions").insert({
      document_id: data!.id,
      extraction_status: "completed",
      extraction_method: "pdf_native",
      extracted_text: text,
      character_count: text.length,
      word_count: 4,
      text_quality_score: 90,
      processed_at: new Date().toISOString(),
      source_sha256: "b".repeat(64),
    });
    assert.ifError(e2);
  }
  return { id: data!.id, storageKey: storage_key };
}

async function seedQuestion(over: Partial<Database["public"]["Tables"]["important_questions"]["Insert"]> = {}) {
  const { data, error } = await bob.db
    .from("important_questions")
    .insert({
      scheme_id: subj.scheme_id,
      branch_id: subj.branch_id,
      semester_id: subj.semester_id,
      subject_id: subj.id,
      module_id: mod1,
      question: `Question ${++keyN}: explain the concept in detail with examples.`,
      priority: "important",
      source_type: "admin_manual",
      publication_status: "published",
      created_by: bob.id,
      ...over,
    })
    .select("id")
    .single();
  assert.ifError(error);
  return data!.id;
}

const extractionCount = async (documentId: string) => (await bob.db.from("document_extractions").select("id").eq("document_id", documentId)).data?.length ?? 0;

describe("Admin document management — delete (Phase 11D)", () => {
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
    anon = createSupabase<Database>(SB, "anon", { auth: { persistSession: false } });
    await fetch(`${SB}/__test/set-role`, { method: "POST", body: JSON.stringify({ userId: bob.id, role: "admin" }) });
    const { data } = await alice.db.from("subjects").select("id, scheme_id, branch_id, semester_id").order("name").limit(50);
    subj = data![0]!;
    otherSubj = data!.find((s) => s.semester_id !== subj.semester_id)!;
    const { data: mods } = await alice.db.from("modules").select("id, subject_id").eq("subject_id", subj.id).order("number");
    mod1 = mods![0]!.id;
    await updateProfile(alice.db, alice.id, { ...scopeOf(subj), onboarding_completed: true });
  });
  after(() => mock?.kill());

  it("4/5. invalid UUID and unknown document are rejected safely; storage untouched", async () => {
    const mem = memoryStorage();
    assert.equal(deleteDocumentSchema.safeParse({ documentId: "nope" }).success, false);
    assert.equal(deleteDocumentSchema.safeParse({ documentId: crypto.randomUUID(), extra: 1 }).success, false, "strict");
    const bad = await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: "not-a-uuid" });
    assert.deepEqual(bad, { ok: false, code: "not_found", message: ADMIN_MESSAGES.notFound });
    const missing = await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: crypto.randomUUID() });
    assert.deepEqual(missing, { ok: false, code: "not_found", message: ADMIN_MESSAGES.notFound });
    assert.equal(mem.calls.length, 0);
  });

  it("1/6/7/10/11. admin deletes: row gone, extraction cascaded, R2 called with the server-side key, key absent from result", async () => {
    const mem = memoryStorage();
    const doc = await seedDoc();
    mem.objects.set(doc.storageKey, new Uint8Array([1]));
    assert.equal(await extractionCount(doc.id), 1);

    const r = await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: doc.id });
    assert.equal(r.ok, true, JSON.stringify(r));
    if (!r.ok) return;
    assert.equal(r.storageCleanup, "deleted");
    assert.equal(r.documentId, doc.id);
    assert.equal(JSON.stringify(r).includes(doc.storageKey), false, "storage key must never be in the result");
    assert.equal(JSON.stringify(r).includes("documents/"), false);
    assert.deepEqual(mem.calls, [`delete:${doc.storageKey}`]);
    assert.equal(mem.objects.has(doc.storageKey), false);
    assert.equal(await getDocumentById(bob.db, doc.id), null);
    assert.equal(await extractionCount(doc.id), 0, "extraction cascaded");
  });

  it("2/3. student and anonymous cannot delete (core → not found; direct DELETE → 0 rows); nothing changes", async () => {
    const mem = memoryStorage();
    const doc = await seedDoc();
    const s = await deleteDocumentForAdmin(actx(alice, mem.storage), { documentId: doc.id });
    assert.deepEqual(s, { ok: false, code: "not_found", message: ADMIN_MESSAGES.notFound });
    const { data: sd, error: se } = await alice.db.from("document_sources").delete().eq("id", doc.id).select();
    assert.equal(sd?.length ?? 0, 0, se?.message);
    const { data: ad } = await anon.from("document_sources").delete().eq("id", doc.id).select();
    assert.equal(ad?.length ?? 0, 0);
    const { data: ex } = await alice.db.from("document_extractions").delete().eq("document_id", doc.id).select();
    assert.equal(ex?.length ?? 0, 0);
    assert.ok(await getDocumentById(bob.db, doc.id), "still exists");
    assert.equal(await extractionCount(doc.id), 1);
    assert.equal(mem.calls.length, 0, "no storage call for unauthorised callers");
  });

  it("8/9. questions generated from the document keep their text (source link nulled); unrelated questions and run history untouched", async () => {
    const mem = memoryStorage();
    const doc = await seedDoc();
    const unrelatedDoc = await seedDoc({ document_type: "important_questions", subject_id: subj.id });
    const run = await createGeneration(bob.db, { schemeId: subj.scheme_id, branchId: subj.branch_id, semesterId: subj.semester_id, subjectId: subj.id, requestedBy: bob.id, inputHash: "e".repeat(64), promptVersion: "iq-v1", syllabusDocumentCount: 1, pyqDocumentCount: 1 });
    assert.ok(run);
    await markGenerationFailed(bob.db, run!.id, "generation_failed");
    const linked = await seedQuestion({ source_type: "ai_generated", source_document_id: doc.id, generation_run_id: run!.id, publication_status: "published" });
    const manual = await seedQuestion({ source_type: "admin_manual" });
    const fromOther = await seedQuestion({ source_type: "document_extracted", source_document_id: unrelatedDoc.id });

    const r = await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: doc.id });
    assert.equal(r.ok, true, JSON.stringify(r));

    const { data: q } = await bob.db.from("important_questions").select("id, source_document_id, generation_run_id, publication_status").in("id", [linked, manual, fromOther]);
    const byId = new Map(q!.map((x) => [x.id, x]));
    assert.equal(byId.size, 3, "no question was deleted");
    assert.equal(byId.get(linked)!.source_document_id, null, "link to the deleted source nulled");
    assert.equal(byId.get(linked)!.generation_run_id, run!.id);
    assert.equal(byId.get(linked)!.publication_status, "published", "published question stays published");
    assert.equal(byId.get(fromOther)!.source_document_id, unrelatedDoc.id, "unrelated link intact");
    const { data: g } = await bob.db.from("important_question_generations").select("id").eq("id", run!.id);
    assert.equal(g!.length, 1, "generation history retained");
    assert.ok(await getDocumentById(bob.db, unrelatedDoc.id), "independent important-question document untouched");
  });

  it("deletion is refused while a generation is pending/processing for the document's subject", async () => {
    const mem = memoryStorage();
    const doc = await seedDoc();
    const run = await createGeneration(bob.db, { schemeId: subj.scheme_id, branchId: subj.branch_id, semesterId: subj.semester_id, subjectId: subj.id, requestedBy: bob.id, inputHash: "a".repeat(64), promptVersion: "iq-v1", syllabusDocumentCount: 1, pyqDocumentCount: 1 });
    assert.ok(run);
    const blocked = await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: doc.id });
    assert.deepEqual(blocked, { ok: false, code: "already_generating", message: ADMIN_MESSAGES.deleteBlockedGenerating });
    assert.ok(await getDocumentById(bob.db, doc.id));
    assert.equal(mem.calls.length, 0);
    // A run for another subject does not block; once the run ends deletion proceeds.
    await markGenerationFailed(bob.db, run!.id, "generation_failed");
    const ok = await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: doc.id });
    assert.equal(ok.ok, true);
  });

  it("12. double deletion: second call is a safe not-found and storage is not called again", async () => {
    const mem = memoryStorage();
    const doc = await seedDoc();
    const first = await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: doc.id });
    assert.equal(first.ok, true);
    const second = await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: doc.id });
    assert.deepEqual(second, { ok: false, code: "not_found", message: ADMIN_MESSAGES.notFound });
    assert.equal(mem.calls.length, 1);
    // Storage delete itself is idempotent for a missing key.
    await mem.storage.deleteDocument(doc.storageKey);
  });

  it("13. concurrent deletes of the same document: exactly one succeeds, one R2 call", async () => {
    const mem = memoryStorage();
    const doc = await seedDoc();
    const [a, b] = await Promise.all([deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: doc.id }), deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: doc.id })]);
    assert.equal([a, b].filter((r) => r.ok).length, 1, JSON.stringify([a, b]));
    assert.equal(mem.calls.length, 1);
  });

  it("14/15. Student Corner: a published document disappears and no new signed URL can be minted after deletion", async () => {
    const mem = memoryStorage();
    const doc = await seedDoc({ publication_status: "published" });
    const before = await listMyResources(sctx(alice, mem.storage));
    assert.equal(before.ok && before.items.some((d) => d.id === doc.id), true, "visible before");
    const urlBefore = await getMyResourceUrl(sctx(alice, mem.storage), doc.id);
    assert.equal(urlBefore.ok, true);

    const r = await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: doc.id });
    assert.equal(r.ok, true);
    const after = await listMyResources(sctx(alice, mem.storage));
    assert.equal(after.ok && after.items.some((d) => d.id === doc.id), false, "gone after");
    const detail = await getMyResource(sctx(alice, mem.storage), doc.id);
    assert.equal(detail.ok, false);
    const urlAfter = await getMyResourceUrl(sctx(alice, mem.storage), doc.id);
    assert.equal(urlAfter.ok, false);
    if (!urlAfter.ok) assert.equal(JSON.stringify(urlAfter).includes(doc.storageKey), false);
  });

  it("16/17. R2 failure after DB deletion: row stays deleted, result is honest, nothing internal leaks", async () => {
    const mem = memoryStorage();
    mem.faults.delete = true;
    const logged: string[] = [];
    const doc = await seedDoc();
    const c: AdminContext = { ...actx(bob, mem.storage), log: (e) => logged.push(e) };
    const r = await deleteDocumentForAdmin(c, { documentId: doc.id });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.storageCleanup, "failed");
    const json = JSON.stringify(r);
    assert.equal(json.includes("AKIA"), false);
    assert.equal(json.includes("boom"), false);
    assert.equal(json.includes(doc.storageKey), false);
    assert.equal(await getDocumentById(bob.db, doc.id), null, "not resurrected");
    assert.ok(logged.includes("document.delete.orphaned_object"), "orphan logged server-side");
    assert.equal(mem.calls.length, 1);
  });

  it("storage unconfigured: DB row deleted, cleanup reported as unconfigured (no crash)", async () => {
    const doc = await seedDoc();
    const r = await deleteDocumentForAdmin(actx(bob, null), { documentId: doc.id });
    assert.equal(r.ok && r.storageCleanup === "unconfigured", true, JSON.stringify(r));
    assert.equal(await getDocumentById(bob.db, doc.id), null);
  });

  it("archive → restore → publish lifecycle; restored documents are hidden from students until republished; extraction kept", async () => {
    const mem = memoryStorage();
    const doc = await seedDoc({ publication_status: "published" });
    assert.equal((await setPublicationStatusForAdmin(actx(bob, mem.storage), { documentId: doc.id, status: "archived" })).ok, true);
    const restored = await setPublicationStatusForAdmin(actx(bob, mem.storage), { documentId: doc.id, status: "draft" });
    assert.equal(restored.ok, true, JSON.stringify(restored));
    const list = await listMyResources(sctx(alice, mem.storage));
    assert.equal(list.ok && list.items.some((d) => d.id === doc.id), false, "draft is not student-visible");
    assert.equal(await extractionCount(doc.id), 1, "extraction preserved through archive/restore");
    assert.equal((await setPublicationStatusForAdmin(actx(bob, mem.storage), { documentId: doc.id, status: "published" })).ok, true);
    const again = await listMyResources(sctx(alice, mem.storage));
    assert.equal(again.ok && again.items.some((d) => d.id === doc.id), true);
    const denied = await setPublicationStatusForAdmin(actx(alice, mem.storage), { documentId: doc.id, status: "archived" });
    assert.equal(denied.ok, false);
    assert.equal(mem.calls.length, 0, "lifecycle changes never touch storage");
  });

  it("scope sanity: deleting a document in another semester's scope is still admin-only and does not affect this scope", async () => {
    const mem = memoryStorage();
    const other = await seedDoc({ scheme_id: otherSubj.scheme_id, branch_id: otherSubj.branch_id, semester_id: otherSubj.semester_id, subject_id: otherSubj.id });
    const mine = await seedDoc();
    assert.equal((await deleteDocumentForAdmin(actx(bob, mem.storage), { documentId: other.id })).ok, true);
    assert.ok(await getDocumentById(bob.db, mine.id));
  });
});
