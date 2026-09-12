"use client";

import { useId } from "react";
import { Search, X } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { hasActiveResourceFilters, type ResourceFilterState } from "@/features/student-corner/filters";
import type { SubjectWithModules } from "@/types";

/** Search + subject + module controls. Module is disabled until a subject is chosen. */
export function ResourceFilters({
  filters,
  subjects,
  onChange,
  onClear,
}: {
  filters: ResourceFilterState;
  subjects: SubjectWithModules[];
  onChange: (next: Partial<ResourceFilterState>) => void;
  onClear: () => void;
}) {
  const ids = { q: useId(), subject: useId(), module: useId() };
  const subject = subjects.find((s) => s.id === filters.subjectId) ?? null;
  const modules = subject?.modules ?? [];
  const active = hasActiveResourceFilters(filters);

  return (
    <div className="space-y-3">
      <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)]">
        <div className="space-y-1.5">
          <Label htmlFor={ids.q}>Search</Label>
          <div className="relative">
            <Search
              aria-hidden
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
            />
            <Input
              id={ids.q}
              type="search"
              value={filters.q}
              onChange={(e) => onChange({ q: e.target.value })}
              placeholder="Search resources…"
              className="h-11 pl-9"
              autoComplete="off"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.subject}>Subject</Label>
          <NativeSelect
            id={ids.subject}
            value={filters.subjectId ?? ""}
            onChange={(v) => onChange({ subjectId: v || null, moduleId: null })}
            options={subjects.map((s) => ({ value: s.id, label: s.code ? `${s.code} · ${s.name}` : s.name }))}
            placeholder="All Subjects"
            allowEmpty
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.module}>Module</Label>
          <NativeSelect
            id={ids.module}
            value={filters.moduleId ?? ""}
            onChange={(v) => onChange({ moduleId: v || null })}
            options={modules.map((m) => ({ value: m.id, label: `Module ${m.number} · ${m.name}` }))}
            placeholder={subject ? "All Modules" : "Select a subject first"}
            disabled={!subject}
            allowEmpty
            aria-describedby={!subject ? `${ids.module}-hint` : undefined}
          />
          {!subject ? (
            <p id={`${ids.module}-hint`} className="sr-only">
              Choose a subject to filter by module.
            </p>
          ) : null}
        </div>
      </div>
      {active ? (
        <div>
          <Button type="button" variant="ghost" size="sm" onClick={onClear}>
            <X aria-hidden />
            Clear filters
          </Button>
        </div>
      ) : null}
    </div>
  );
}
