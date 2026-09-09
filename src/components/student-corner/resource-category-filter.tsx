"use client";

import { LayoutGrid } from "lucide-react";

import { RESOURCE_CATEGORIES } from "@/features/student-corner/constants";
import { CATEGORY_ICONS } from "@/features/student-corner/icons";
import { cn } from "@/lib/utils";
import type { DocumentType } from "@/types/document";

type Value = DocumentType | "all";

/**
 * Category pills (radio semantics). Horizontally scrollable on small
 * screens; selection is conveyed by `aria-checked`, a filled style AND the
 * count text — never colour alone.
 */
export function ResourceCategoryFilter({
  value,
  counts,
  onChange,
}: {
  value: Value;
  counts: Record<Value, number>;
  onChange: (v: Value) => void;
}) {
  const items: { value: Value; label: string; icon: typeof LayoutGrid }[] = [
    { value: "all", label: "All Resources", icon: LayoutGrid },
    ...RESOURCE_CATEGORIES.map((c) => ({ value: c.type, label: c.label, icon: CATEGORY_ICONS[c.type] })),
  ];
  return (
    <div role="radiogroup" aria-label="Resource category" className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <div className="flex w-max gap-2 pb-1 sm:flex-wrap">
        {items.map(({ value: v, label, icon: Icon }) => {
          const selected = v === value;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(v)}
              className={cn(
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition-colors outline-none",
                "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                selected
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
              <span className={cn("tabular-nums", selected ? "opacity-90" : "text-muted-foreground")}>
                ({counts[v]})
              </span>
              {selected ? <span className="sr-only">(selected)</span> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
