/**
 * Important Questions (Phase 11C) against the REAL migrations via the mock
 * Supabase (PGlite + RLS). Bob = admin, Alice = onboarded student in the
 * same scope, Carol = onboarded student in another semester. The AI is a
 * scripted provider on the real runtime (fallback chain, runner, Zod) —
 * no network, no credentials. Documents/extractions are seeded directly
 * as the admin (Phase 11B pipeline is tested in its own suite).
 */
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { after, before, describe, it } from "node:test";

import { createClient as createSupabase } from "@supabase/supabase-js";

import type { Database } from "@/types/database";

process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;

import { getAiConfig } from "@/lib/ai/config";
import { AIAuthenticationError, AIProviderError, AITimeoutError } from "@/lib/ai/errors";
import { createAiRuntime } from "@/lib/ai/factory";
import { silentAiLogger } from "@/lib/ai/logger";
import type { AIProvider } from "@/lib/ai/types";
import { getGenerationById } from "@/lib/data/important-question-generations";
import { getImportantQuestionById, listImportantQuestions } from "@/lib/data/important-questions";
import { updateProfile } from "@/lib/data/profiles";
import { STUDENT_FORBIDDEN_FIELDS } from "@/types/important-question";

import {
  archiveQuestionsForAdmin,
  buildSourceTexts,
  computeInputHash,
  createQuestionForAdmin,
  deleteDraftQuestionsForAdmin,
  generateQuestionsForAdmin,
  getGenerationForAdmin,
  listMyImportantQuestions,
  listMySubjectsWithModules,
  loadGenerationSources,
  publishQuestionsForAdmin,
  unpublishQuestionsForAdmin,
  updateQuestionForAdmin,
  type AdminQuestionContext,
} from "../core";
import { dedupeQuestions, isNearDuplicate, normalizeQuestion, similarity } from "../dedupe";
import { IMPORTANT_QUESTION_MESSAGES } from "../errors";
import { createImportantQuestionSchema, generateImportantQuestionsSchema, marksSchema, questionTextSchema, updateImportantQuestionSchema } from "../schemas";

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

// ------------------------------------------------------------ scripted AI
type Behaviour = "ok" | "server" | "auth" | "timeout" | "malformed" | "bad_module" | "duplicates" | "empty";
let behaviour: Behaviour = "ok";
let providerCalls = 0;
let lastPrompt = "";
const Q = {
  adt: "Explain the concept of abstract data types with suitable examples.",
  arrays: "Define arrays and describe row-major and column-major representation.",
  stack: "Write a C program to implement a stack using arrays and explain push and pop operations.",
  lists: "Compare singly, doubly and circular linked lists with diagrams.",
};
const scripted: AIProvider = {
  name: "gemini",
  model: "scripted",
  async complete({ messages }) {
    providerCalls++;
    lastPrompt = messages.user;
    if (behaviour === "server") throw new AIProviderError("gemini: 503", { provider: "gemini", status: 503 });
    if (behaviour === "auth") throw new AIAuthenticationError("gemini: 401 key=SECRET", { provider: "gemini", status: 401 });
    if (behaviour === "timeout") throw new AITimeoutError("gemini: timeout", { provider: "gemini" });
    if (behaviour === "malformed") return { text: "Here are the questions: 1) ...", model: "scripted" };
    const m1 = [
      { question: Q.adt, marks: 10, priority: "very_important", confidence: 88, evidence: "Asked in Dec 2023 and Jun 2024" },
      { question: Q.arrays, marks: 5, priority: "important", confidence: 70, evidence: null },
      { question: Q.stack, marks: 10, priority: "very_important", confidence: 90, evidence: "Asked in every paper" },
    ];
    const m2 = [{ question: Q.lists, marks: 8, priority: "frequently_asked", confidence: 60, evidence: null }];
    if (behaviour === "duplicates") {
      m1.push({ question: Q.adt.toUpperCase(), marks: 10, priority: "important", confidence: 50, evidence: null }); // normalized dup
      m1.push({ question: "Explain the concept of abstract data types with an example.", marks: 10, priority: "important", confidence: 50, evidence: null }); // near dup
      m2.push({ question: Q.adt, marks: 10, priority: "important", confidence: 50, evidence: null }); // exact dup in other module
    }
    const modules = behaviour === "bad_module" ? [{ module_number: 99, questions: m1 }] : behaviour === "empty" ? [{ module_number: 1, questions: [] }] : [{ module_number: 1, questions: m1 }, { module_number: 2, questions: m2 }];
    return { text: JSON.stringify({ analysis_summary: "Recurring topics: ADTs, stacks. Module 2 less covered.", modules }), model: "scripted" };
  },
};
const runtime = createAiRuntime({ config: getAiConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "x" }), logger: silentAiLogger, createProvider: () => scripted });

