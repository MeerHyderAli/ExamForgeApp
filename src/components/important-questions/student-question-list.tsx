"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { Star } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  IMPORTANT_QUESTION_PRIORITIES,
  IMPORTANT_QUESTION_PRIORITY_LABELS,
  type ImportantQuestionPriority,
  type StudentImportantQuestion,
  type SubjectWithModules,
} from "@/types";

import { MarksBadge, PriorityBadge } from "./question-badges";

const PRIORITY_ORDER: Record<ImportantQuestionPriority, number> = { very_important: 0, important: 1, frequently_asked: 2 };

/**
 * Student view: composable filters (subject → module, priority, marks,
 * search) over the already-authorised DTO list, grouped by subject → module
 * and ordered by priority, then marks (high → low).
 */
export function StudentQuestionList({
  questions,
  subjects,
  initialContext,
}: {
  questions: StudentImportantQuestion[];
  subjects: SubjectWithModules[];
  /** Phase 17: `?subject=&module=` already validated by the page against the student's own subject tree. */
  initialContext?: { subjectId: string | null; moduleId: string | null };
}) {
  const initialSubjectId = initialContext?.subjectId ?? null;
  const initialModuleId = initialContext?.moduleId ?? null;
  const [subjectId, setSubjectIdState] = useState(initialSubjectId ?? "");
  const [moduleId, setModuleIdState] = useState(initialModuleId ?? "");
  // Keep the URL in sync (replace, no navigation) so refresh and shared links keep the selection.
  const syncUrl = (s: string, m: string) => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (s) url.searchParams.set("subject", s); else url.searchParams.delete("subject");
    if (s && m) url.searchParams.set("module", m); else url.searchParams.delete("module");
    window.history.replaceState(window.history.state, "", url.toString());
  };
  const setSubjectId = (v: string) => { setSubjectIdState(v); setModuleIdState(""); syncUrl(v, ""); };
  const setModuleId = (v: string) => { setModuleIdState(v); syncUrl(subjectId, v); };
  const [priority, setPriority] = useState("");
  const [marks, setMarks] = useState("");
  const [search, setSearch] = useState("");
  const deferredSearch = useDeferredValue(search.trim().toLowerCase());

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const moduleById = useMemo(() => new Map(subjects.flatMap((s) => s.modules.map((m) => [m.id, m] as const))), [subjects]);
  // Only subjects that actually have published questions are offered.
  const subjectOptions = useMemo(() => {
    const ids = new Set(questions.map((q) => q.subject_id));
    if (initialSubjectId) ids.add(initialSubjectId); // deep-linked subject without questions still shows as selected (honest "0 of N")
    return subjects.filter((s) => ids.has(s.id)).map((s) => ({ value: s.id, label: s.code ? `${s.code} · ${s.name}` : s.name }));
  }, [questions, subjects, initialSubjectId]);
  const moduleOptions = useMemo(() => {
    if (!subjectId) return [];
    const ids = new Set(questions.filter((q) => q.subject_id === subjectId).map((q) => q.module_id));
    if (initialModuleId && initialSubjectId === subjectId) ids.add(initialModuleId);
    return (subjectById.get(subjectId)?.modules ?? []).filter((m) => ids.has(m.id)).map((m) => ({ value: m.id, label: `Module ${m.number} · ${m.name}` }));
  }, [questions, subjectId, subjectById, initialSubjectId, initialModuleId]);
  const marksOptions = useMemo(() => {
    const present = [...new Set(questions.map((q) => q.marks).filter((m): m is number => m !== null))].sort((a, b) => a - b);
    return present.map((m) => ({ value: String(m), label: `${m} marks` }));
  }, [questions]);

  const filtered = useMemo(
    () =>
      questions.filter(
        (q) =>
          (!subjectId || q.subject_id === subjectId) &&
          (!moduleId || q.module_id === moduleId) &&
          (!priority || q.priority === priority) &&
          (!marks || String(q.marks) === marks) &&
          (!deferredSearch || q.question.toLowerCase().includes(deferredSearch))
      ),
    [questions, subjectId, moduleId, priority, marks, deferredSearch]
  );

  const groups = useMemo(() => {
    const bySubject = new Map<string, Map<string, StudentImportantQuestion[]>>();
    for (const q of filtered) {
      const mods = bySubject.get(q.subject_id) ?? new Map<string, StudentImportantQuestion[]>();
      mods.set(q.module_id, [...(mods.get(q.module_id) ?? []), q]);
      bySubject.set(q.subject_id, mods);
    }
    const sortQ = (a: StudentImportantQuestion, b: StudentImportantQuestion) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || (b.marks ?? 0) - (a.marks ?? 0) || a.question.localeCompare(b.question);
    return [...bySubject.entries()]
      .map(([sid, mods]) => ({
        subject: subjectById.get(sid) ?? null,
        subjectId: sid,
        modules: [...mods.entries()]
          .map(([mid, items]) => ({ module: moduleById.get(mid) ?? null, moduleId: mid, items: [...items].sort(sortQ) }))
          .sort((a, b) => (a.module?.number ?? 99) - (b.module?.number ?? 99)),
      }))
      .sort((a, b) => (a.subject?.name ?? "").localeCompare(b.subject?.name ?? ""));
  }, [filtered, subjectById, moduleById]);

  if (questions.length === 0) {
    return (
      <div className="text-muted-foreground rounded-xl border border-dashed p-10 text-center">
        <Star className="mx-auto mb-3 size-8 opacity-60" aria-hidden />
        <p className="text-foreground font-medium">No important questions yet</p>
        <p className="mt-1 text-sm">Questions for your semester will appear here once they are published.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filter important questions" onSubmit={(e) => e.preventDefault()}>
        <div className="space-y-1.5 lg:col-span-5">
          <Label htmlFor="iq-search">Search</Label>
          <Input id="iq-search" type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search questions…" maxLength={100} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="iq-subject">Subject</Label>
          <NativeSelect id="iq-subject" value={subjectId} onChange={setSubjectId} options={subjectOptions} placeholder="All subjects" allowEmpty />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="iq-module">Module</Label>
          <NativeSelect id="iq-module" value={moduleId} onChange={setModuleId} options={moduleOptions} placeholder={subjectId ? "All modules" : "Choose a subject first"} allowEmpty disabled={!subjectId} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="iq-priority">Priority</Label>
          <NativeSelect id="iq-priority" value={priority} onChange={setPriority} options={IMPORTANT_QUESTION_PRIORITIES.map((p) => ({ value: p, label: IMPORTANT_QUESTION_PRIORITY_LABELS[p] }))} placeholder="All priorities" allowEmpty />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="iq-marks">Marks</Label>
          <NativeSelect id="iq-marks" value={marks} onChange={setMarks} options={marksOptions} placeholder="All marks" allowEmpty disabled={marksOptions.length === 0} />
        </div>
        <p className="text-muted-foreground self-end text-sm tabular-nums" aria-live="polite">
          {filtered.length} of {questions.length} question{questions.length === 1 ? "" : "s"}
        </p>
      </form>

      {groups.length === 0 ? (
        <p className="text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">No questions match these filters.</p>
      ) : (
        groups.map((g) => (
          <section key={g.subjectId} aria-labelledby={`iq-s-${g.subjectId}`} className="space-y-4">
            <h2 id={`iq-s-${g.subjectId}`} className="text-lg font-semibold tracking-tight">
              {g.subject ? (g.subject.code ? `${g.subject.code} · ${g.subject.name}` : g.subject.name) : "Subject"}
            </h2>
            {g.modules.map((m) => (
              <div key={m.moduleId} className="space-y-2">
                <h3 className="text-muted-foreground text-sm font-medium">{m.module ? `Module ${m.module.number} · ${m.module.name}` : "Module"}</h3>
                <ol className="divide-y rounded-xl border">
                  {m.items.map((q, i) => (
                    <li key={q.id} className="flex gap-3 p-3 sm:p-4">
                      <span className="text-muted-foreground w-6 shrink-0 text-right text-sm tabular-nums">{i + 1}.</span>
                      <div className="min-w-0 flex-1 space-y-2">
                        <p className="text-sm leading-relaxed sm:text-base">{q.question}</p>
                        <div className="flex flex-wrap gap-2">
                          <PriorityBadge priority={q.priority} />
                          <MarksBadge marks={q.marks} />
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </section>
        ))
      )}
    </div>
  );
}
