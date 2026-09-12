"use client";

import { useId, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, Search, X } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { answerLibraryQuery, hasActiveFilters, type AnswerLibraryParams } from "@/features/answers/library-schemas";
import { ANSWER_MARKS, ANSWER_MODES, type Module, type Subject } from "@/types";

/**
 * URL-driven search + filters for the answer library (the Saved view is a
 * `saved=true` param that every navigation preserves). State lives in
 * the query string: refresh-safe, back-button friendly, no client cache.
 * Any change resets `page`. Module resets when the subject changes.
 */
export function AnswerFilters({
  applied,
  subjects,
  modules,
}: {
  applied: AnswerLibraryParams;
  subjects: Subject[];
  modules: Module[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const ids = { q: useId(), subject: useId(), module: useId(), marks: useId(), mode: useId() };
  const [q, setQ] = useState(applied.q ?? "");
  const [pending, startTransition] = useTransition();
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Re-sync the input when the URL's q changes from elsewhere (back button,
  // "Clear filters" link) — the "adjust state during render" pattern.
  const [seenQ, setSeenQ] = useState(applied.q);
  if (seenQ !== applied.q) {
    setSeenQ(applied.q);
    setQ(applied.q ?? "");
  }

  const navigate = (next: Partial<AnswerLibraryParams>) => {
    const merged: AnswerLibraryParams = { ...applied, ...next, page: undefined };
    if ("subject" in next && next.subject !== applied.subject) merged.module = undefined;
    startTransition(() => router.replace(`${pathname}${answerLibraryQuery(merged)}`, { scroll: false }));
  };

  const onSearch = (value: string) => {
    setQ(value);
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => navigate({ q: value.trim() || undefined }), 400);
  };

  const clear = () => {
    if (debounce.current) clearTimeout(debounce.current);
    setQ("");
    startTransition(() => router.replace(`${pathname}${answerLibraryQuery({ saved: applied.saved })}`, { scroll: false }));
  };

  const active = hasActiveFilters(applied);

  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        if (debounce.current) clearTimeout(debounce.current);
        navigate({ q: q.trim() || undefined });
      }}
      className="space-y-3"
      aria-busy={pending}
    >
      <div className="relative">
        <Label htmlFor={ids.q} className="sr-only">
          Search your answers
        </Label>
        <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
        <Input
          id={ids.q}
          type="search"
          value={q}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Search by question…"
          maxLength={120}
          className="h-11 pl-9 pr-10"
          autoComplete="off"
        />
        {pending && <Loader2 className="text-muted-foreground absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin" aria-hidden />}
      </div>

      <div className="grid grid-cols-2 gap-2 lg:grid-cols-[1fr_1fr_140px_150px_auto]">
        <div className="space-y-1">
          <Label htmlFor={ids.subject} className="text-xs">
            Subject
          </Label>
          <NativeSelect
            id={ids.subject}
            value={applied.subject ?? ""}
            onChange={(v) => navigate({ subject: v || undefined })}
            placeholder="All Subjects"
            options={subjects.map((s) => ({ value: s.id, label: s.code ? `${s.code} · ${s.name}` : s.name }))}
            allowEmpty
            className="h-10"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={ids.module} className="text-xs">
            Module
          </Label>
          <NativeSelect
            id={ids.module}
            value={applied.module ?? ""}
            onChange={(v) => navigate({ module: v || undefined })}
            placeholder="All Modules"
            options={modules.map((m) => ({ value: m.id, label: `Module ${m.number} · ${m.name}` }))}
            disabled={!applied.subject}
            allowEmpty
            className="h-10"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={ids.marks} className="text-xs">
            Marks
          </Label>
          <NativeSelect
            id={ids.marks}
            value={applied.marks ? String(applied.marks) : ""}
            onChange={(v) => navigate({ marks: v ? (Number(v) as AnswerLibraryParams["marks"]) : undefined })}
            placeholder="All"
            options={ANSWER_MARKS.map((m) => ({ value: String(m), label: `${m} Marks` }))}
            allowEmpty
            className="h-10"
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor={ids.mode} className="text-xs">
            Mode
          </Label>
          <NativeSelect
            id={ids.mode}
            value={applied.mode ?? ""}
            onChange={(v) => navigate({ mode: (v || undefined) as AnswerLibraryParams["mode"] })}
            placeholder="All"
            options={ANSWER_MODES.map((m) => ({ value: m, label: m === "exam" ? "Exam Mode" : "Learn Mode" }))}
            allowEmpty
            className="h-10"
          />
        </div>
        <div className="col-span-2 flex items-end lg:col-span-1">
          <Button type="button" variant="ghost" size="sm" onClick={clear} disabled={!active || pending} className="h-10 w-full lg:w-auto">
            <X aria-hidden /> Clear filters
          </Button>
        </div>
      </div>
    </form>
  );
}
