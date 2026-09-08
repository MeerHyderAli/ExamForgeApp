"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { NativeSelect } from "@/components/ask/native-select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  DOCUMENT_STATUS_LABELS,
  DOCUMENT_STATUSES,
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPES,
} from "@/types";

import { AcademicCascade, type AcademicSelection } from "./academic-cascade";

/** URL-backed filters (server re-parses them with `documentFiltersSchema`). */
export function DocumentFilters({ initial }: { initial: AcademicSelection & { type: string; status: string } }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [sel, setSel] = useState<AcademicSelection>(initial);
  const [type, setType] = useState(initial.type);
  const [status, setStatus] = useState(initial.status);
  const [pending, startTransition] = useTransition();

  const apply = () => {
    const next = new URLSearchParams(params.toString());
    const entries: [string, string][] = [
      ["scheme", sel.schemeId],
      ["branch", sel.branchId],
      ["semester", sel.semesterId],
      ["subject", sel.subjectId],
      ["type", type],
      ["status", status],
    ];
    for (const [k, v] of entries) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    startTransition(() => router.replace(`${pathname}?${next.toString()}`));
  };
  const clear = () => {
    setSel({ schemeId: "", branchId: "", semesterId: "", subjectId: "" });
    setType("");
    setStatus("");
    startTransition(() => router.replace(pathname));
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
      className="space-y-4"
      aria-label="Filter documents"
    >
      <AcademicCascade value={sel} onChange={setSel} idPrefix="filter" allowEmpty disabled={pending} />
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="filter-type">Document type</Label>
          <NativeSelect
            id="filter-type"
            value={type}
            onChange={setType}
            options={DOCUMENT_TYPES.map((t) => ({ value: t, label: DOCUMENT_TYPE_LABELS[t] }))}
            placeholder="All types"
            allowEmpty
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-status">Status</Label>
          <NativeSelect
            id="filter-status"
            value={status}
            onChange={setStatus}
            options={DOCUMENT_STATUSES.map((s) => ({ value: s, label: DOCUMENT_STATUS_LABELS[s] }))}
            placeholder="All statuses"
            allowEmpty
            disabled={pending}
          />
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
