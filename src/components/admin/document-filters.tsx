"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { NativeSelect } from "@/components/ask/native-select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPES,
  PROCESSING_STATUS_LABELS,
  PROCESSING_STATUSES,
  PUBLICATION_STATUS_LABELS,
  PUBLICATION_STATUSES,
} from "@/types";

import { AcademicCascade, type AcademicSelection } from "./academic-cascade";

export interface DocumentFilterValues extends AcademicSelection {
  type: string;
  publication: string;
  processing: string;
}

/** URL-backed filters (server re-parses them with `documentFiltersSchema`). */
export function DocumentFilters({ initial }: { initial: DocumentFilterValues }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [sel, setSel] = useState<AcademicSelection>(initial);
  const [type, setType] = useState(initial.type);
  const [publication, setPublication] = useState(initial.publication);
  const [processing, setProcessing] = useState(initial.processing);
  const [pending, startTransition] = useTransition();

  const apply = () => {
    const next = new URLSearchParams(params.toString());
    const entries: [string, string][] = [
      ["scheme", sel.schemeId],
      ["branch", sel.branchId],
      ["semester", sel.semesterId],
      ["subject", sel.subjectId],
      ["type", type],
      ["publication", publication],
      ["processing", processing],
    ];
    for (const [k, v] of entries) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    startTransition(() => router.replace(`${pathname}?${next.toString()}`));
  };
  const clear = () => {
    setSel({ schemeId: "", branchId: "", semesterId: "", subjectId: "", moduleId: "" });
    setType("");
    setPublication("");
    setProcessing("");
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
      <div className="grid gap-4 sm:grid-cols-3">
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
          <Label htmlFor="filter-publication">Publication</Label>
          <NativeSelect
            id="filter-publication"
            value={publication}
            onChange={setPublication}
            options={PUBLICATION_STATUSES.map((s) => ({ value: s, label: PUBLICATION_STATUS_LABELS[s] }))}
            placeholder="All"
            allowEmpty
            disabled={pending}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filter-processing">Processing</Label>
          <NativeSelect
            id="filter-processing"
            value={processing}
            onChange={setProcessing}
            options={PROCESSING_STATUSES.map((s) => ({ value: s, label: PROCESSING_STATUS_LABELS[s] }))}
            placeholder="All"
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
