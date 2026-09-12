"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { NativeSelect } from "@/components/ask/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  IMPORTANT_QUESTION_PRIORITIES,
  IMPORTANT_QUESTION_PRIORITY_LABELS,
  IMPORTANT_QUESTION_SOURCE_LABELS,
  IMPORTANT_QUESTION_SOURCE_TYPES,
  PUBLICATION_STATUS_LABELS,
  PUBLICATION_STATUSES,
} from "@/types";

import { AcademicCascade, type AcademicSelection } from "./academic-cascade";

export interface ImportantQuestionFilterValues extends AcademicSelection {
  priority: string;
  status: string;
  source: string;
  q: string;
}

/** URL-backed filters (server re-parses them with `adminQuestionFiltersSchema`). */
export function ImportantQuestionFilters({ initial }: { initial: ImportantQuestionFilterValues }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [sel, setSel] = useState<AcademicSelection>(initial);
  const [priority, setPriority] = useState(initial.priority);
  const [status, setStatus] = useState(initial.status);
  const [source, setSource] = useState(initial.source);
  const [q, setQ] = useState(initial.q);
  const [pending, startTransition] = useTransition();

  const apply = () => {
    const next = new URLSearchParams(params.toString());
    next.delete("run");
    const entries: [string, string][] = [
      ["scheme", sel.schemeId],
      ["branch", sel.branchId],
      ["semester", sel.semesterId],
      ["subject", sel.subjectId],
      ["module", sel.moduleId],
      ["priority", priority],
      ["status", status],
      ["source", source],
      ["q", q.trim()],
    ];
    for (const [k, v] of entries) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    startTransition(() => router.replace(`${pathname}?${next.toString()}`));
  };
  const clear = () => {
    setSel({ schemeId: "", branchId: "", semesterId: "", subjectId: "", moduleId: "" });
    setPriority("");
    setStatus("");
    setSource("");
    setQ("");
    startTransition(() => router.replace(pathname));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="space-y-4"
      aria-label="Filter important questions"
    >
      <div className="space-y-1.5">
        <Label htmlFor="iq-filter-q">Search</Label>
        <Input id="iq-filter-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search question text…" maxLength={100} disabled={pending} />
      </div>
      <AcademicCascade value={sel} onChange={setSel} idPrefix="iq-filter" allowEmpty subject="optional" showModule disabled={pending} />
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="iq-filter-priority">Priority</Label>
          <NativeSelect id="iq-filter-priority" value={priority} onChange={setPriority} options={IMPORTANT_QUESTION_PRIORITIES.map((p) => ({ value: p, label: IMPORTANT_QUESTION_PRIORITY_LABELS[p] }))} placeholder="All priorities" allowEmpty disabled={pending} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="iq-filter-status">Status</Label>
          <NativeSelect id="iq-filter-status" value={status} onChange={setStatus} options={PUBLICATION_STATUSES.map((s) => ({ value: s, label: PUBLICATION_STATUS_LABELS[s] }))} placeholder="All statuses" allowEmpty disabled={pending} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="iq-filter-source">Source</Label>
          <NativeSelect id="iq-filter-source" value={source} onChange={setSource} options={IMPORTANT_QUESTION_SOURCE_TYPES.map((s) => ({ value: s, label: IMPORTANT_QUESTION_SOURCE_LABELS[s] }))} placeholder="All sources" allowEmpty disabled={pending} />
        </div>
      </div>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Filtering..." : "Apply filters"}
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={clear} disabled={pending}>
          Clear
        </Button>
      </div>
    </form>
  );
}
