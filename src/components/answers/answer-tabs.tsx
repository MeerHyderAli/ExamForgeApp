import Link from "next/link";
import { Bookmark, Library } from "lucide-react";

import { answerLibraryQuery, type AnswerLibraryParams } from "@/features/answers/library-schemas";
import { cn } from "@/lib/utils";

/**
 * "All Answers | Saved" switch for the consolidated library (Phase 11E).
 * Server-rendered links carrying the current filters, so the two views
 * compose with subject/module/search and stay bookmarkable. Semantics:
 * a navigation landmark with `aria-current="page"` on the active view —
 * real links, not JS tabs, so they work without hydration.
 */
export function AnswerTabs({ applied }: { applied: AnswerLibraryParams }) {
  const tabs = [
    { key: "all", label: "All Answers", icon: Library, active: !applied.saved, href: `/answers${answerLibraryQuery({ ...applied, saved: undefined, page: undefined })}` },
    { key: "saved", label: "Saved", icon: Bookmark, active: !!applied.saved, href: `/answers${answerLibraryQuery({ ...applied, saved: true, page: undefined })}` },
  ] as const;
  return (
    <nav aria-label="Answer views">
      <ul className="bg-muted text-muted-foreground inline-flex h-10 items-center gap-1 rounded-lg p-1">
        {tabs.map((t) => (
          <li key={t.key}>
            <Link
              href={t.href}
              aria-current={t.active ? "page" : undefined}
              className={cn(
                "focus-visible:ring-ring/50 inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium outline-none transition-colors focus-visible:ring-[3px]",
                t.active ? "bg-background text-foreground shadow-sm" : "hover:text-foreground"
              )}
            >
              <t.icon className="size-4" aria-hidden />
              {t.label}
              {t.active && <span className="sr-only"> (current view)</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
