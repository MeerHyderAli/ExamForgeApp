"use client";

import Link from "next/link";
import { useDeferredValue, useMemo, useState, useSyncExternalStore } from "react";
import { Bookmark, BookmarkCheck, LayoutGrid, List, ListChecks, Search, Sparkles, Star } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buildAcademicHref, CONTEXT_ROUTES, quizHref } from "@/lib/navigation/academic-context";
import { cn } from "@/lib/utils";
import {
  IMPORTANT_QUESTION_PRIORITIES,
  IMPORTANT_QUESTION_PRIORITY_LABELS,
  type ImportantQuestionPriority,
  type StudentImportantQuestion,
  type SubjectWithModules,
} from "@/types";

import { MarksBadge, PriorityBadge } from "./question-badges";

const PRIORITY_ORDER: Record<ImportantQuestionPriority, number> = { very_important: 0, important: 1, frequently_asked: 2 };

// --- local bookmarks (UI-only; kept in localStorage, no schema change) -------
const BOOKMARK_KEY = "examforge-iq-bookmarks";
const BOOKMARK_EVENT = "examforge-iq-bookmarks-change";
let bookmarkCache: { raw: string | null; set: ReadonlySet<string> } = { raw: null, set: new Set() };
function readBookmarks(): ReadonlySet<string> {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(BOOKMARK_KEY);
  } catch {
    raw = null;
  }
  if (raw !== bookmarkCache.raw) bookmarkCache = { raw, set: new Set(raw ? (JSON.parse(raw) as string[]) : []) };
  return bookmarkCache.set;
}
const EMPTY_BOOKMARKS: ReadonlySet<string> = new Set();
function subscribeBookmarks(cb: () => void) {
  window.addEventListener(BOOKMARK_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(BOOKMARK_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
function toggleBookmark(id: string) {
  const next = new Set(readBookmarks());
  if (next.has(id)) next.delete(id);
  else next.add(id);
  try {
    localStorage.setItem(BOOKMARK_KEY, JSON.stringify([...next]));
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(BOOKMARK_EVENT));
}

/** One important question as a study card. */
function QuestionCard({ q, index, layout, bookmarked, onBookmark, moduleLabel }: { q: StudentImportantQuestion; index: number; layout: "grid" | "list"; bookmarked: boolean; onBookmark: () => void; moduleLabel: string | null }) {
  return (
    <li className={cn("bg-card hover-lift flex flex-col gap-3 rounded-xl border p-4", layout === "list" && "sm:flex-row sm:items-start sm:gap-4")} data-question-card>
      <div className="flex min-w-0 flex-1 gap-3">
        <span className="text-muted-foreground bg-muted flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums" aria-hidden="true">
          {index + 1}
        </span>
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-[15px] leading-relaxed">{q.question}</p>
          <div className="flex flex-wrap gap-1.5">
            <PriorityBadge priority={q.priority} />
            <MarksBadge marks={q.marks} />
            {moduleLabel ? <Badge variant="outline">{moduleLabel}</Badge> : null}
          </div>
        </div>
      </div>
      <div className={cn("flex shrink-0 flex-wrap items-center gap-1.5", layout === "grid" && "border-t pt-3")}>
        <Button type="button" variant="ghost" size="icon-sm" onClick={onBookmark} aria-pressed={bookmarked} aria-label={bookmarked ? "Remove bookmark" : "Bookmark this question"} title={bookmarked ? "Remove bookmark" : "Bookmark"}>
          {bookmarked ? <BookmarkCheck className="text-primary" aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link href={buildAcademicHref(CONTEXT_ROUTES.assistant, { subjectId: q.subject_id, moduleId: q.module_id }, { q: `Explain this question and how to answer it: ${q.question.slice(0, 300)}` })}>
            <Sparkles aria-hidden="true" />
            Explain
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={quizHref(q.subject_id, q.module_id)}>
            <ListChecks aria-hidden="true" />
            Practice
          </Link>
        </Button>
      </div>
    </li>
  );
}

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
  const [layout, setLayout] = useState<"grid" | "list">("list");
  const [onlyBookmarked, setOnlyBookmarked] = useState(false);
  const bookmarks = useSyncExternalStore(subscribeBookmarks, readBookmarks, () => EMPTY_BOOKMARKS);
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
          (!onlyBookmarked || bookmarks.has(q.id)) &&
          (!deferredSearch || q.question.toLowerCase().includes(deferredSearch))
      ),
    [questions, subjectId, moduleId, priority, marks, deferredSearch, onlyBookmarked, bookmarks]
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
      <EmptyState
        icon={Star}
        title="No important questions yet"
        description="Questions for your semester will appear here once they are published. Until then, practise with a quiz."
        action={
          <Button asChild>
            <Link href="/quiz">Take a quiz</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5" aria-label="Filter important questions" onSubmit={(e) => e.preventDefault()}>
        <div className="space-y-1.5 lg:col-span-5">
          <Label htmlFor="iq-search">Search</Label>
          <Input id="iq-search" type="search" icon={<Search />} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search questions…" maxLength={100} className="h-11" />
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
        <div className="flex items-end justify-between gap-2 sm:col-span-2 lg:col-span-1">
          <p className="text-muted-foreground text-sm tabular-nums" aria-live="polite">
            {filtered.length} of {questions.length} question{questions.length === 1 ? "" : "s"}
          </p>
          <div className="flex items-center gap-1">
            <Button type="button" variant={onlyBookmarked ? "secondary" : "ghost"} size="icon-sm" aria-pressed={onlyBookmarked} aria-label="Show bookmarked only" title="Bookmarked only" onClick={() => setOnlyBookmarked((v) => !v)}>
              <BookmarkCheck aria-hidden="true" />
            </Button>
            <div role="group" aria-label="Layout" className="bg-muted flex rounded-lg p-0.5">
              <Button type="button" variant={layout === "list" ? "outline" : "ghost"} size="icon-sm" aria-pressed={layout === "list"} aria-label="List layout" onClick={() => setLayout("list")}>
                <List aria-hidden="true" />
              </Button>
              <Button type="button" variant={layout === "grid" ? "outline" : "ghost"} size="icon-sm" aria-pressed={layout === "grid"} aria-label="Grid layout" onClick={() => setLayout("grid")}>
                <LayoutGrid aria-hidden="true" />
              </Button>
            </div>
          </div>
        </div>
      </form>

      {groups.length === 0 ? (
        <EmptyState icon={Search} tone="muted" title="No questions match these filters" description="Try another subject, priority or clear the search." />
      ) : (
        groups.map((g) => (
          <section key={g.subjectId} aria-labelledby={`iq-s-${g.subjectId}`} className="space-y-4">
            <h2 id={`iq-s-${g.subjectId}`} className="text-section-title">
              {g.subject ? (g.subject.code ? `${g.subject.code} · ${g.subject.name}` : g.subject.name) : "Subject"}
            </h2>
            {g.modules.map((m) => (
              <div key={m.moduleId} className="space-y-2">
                <h3 className="text-muted-foreground text-sm font-medium">{m.module ? `Module ${m.module.number} · ${m.module.name}` : "Module"}</h3>
                <ol className={cn("grid gap-3", layout === "grid" && "md:grid-cols-2")}>
                  {m.items.map((q, i) => (
                    <QuestionCard key={q.id} q={q} index={i} layout={layout} bookmarked={bookmarks.has(q.id)} onBookmark={() => toggleBookmark(q.id)} moduleLabel={m.module && !moduleId ? `Module ${m.module.number}` : null} />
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