// ------------------------------------------------------------ fixtures
let alice: U, bob: U, carol: U;
type Subj = { id: string; scheme_id: string; branch_id: string; semester_id: string; name: string };
let subj: Subj, siblingSubj: Subj, otherSubj: Subj;
let mod1: string, mod2: string, siblingMod: string, otherMod: string;
let docSyllabus: string, docPyq1: string, docPyq2: string, docSiblingPyq: string, docUnprocessedPyq: string, docLowQualityPyq: string, docSemesterSyllabus: string;
const logs: string[] = [];
const actx = (u: U): AdminQuestionContext => ({ user: { id: u.id }, db: u.db, runtime, log: (e) => logs.push(e) });
const sctx = (u: U, s: Subj) => ({ db: u.db, scope: { scheme_id: s.scheme_id, branch_id: s.branch_id, semester_id: s.semester_id } });
const scopeOf = (s: Subj) => ({ schemeId: s.scheme_id, branchId: s.branch_id, semesterId: s.semester_id, subjectId: s.id });
const manual = (over: Record<string, unknown> = {}) => ({ ...scopeOf(subj), moduleId: mod1, question: "Explain the applications of queues in operating systems.", marks: 5, priority: "important", ...over });

let keyN = 0;
async function seedDoc(u: U, over: Partial<Database["public"]["Tables"]["document_sources"]["Insert"]> & { text?: string | null; quality?: number }) {
  const { text = "MODULE 1\n1. Explain ADTs.\n2. Define arrays.", quality = 90, ...doc } = over;
  const { data, error } = await u.db
    .from("document_sources")
    .insert({
      scheme_id: subj.scheme_id,
      branch_id: subj.branch_id,
      semester_id: subj.semester_id,
      subject_id: subj.id,
      document_type: "pyq",
      title: `Doc ${++keyN}`,
      original_filename: "f.pdf",
      storage_key: `documents/test/${crypto.randomUUID()}.pdf`,
      file_size: 100,
      mime_type: "application/pdf",
      uploaded_by: u.id,
      processing_status: text === null ? "pending" : "ready",
      publication_status: "published",
      sha256: crypto.randomUUID().replace(/-/g, "").padEnd(64, "0"),
      ...doc,
    })
    .select("id")
    .single();
  assert.ifError(error);
  if (text !== null) {
    const { error: e2 } = await u.db.from("document_extractions").insert({
      document_id: data!.id,
      extraction_status: "completed",
      extraction_method: "pdf_native",
      extracted_text: text,
      character_count: text.length,
      word_count: text.split(/\s+/).length,
      text_quality_score: quality,
      processed_at: new Date().toISOString(),
      source_sha256: "b".repeat(64),
    });
    assert.ifError(e2);
  }
  return data!.id;
}

