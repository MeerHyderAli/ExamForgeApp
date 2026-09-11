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
    <div role="radiogroup" aria-label="Resource category" className="bg-background/80 supports-[backdrop-filter]:bg-background/60 sticky top-16 z-20 -mx-4 overflow-x-auto px-4 py-2 backdrop-blur sm:mx-0 sm:px-0">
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
                "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-[background-color,border-color,color,transform,box-shadow] duration-150 ease-out outline-none active:scale-[0.97] motion-reduce:active:scale-100",
                "focus-visible:ring-ring/50 focus-visible:ring-[3px]",
                selected
                  ? "border-primary bg-primary text-primary-foreground elevation-1"
                  : "bg-card text-muted-foreground hover:bg-accent hover:border-ring/40 hover:text-accent-foreground dark:bg-input/20"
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
