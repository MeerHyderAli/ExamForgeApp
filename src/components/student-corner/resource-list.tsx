"use client";

import { useMemo, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { categoryFor } from "@/features/student-corner/constants";
import {
  applyResourceFilters,
  buildAcademicNames,
  countByType,
  DEFAULT_FILTERS,
  hasActiveResourceFilters,
  resourceFiltersToQuery,
  type ResourceFilterState,
} from "@/features/student-corner/filters";
import type { SubjectWithModules } from "@/types";
import type { StudentSafeDocument } from "@/types/document";

import { ResourceCategoryFilter } from "./resource-category-filter";
import { ResourceFilters } from "./resource-filters";
import { StudentCornerEmptyState } from "./student-corner-empty-state";
import { StudentResourceCard } from "./student-resource-card";

/**
 * Interactive part of Student Corner. Receives the server-authorized,
 * already-scoped resources and filters them client-side (volumes per
 * semester are small; `filters.ts` is framework-free so this can move to
 * the server later). Filter state is mirrored to the URL (replace, no
 * scroll) so links/back-forward work; the URL never widens the data.
 */
export function ResourceList({
  resources,
  subjects,
  subjectsFailed,
  initialFilters,
}: {
  resources: StudentSafeDocument[];
  subjects: SubjectWithModules[];
  subjectsFailed: boolean;
  initialFilters: ResourceFilterState;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const [filters, setFilters] = useState<ResourceFilterState>(initialFilters);
  const names = useMemo(() => buildAcademicNames(subjects), [subjects]);
  const counts = useMemo(() => countByType(resources), [resources]);
  const visible = useMemo(() => applyResourceFilters(resources, filters, names), [resources, filters, names]);

  const update = (next: Partial<ResourceFilterState>) => {
    const merged = { ...filters, ...next };
    setFilters(merged);
    startTransition(() => router.replace(`${pathname}${resourceFiltersToQuery(merged)}`, { scroll: false }));
  };
  const clear = () => update(DEFAULT_FILTERS);

  const active = hasActiveResourceFilters(filters);
  const clearButton = (
    <Button type="button" variant="outline" size="sm" onClick={clear}>
      Clear filters
    </Button>
  );

  return (
    <div className="space-y-5">
      <ResourceCategoryFilter value={filters.type} counts={counts} onChange={(type) => update({ type })} />
      <ResourceFilters filters={filters} subjects={subjects} onChange={update} onClear={clear} />
      {subjectsFailed ? (
        <Alert>
          <AlertCircle aria-hidden />
          <AlertTitle>Subject list unavailable</AlertTitle>
          <AlertDescription>Subject and module filters are temporarily unavailable. Resources are still listed below.</AlertDescription>
        </Alert>
      ) : null}

      <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
        {visible.length === resources.length
          ? `${resources.length} ${resources.length === 1 ? "resource" : "resources"}`
          : `${visible.length} of ${resources.length} resources`}
      </p>

      {resources.length === 0 ? (
        <StudentCornerEmptyState variant="none" />
      ) : visible.length === 0 ? (
        filters.q || filters.subjectId || filters.moduleId ? (
          <StudentCornerEmptyState variant="no-match" action={clearButton} />
        ) : (
          <StudentCornerEmptyState
            variant="category"
            message={filters.type !== "all" ? categoryFor(filters.type).emptyMessage : undefined}
            action={active ? clearButton : undefined}
          />
        )
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((doc) => (
            <li key={doc.id}>
              <StudentResourceCard doc={doc} names={names} highlight={filters.q} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