describe("Important questions (real migrations, admin + students)", () => {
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
    carol = await signUp("carol@test.dev");
    const { data: allSubjects, error: sErr } = await alice.db.from("subjects").select("id, scheme_id, branch_id, semester_id, name, is_active").order("name").limit(80);
    assert.ifError(sErr);
    const data = allSubjects!.filter((s) => s.is_active);
    subj = data[0]!;
    siblingSubj = data.find((s) => s.semester_id === subj.semester_id && s.id !== subj.id)!;
    otherSubj = data.find((s) => s.semester_id !== subj.semester_id)!;
    const { data: mods } = await alice.db.from("modules").select("id, subject_id, number").in("subject_id", [subj.id, siblingSubj.id, otherSubj.id]).order("number");
    mod1 = mods!.find((m) => m.subject_id === subj.id && m.number === 1)!.id;
    mod2 = mods!.find((m) => m.subject_id === subj.id && m.number === 2)!.id;
    siblingMod = mods!.find((m) => m.subject_id === siblingSubj.id)!.id;
    otherMod = mods!.find((m) => m.subject_id === otherSubj.id)!.id;
    await fetch(`${SB}/__test/set-role`, { method: "POST", body: JSON.stringify({ userId: bob.id, role: "admin" }) });
    await updateProfile(alice.db, alice.id, { scheme_id: subj.scheme_id, branch_id: subj.branch_id, semester_id: subj.semester_id, onboarding_completed: true });
    await updateProfile(carol.db, carol.id, { scheme_id: otherSubj.scheme_id, branch_id: otherSubj.branch_id, semester_id: otherSubj.semester_id, onboarding_completed: true });
    // In the 11A.1 model syllabi are always semester-wide (subject_id IS NULL, DB-enforced).
    docSyllabus = await seedDoc(bob, { document_type: "syllabus", subject_id: null, title: "Semester 3 syllabus", text: "MODULE 1\nAbstract data types, arrays, stacks\nMODULE 2\nLinked lists" });
    docSemesterSyllabus = await seedDoc(bob, { document_type: "syllabus", subject_id: null, title: "Semester syllabus (scheme copy)", text: "Semester-wide syllabus text covering every subject." });
    docPyq1 = await seedDoc(bob, { title: "Dec 2023", exam_session: "dec", exam_year: 2023, text: "1a. Explain ADT (10)\n1b. Define arrays (5)" });
    docPyq2 = await seedDoc(bob, { title: "Jun 2024", exam_session: "jun", exam_year: 2024, text: "1a. Explain ADT with examples (10)\n2a. Compare linked lists (8)" });
    docUnprocessedPyq = await seedDoc(bob, { title: "Unprocessed", text: null });
    docLowQualityPyq = await seedDoc(bob, { title: "Low quality scan", text: "□□□ □□□", quality: 20 });
    docSiblingPyq = await seedDoc(bob, { title: "Sibling subject PYQ", subject_id: siblingSubj.id, text: "Other subject paper" });
  });
  after(() => mock?.kill());

  // ------------------------------------------------------------- schemas
  it("schemas: invalid uuid / priority / source injection / status / empty / whitespace / oversized / marks rejected", () => {
    assert.equal(createImportantQuestionSchema.safeParse(manual({ moduleId: "not-a-uuid" })).success, false);
    assert.equal(createImportantQuestionSchema.safeParse(manual({ priority: "urgent" })).success, false);
    assert.equal(createImportantQuestionSchema.safeParse(manual({ sourceType: "ai_generated" })).success, false, "strict: sourceType injection");
    assert.equal(createImportantQuestionSchema.safeParse(manual({ source_type: "document_extracted" })).success, false);
    assert.equal(createImportantQuestionSchema.safeParse(manual({ aiConfidence: 99 })).success, false);
    assert.equal(createImportantQuestionSchema.safeParse(manual({ publicationStatus: "archived" })).success, false);
    assert.equal(createImportantQuestionSchema.safeParse(manual({ question: "" })).success, false);
    assert.equal(createImportantQuestionSchema.safeParse(manual({ question: "        " })).success, false);
    assert.equal(createImportantQuestionSchema.safeParse(manual({ question: "x".repeat(2001) })).success, false);
    assert.equal(marksSchema.safeParse(11).success, false);
    assert.equal(marksSchema.safeParse(-2).success, false);
    assert.equal(marksSchema.safeParse(2.5).success, false);
    assert.deepEqual(marksSchema.parse(""), null);
    assert.deepEqual(marksSchema.parse("10"), 10);
    assert.equal(questionTextSchema.safeParse("Too short").success, false);
    assert.equal(updateImportantQuestionSchema.safeParse({ id: crypto.randomUUID(), sourceType: "admin_manual" }).success, false);
    assert.equal(generateImportantQuestionsSchema.safeParse({ ...scopeOf(subj), syllabusDocumentIds: [], pyqDocumentIds: [crypto.randomUUID()] }).success, false);
  });

  // ------------------------------------------------------------- dedupe
  it("dedupe: normalisation, similarity and skip reasons are deterministic", () => {
    assert.equal(normalizeQuestion("  Explain   ADTs!! (10 marks)  "), "explain adts 10 marks");
    assert.equal(normalizeQuestion("Schr\u00f6dinger"), normalizeQuestion("Schro\u0308dinger"));
    assert.ok(isNearDuplicate("Explain the concept of abstract data types with suitable examples.", "Explain the concept of abstract data types with an example."));
    assert.ok(!isNearDuplicate("Explain the concept of abstract data types.", "Compare singly, doubly and circular linked lists with diagrams."));
    assert.ok(similarity(Q.stack, Q.lists) < 0.2);
    const r = dedupeQuestions(
      [
        { item: 1, moduleId: "m1", question: Q.adt },
        { item: 2, moduleId: "m1", question: Q.adt },
        { item: 3, moduleId: "m2", question: Q.adt.toUpperCase() },
        { item: 4, moduleId: "m1", question: "Explain the concept of abstract data types with an example." },
        { item: 5, moduleId: "m1", question: Q.lists },
        { item: 6, moduleId: "m2", question: Q.lists },
      ],
      [{ moduleId: "m2", question: "Compare singly, doubly and circular linked lists with neat diagrams." }]
    );
    assert.deepEqual(r.kept, [1, 5]);
    assert.deepEqual(r.skipped.map((s) => s.reason), ["exact", "normalized", "near_duplicate", "exact"]);
    const r2 = dedupeQuestions([{ item: 1, moduleId: "m2", question: Q.lists }], [{ moduleId: "m2", question: "Compare singly, doubly and circular linked lists with neat diagrams." }]);
    assert.deepEqual(r2.kept, []);
    assert.equal(r2.skipped[0].reason, "existing");
  });

  it("input hash is deterministic and order-independent; changes with prompt version / document version", () => {
    const base = { subjectId: subj.id, moduleIds: [mod1, mod2], syllabus: [{ id: "a", version: "1" }], pyqs: [{ id: "b", version: "1" }, { id: "c", version: "1" }], promptVersion: "iq-v1" };
    const h = computeInputHash(base);
    assert.match(h, /^[0-9a-f]{64}$/);
    assert.equal(computeInputHash({ ...base, pyqs: [...base.pyqs].reverse(), moduleIds: [mod2, mod1] }), h);
    assert.notEqual(computeInputHash({ ...base, promptVersion: "iq-v2" }), h);
    assert.notEqual(computeInputHash({ ...base, pyqs: [{ id: "b", version: "2" }, { id: "c", version: "1" }] }), h);
  });

  it("context budgeting keeps the whole syllabus and caps papers deterministically", () => {
    const limits = { maxTotalCharacters: 1000, maxSyllabusCharacters: 600, maxCharactersPerPaper: 300 };
    const r = buildSourceTexts([{ label: "Syllabus", text: "s".repeat(500) }], [{ label: "P1", text: "p\n".repeat(400) }, { label: "P2", text: "q".repeat(100) }], limits);
    assert.equal(r.syllabus[0].text.length, 500, "syllabus preserved");
    assert.ok(r.papers[0].text.length <= 300 && r.papers[0].text.endsWith("[... truncated for length ...]"));
    assert.equal(r.papers[1].text, "q".repeat(100));
    assert.equal(r.truncated, true);
    assert.equal(r.papers[0].label, "P1");
    const r2 = buildSourceTexts([{ label: "S", text: "short" }], [{ label: "P", text: "short" }], limits);
    assert.equal(r2.truncated, false);
  });

  // ------------------------------------------------------- manual (admin)
  let manualId: string;
  it("admin creates a manual question; source_type forced to admin_manual; AI fields null", async () => {
    const r = await createQuestionForAdmin(actx(bob), manual());
    assert.ok(r.ok, JSON.stringify(r));
    manualId = r.question.id;
    assert.equal(r.question.source_type, "admin_manual");
    assert.equal(r.question.publication_status, "draft");
    assert.equal(r.question.generation_run_id, null);
    assert.equal(r.question.ai_confidence, null);
    assert.equal(r.question.created_by, bob.id);
  });
  it("malicious source type / status injection is rejected before reaching the database", async () => {
    const r = await createQuestionForAdmin(actx(bob), manual({ sourceType: "ai_generated" }));
    assert.ok(!r.ok && r.code === "validation");
    const r2 = await createQuestionForAdmin(actx(bob), manual({ generationRunId: crypto.randomUUID() }));
    assert.ok(!r2.ok && r2.code === "validation");
  });
  it("academic hierarchy is verified server-side: module of another subject / subject of another semester / mismatched scheme", async () => {
    let r = await createQuestionForAdmin(actx(bob), manual({ moduleId: siblingMod }));
    assert.ok(!r.ok && r.code === "academic_mismatch" && r.fieldErrors?.moduleId);
    r = await createQuestionForAdmin(actx(bob), manual({ subjectId: otherSubj.id, moduleId: otherMod }));
    assert.ok(!r.ok && r.code === "academic_mismatch" && r.fieldErrors?.subjectId);
    r = await createQuestionForAdmin(actx(bob), manual({ semesterId: otherSubj.semester_id }));
    assert.ok(!r.ok && r.code === "academic_mismatch");
    r = await createQuestionForAdmin(actx(bob), manual({ schemeId: crypto.randomUUID() }));
    assert.ok(!r.ok && r.code === "academic_mismatch" && r.fieldErrors?.schemeId);
  });
  it("admin edits question text, marks, priority and module (module revalidated against the subject)", async () => {
    let r = await updateQuestionForAdmin(actx(bob), { id: manualId, question: "Discuss the applications of queues in operating systems with examples.", marks: 10, priority: "very_important", moduleId: mod2 });
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.question.module_id, mod2);
    assert.equal(r.question.marks, 10);
    assert.equal(r.question.priority, "very_important");
    r = await updateQuestionForAdmin(actx(bob), { id: manualId, moduleId: siblingMod });
    assert.ok(!r.ok && r.code === "academic_mismatch");
    r = await updateQuestionForAdmin(actx(bob), { id: manualId, marks: null });
    assert.ok(r.ok && r.question.marks === null);
    r = await updateQuestionForAdmin(actx(bob), { id: crypto.randomUUID(), marks: 5 });
    assert.ok(!r.ok && r.code === "not_found");
  });
  it("admin publishes, unpublishes and archives; invalid transitions rejected; students see only published", async () => {
    assert.deepEqual((await listMyImportantQuestions(sctx(alice, subj))).ok && (await listMyImportantQuestions(sctx(alice, subj)) as { items: unknown[] }).items.length, 0);
    let r = await publishQuestionsForAdmin(actx(bob), [manualId]);
    assert.ok(r.ok && r.updatedIds.length === 1, JSON.stringify(r));
    let mine = await listMyImportantQuestions(sctx(alice, subj));
    assert.ok(mine.ok && mine.items.length === 1 && mine.items[0].id === manualId);
    r = await unpublishQuestionsForAdmin(actx(bob), [manualId]);
    assert.ok(r.ok && r.updatedIds.length === 1);
    mine = await listMyImportantQuestions(sctx(alice, subj));
    assert.ok(mine.ok && mine.items.length === 0);
    const bad = await updateQuestionForAdmin(actx(bob), { id: manualId, publicationStatus: "archived" });
    assert.ok(bad.ok, "draft → archived allowed");
    const restore = await updateQuestionForAdmin(actx(bob), { id: manualId, publicationStatus: "published" });
    assert.ok(!restore.ok && restore.code === "invalid_transition", "archived → published must go through draft");
    r = await unpublishQuestionsForAdmin(actx(bob), [manualId]);
    assert.ok(r.ok && r.updatedIds.length === 1, "archived → draft (restore)");
    r = await publishQuestionsForAdmin(actx(bob), [manualId]);
    assert.ok(r.ok);
    r = await archiveQuestionsForAdmin(actx(bob), [manualId, crypto.randomUUID()]);
    assert.ok(r.ok && r.updatedIds.length === 1 && r.skippedIds.length === 1);
    mine = await listMyImportantQuestions(sctx(alice, subj));
    assert.ok(mine.ok && mine.items.length === 0, "archived invisible");
  });
  it("students cannot create, edit, publish or delete (RLS) — and cause no writes", async () => {
    const c = await createQuestionForAdmin(actx(alice), manual());
    assert.ok(!c.ok && c.code === "unavailable");
    assert.equal((await listImportantQuestions(bob.db, { subjectId: subj.id })).length, 1, "no row created");
    const u = await updateQuestionForAdmin(actx(alice), { id: manualId, question: "Hacked question text here." });
    assert.ok(!u.ok && u.code === "not_found", "student cannot even see the row");
    const p = await publishQuestionsForAdmin(actx(alice), [manualId]);
    assert.ok(p.ok && p.updatedIds.length === 0);
    const d = await deleteDraftQuestionsForAdmin(actx(alice), { ids: [manualId] });
    assert.ok(d.ok && d.deletedIds.length === 0);
    assert.equal((await getImportantQuestionById(bob.db, manualId))!.question.startsWith("Discuss"), true);
  });
  it("draft deletion: only drafts; published/archived survive", async () => {
    const draft = await createQuestionForAdmin(actx(bob), manual({ question: "Temporary draft question to be discarded." }));
    assert.ok(draft.ok);
    const r = await deleteDraftQuestionsForAdmin(actx(bob), { ids: [draft.question.id, manualId] });
    assert.ok(r.ok && r.deletedIds.length === 1 && r.deletedIds[0] === draft.question.id);
    assert.ok(await getImportantQuestionById(bob.db, manualId));
  });

  // --------------------------------------------------------- generation
  it("source discovery: semester-wide (and any subject-specific) syllabus, subject PYQs only, readiness reasons; students denied", async () => {
    const r = await loadGenerationSources(actx(bob), scopeOf(subj));
    assert.ok(r.ok, JSON.stringify(r));
    const ids = (o: { id: string }[]) => o.map((x) => x.id);
    assert.ok(ids(r.sources.syllabus).includes(docSyllabus) && ids(r.sources.syllabus).includes(docSemesterSyllabus));
    assert.ok(r.sources.syllabus.find((s) => s.id === docSemesterSyllabus)!.semesterWide);
    assert.ok(ids(r.sources.pyqs).includes(docPyq1) && ids(r.sources.pyqs).includes(docPyq2));
    assert.ok(!ids(r.sources.pyqs).includes(docSiblingPyq), "other subject's PYQ excluded");
    const un = r.sources.pyqs.find((p) => p.id === docUnprocessedPyq)!;
    assert.equal(un.ready, false);
    assert.equal(un.notReadyReason, "Not processed");
    const low = r.sources.pyqs.find((p) => p.id === docLowQualityPyq)!;
    assert.equal(low.ready, false);
    assert.match(low.notReadyReason!, /quality/i);
    assert.equal(r.sources.pyqs.find((p) => p.id === docPyq1)!.detail, "December 2023");
    assert.equal(r.sources.modules.length >= 2, true);
    assert.ok(!JSON.stringify(r).includes("storage_key") && !JSON.stringify(r).includes("documents/test/"));
    const s = await loadGenerationSources(actx(alice), scopeOf(subj));
    assert.ok(s.ok && s.sources.syllabus.length === 0 && s.sources.pyqs.length === 0, "student sees no documents through admin tables");
    const bad = await loadGenerationSources(actx(bob), { ...scopeOf(subj), subjectId: otherSubj.id });
    assert.ok(!bad.ok && bad.code === "academic_mismatch");
  });
  it("validation before AI: no syllabus / no PYQs / not-ready docs / out-of-scope docs / wrong type — provider never called", async () => {
    providerCalls = 0;
    const base = { ...scopeOf(subj), syllabusDocumentIds: [docSyllabus], pyqDocumentIds: [docPyq1] };
    let r = await generateQuestionsForAdmin(actx(bob), { ...base, syllabusDocumentIds: [docPyq2] }); // wrong type
    assert.ok(!r.ok && r.code === "document_scope_mismatch", JSON.stringify(r));
    r = await generateQuestionsForAdmin(actx(bob), { ...base, pyqDocumentIds: [docSiblingPyq] }); // other subject
    assert.ok(!r.ok && r.code === "document_scope_mismatch");
    r = await generateQuestionsForAdmin(actx(bob), { ...base, pyqDocumentIds: [crypto.randomUUID()] }); // unknown
    assert.ok(!r.ok && r.code === "document_scope_mismatch");
    r = await generateQuestionsForAdmin(actx(bob), { ...base, pyqDocumentIds: [docUnprocessedPyq] });
    assert.ok(!r.ok && r.code === "no_pyqs", JSON.stringify(r));
    r = await generateQuestionsForAdmin(actx(bob), { ...base, pyqDocumentIds: [docLowQualityPyq] }); // low quality excluded
    assert.ok(!r.ok && r.code === "no_pyqs");
    r = await generateQuestionsForAdmin(actx(bob), { ...base, pyqDocumentIds: [docPyq1, docLowQualityPyq] }); // partially ready
    assert.ok(!r.ok && r.code === "no_ready_documents");
    const unprocessedSyllabus = await seedDoc(bob, { document_type: "syllabus", subject_id: null, title: "Unprocessed syllabus", text: null });
    r = await generateQuestionsForAdmin(actx(bob), { ...base, syllabusDocumentIds: [unprocessedSyllabus] });
    assert.ok(!r.ok && r.code === "no_syllabus");
    r = await generateQuestionsForAdmin(actx(bob), { ...base, syllabusDocumentIds: [unprocessedSyllabus], pyqDocumentIds: [docUnprocessedPyq] });
    assert.ok(!r.ok && r.code === "no_ready_documents");
    r = await generateQuestionsForAdmin(actx(bob), { ...base, subjectId: otherSubj.id });
    assert.ok(!r.ok && r.code === "academic_mismatch");
    assert.equal(providerCalls, 0, "AI must not be called for invalid requests");
    const { data } = await bob.db.from("important_question_generations").select("id");
    assert.equal(data!.length, 0, "no generation rows for rejected requests");
    const s = await generateQuestionsForAdmin(actx(alice), base);
    assert.ok(!s.ok && s.code === "document_scope_mismatch", "student sees no documents → cannot generate");
    assert.equal(providerCalls, 0);
  });
  let genId: string;
  it("successful generation: drafts only, module mapping, evidence/confidence stored internally, run completed, prompt carries metadata", async () => {
    behaviour = "ok";
    providerCalls = 0;
    const r = await generateQuestionsForAdmin(actx(bob), { ...scopeOf(subj), syllabusDocumentIds: [docSyllabus, docSemesterSyllabus], pyqDocumentIds: [docPyq1, docPyq2] });
    assert.ok(r.ok, JSON.stringify(r));
    genId = r.outcome.generationId;
    assert.equal(providerCalls, 1);
    assert.equal(r.outcome.questionCount, 4);
    assert.ok(r.outcome.questions.every((q) => q.publication_status === "draft" && q.source_type === "ai_generated" && q.generation_run_id === genId));
    assert.equal(r.outcome.questions.filter((q) => q.module_id === mod1).length, 3);
    assert.equal(r.outcome.questions.filter((q) => q.module_id === mod2).length, 1);
    const adt = r.outcome.questions.find((q) => q.question === Q.adt)!;
    assert.equal(adt.ai_confidence, 88);
    assert.equal(adt.evidence, "Asked in Dec 2023 and Jun 2024");
    const run = (await getGenerationById(bob.db, genId))!;
    assert.equal(run.status, "completed");
    assert.equal(run.model_provider, "gemini");
    assert.equal(run.question_count, 4);
    assert.equal(run.syllabus_document_count, 2);
    assert.equal(run.pyq_document_count, 2);
    assert.ok(run.completed_at && run.analysis_summary?.includes("Recurring"));
    assert.match(lastPrompt, /MODULE STRUCTURE/);
    assert.match(lastPrompt, /Module 1: /);
    assert.match(lastPrompt, /PYQ: Dec 2023 \(December 2023\)/);
    assert.match(lastPrompt, /Syllabus \(semester-wide\): Semester 3 syllabus/);
    assert.ok(!lastPrompt.includes("documents/test/"), "no storage keys in prompt");
    const mine = await listMyImportantQuestions(sctx(alice, subj));
    assert.ok(mine.ok && mine.items.length === 0, "AI drafts are NOT student-visible");
  });
  it("identical generation is detected by input hash; force regenerates and skips already-existing questions", async () => {
    const input = { ...scopeOf(subj), syllabusDocumentIds: [docSyllabus, docSemesterSyllabus], pyqDocumentIds: [docPyq1, docPyq2] };
    const dup = await generateQuestionsForAdmin(actx(bob), input);
    assert.ok(!dup.ok && dup.code === "identical_generation_exists", JSON.stringify(dup));
    assert.ok("existingGenerationId" in dup && dup.existingGenerationId === genId);
    providerCalls = 0;
    const again = await generateQuestionsForAdmin(actx(bob), { ...input, force: true });
    assert.ok(!again.ok && again.code === "no_questions", JSON.stringify(again));
    assert.equal(providerCalls, 1);
    const runs = await bob.db.from("important_question_generations").select("status, question_count, skipped_duplicate_count").eq("subject_id", subj.id).order("created_at");
    assert.equal(runs.data!.length, 2);
    assert.deepEqual(runs.data![1], { status: "completed", question_count: 0, skipped_duplicate_count: 4 });
    assert.equal((await listImportantQuestions(bob.db, { subjectId: subj.id, sourceType: "ai_generated" })).length, 4, "no duplicate rows created");
  });
  it("duplicate AI output (exact / normalized / near) is collapsed; duplicates of existing questions are skipped", async () => {
    behaviour = "duplicates";
    const draftsBefore = await listImportantQuestions(bob.db, { subjectId: subj.id, sourceType: "ai_generated" });
    const del = await deleteDraftQuestionsForAdmin(actx(bob), { ids: draftsBefore.filter((q) => q.module_id === mod2).map((q) => q.id) });
    assert.ok(del.ok && del.deletedIds.length === 1);
    const r = await generateQuestionsForAdmin(actx(bob), { ...scopeOf(subj), syllabusDocumentIds: [docSyllabus], pyqDocumentIds: [docPyq2], force: true });
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.outcome.questionCount, 1, `only the linked-list question is new: ${JSON.stringify(r.outcome.questions.map((q) => q.question))}`);
    assert.equal(r.outcome.questions[0].question, Q.lists);
    assert.equal(r.outcome.skippedDuplicateCount, 6);
    behaviour = "ok";
  });
  it("malformed response / invalid module / empty output → run failed, no rows, safe code", async () => {
    const countBefore = (await listImportantQuestions(bob.db, { subjectId: subj.id })).length;
    for (const [b, code] of [["malformed", "invalid_response"], ["bad_module", "invalid_response"], ["empty", "invalid_response"]] as const) {
      behaviour = b;
      const r = await generateQuestionsForAdmin(actx(bob), { ...scopeOf(subj), syllabusDocumentIds: [docSyllabus], pyqDocumentIds: [docPyq1], force: true });
      assert.ok(!r.ok && r.code === code, `${b}: ${JSON.stringify(r)}`);
      assert.equal(r.message, IMPORTANT_QUESTION_MESSAGES[code]);
    }
    behaviour = "ok";
    assert.equal((await listImportantQuestions(bob.db, { subjectId: subj.id })).length, countBefore, "no partial rows");
    const { data } = await bob.db.from("important_question_generations").select("status, error_code").eq("subject_id", subj.id).eq("status", "failed");
    assert.equal(data!.length, 3);
    assert.ok(data!.every((g) => g.error_code === "invalid_response"));
  });
  it("provider failure / auth / timeout → failed run with safe error code; nothing leaks; no rows", async () => {
    const countBefore = (await listImportantQuestions(bob.db, { subjectId: subj.id })).length;
    for (const [b, code] of [["server", "generation_failed"], ["timeout", "ai_timeout"], ["auth", "generation_failed"]] as const) {
      behaviour = b;
      const r = await generateQuestionsForAdmin(actx(bob), { ...scopeOf(subj), syllabusDocumentIds: [docSyllabus], pyqDocumentIds: [docPyq1], force: true });
      assert.ok(!r.ok && r.code === code, `${b}: ${JSON.stringify(r)}`);
      assert.ok(!JSON.stringify(r).includes("SECRET") && !JSON.stringify(r).includes("503"));
    }
    behaviour = "ok";
    assert.equal((await listImportantQuestions(bob.db, { subjectId: subj.id })).length, countBefore);
    const { data } = await bob.db.from("important_question_generations").select("status").eq("subject_id", subj.id).in("status", ["pending", "processing"]);
    assert.equal(data!.length, 0, "no run left active");
  });
  it("concurrent generation for the same subject → already_generating (DB-level); other subject unaffected", async () => {
    let release!: () => void;
    const gate = new Promise<void>((res) => (release = res));
    const slow: AIProvider = { ...scripted, complete: async (i) => (await gate, scripted.complete(i)) };
    const slowRuntime = createAiRuntime({ config: getAiConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "x" }), logger: silentAiLogger, createProvider: () => slow });
    const first = generateQuestionsForAdmin({ ...actx(bob), runtime: slowRuntime }, { ...scopeOf(subj), syllabusDocumentIds: [docSyllabus], pyqDocumentIds: [docPyq1], force: true });
    await new Promise((r) => setTimeout(r, 200));
    const src = await loadGenerationSources(actx(bob), scopeOf(subj));
    assert.ok(src.ok && src.sources.activeGeneration?.status === "processing");
    const second = await generateQuestionsForAdmin(actx(bob), { ...scopeOf(subj), syllabusDocumentIds: [docSyllabus], pyqDocumentIds: [docPyq1], force: true });
    assert.ok(!second.ok && second.code === "already_generating", JSON.stringify(second));
    release();
    const r = await first;
    assert.ok(!r.ok && r.code === "no_questions", JSON.stringify(r)); // everything already exists → completed with 0
    const { data } = await bob.db.from("important_question_generations").select("status").eq("subject_id", subj.id).in("status", ["pending", "processing"]);
    assert.equal(data!.length, 0);
  });
  it("review: generation with its questions, grouped by real modules; students cannot read generations", async () => {
    const r = await getGenerationForAdmin(actx(bob), genId);
    assert.ok(r.ok, JSON.stringify(r));
    assert.equal(r.generation.id, genId);
    assert.equal(r.questions.length, 3, "one draft was deleted earlier");
    assert.ok(r.questions.every((q) => r.modules.some((m) => m.id === q.module_id)));
    const s = await getGenerationForAdmin(actx(alice), genId);
    assert.ok(!s.ok && s.code === "not_found");
    const { data } = await alice.db.from("important_question_generations").select("*");
    assert.equal((data ?? []).length, 0);
  });
  it("admin edits and publishes AI-generated questions individually and in bulk; only then students see them", async () => {
    const drafts = await listImportantQuestions(bob.db, { subjectId: subj.id, sourceType: "ai_generated", publicationStatus: "draft" });
    assert.ok(drafts.length >= 3);
    const edited = await updateQuestionForAdmin(actx(bob), { id: drafts[0].id, question: "Explain abstract data types and list their advantages with examples.", priority: "important" });
    assert.ok(edited.ok && edited.question.source_type === "ai_generated");
    const r = await publishQuestionsForAdmin(actx(bob), drafts.map((d) => d.id));
    assert.ok(r.ok && r.updatedIds.length === drafts.length);
    const mine = await listMyImportantQuestions(sctx(alice, subj));
    assert.ok(mine.ok && mine.items.length === drafts.length);
  });

  // ------------------------------------------------------------ student
  it("student sees only published questions in own scope; other scheme/branch/semester, drafts and archived hidden", async () => {
    // publish one manual question in Carol's scope and one draft there
    const pub = await createQuestionForAdmin(actx(bob), { ...scopeOf(otherSubj), moduleId: otherMod, question: "Other-semester published question for Carol.", marks: 5, priority: "important", publicationStatus: "published" });
    const dr = await createQuestionForAdmin(actx(bob), { ...scopeOf(otherSubj), moduleId: otherMod, question: "Other-semester draft question hidden.", marks: 5, priority: "important" });
    assert.ok(pub.ok && dr.ok);
    const carolQ = await listMyImportantQuestions(sctx(carol, otherSubj));
    assert.ok(carolQ.ok && carolQ.items.length === 1 && carolQ.items[0].id === pub.question.id);
    const aliceQ = await listMyImportantQuestions(sctx(alice, subj));
    assert.ok(aliceQ.ok && !aliceQ.items.some((q) => q.id === pub.question.id), "other semester hidden from Alice");
    assert.ok(aliceQ.ok && aliceQ.items.every((q) => q.subject_id === subj.id));
    // forged scope: Alice's session claims Carol's scope → the view still applies Alice's profile → nothing
    const forged = await listMyImportantQuestions({ db: alice.db, scope: sctx(carol, otherSubj).scope });
    assert.ok(forged.ok && forged.items.length === 0, "forged scope returns nothing");
    // forged subject/module filters
    const fs = await listMyImportantQuestions(sctx(alice, subj), { subjectId: otherSubj.id });
    assert.ok(fs.ok && fs.items.length === 0);
    const fm = await listMyImportantQuestions(sctx(alice, subj), { moduleId: otherMod });
    assert.ok(fm.ok && fm.items.length === 0);
    const bad = await listMyImportantQuestions(sctx(alice, subj), { subjectId: "1 or 1=1" });
    assert.ok(!bad.ok);
    // direct UUID guessing through the view
    const { data } = await alice.db.from("student_important_questions").select("*").eq("id", pub.question.id);
    assert.equal(data!.length, 0);
    // not onboarded → nothing
    const dave = await signUp("dave@test.dev");
    const none = await listMyImportantQuestions(sctx(dave, subj));
    assert.ok(none.ok && none.items.length === 0);
  });
  it("student DTO contains no internal metadata (JSON inspected)", async () => {
    const mine = await listMyImportantQuestions(sctx(alice, subj));
    assert.ok(mine.ok && mine.items.length > 0);
    const json = JSON.stringify(mine);
    for (const f of STUDENT_FORBIDDEN_FIELDS) assert.ok(!json.includes(`"${f}"`), `${f} leaked`);
    assert.ok(!json.includes("Asked in Dec 2023"), "evidence leaked");
    assert.ok(!json.includes("scripted") && !json.includes("gemini"));
    assert.deepEqual(Object.keys(mine.items[0]).sort(), ["branch_id", "created_at", "id", "marks", "module_id", "priority", "question", "scheme_id", "semester_id", "subject_id", "updated_at"]);
  });
  it("student filters compose: subject + module + priority + marks; subjects/modules list is the student's own", async () => {
    // add a published 2-mark frequently-asked question in module 2
    const fa = await createQuestionForAdmin(actx(bob), manual({ moduleId: mod2, question: "Define a node in a singly linked list.", marks: 2, priority: "frequently_asked", publicationStatus: "published" }));
    assert.ok(fa.ok);
    const all = await listMyImportantQuestions(sctx(alice, subj), { subjectId: subj.id });
    assert.ok(all.ok && all.items.length >= 4);
    const m2 = await listMyImportantQuestions(sctx(alice, subj), { subjectId: subj.id, moduleId: mod2 });
    assert.ok(m2.ok && m2.items.length >= 1 && m2.items.every((q) => q.module_id === mod2));
    const vi = await listMyImportantQuestions(sctx(alice, subj), { subjectId: subj.id, priority: "very_important" });
    assert.ok(vi.ok && vi.items.length >= 1 && vi.items.every((q) => q.priority === "very_important"));
    const ten = await listMyImportantQuestions(sctx(alice, subj), { subjectId: subj.id, marks: 10 });
    assert.ok(ten.ok && ten.items.length >= 1 && ten.items.every((q) => q.marks === 10));
    const combo = await listMyImportantQuestions(sctx(alice, subj), { subjectId: subj.id, moduleId: mod2, priority: "frequently_asked", marks: 2 });
    assert.ok(combo.ok && combo.items.length === 1 && combo.items[0].id === fa.question.id);
    const none = await listMyImportantQuestions(sctx(alice, subj), { subjectId: subj.id, moduleId: mod2, priority: "very_important", marks: 2 });
    assert.ok(none.ok && none.items.length === 0);
    const subjects = await listMySubjectsWithModules(sctx(alice, subj));
    assert.ok(subjects.ok && subjects.items.some((s) => s.id === subj.id) && !subjects.items.some((s) => s.id === otherSubj.id));
    assert.ok(subjects.items.find((s) => s.id === subj.id)!.modules.some((m) => m.id === mod1));
  });
  it("admin list filters (subject / status / source / priority / search / run)", async () => {
    const bySearch = await listImportantQuestions(bob.db, { q: "linked list" });
    assert.ok(bySearch.length >= 1 && bySearch.every((q) => /linked list/i.test(q.question)));
    const byRun = await listImportantQuestions(bob.db, { generationRunId: genId });
    assert.ok(byRun.length === 3 && byRun.every((q) => q.generation_run_id === genId && q.subject?.id === subj.id && q.module?.id));
    const manualPub = await listImportantQuestions(bob.db, { sourceType: "admin_manual", publicationStatus: "published", priority: "frequently_asked" });
    assert.ok(manualPub.length >= 1 && manualPub.every((q) => q.source_type === "admin_manual"));
    const escaped = await listImportantQuestions(bob.db, { q: "%" });
    assert.equal(escaped.length, 0, "LIKE wildcards are escaped");
  });
});
