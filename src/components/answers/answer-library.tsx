import Link from "next/link";
import { Bookmark, ChevronLeft, ChevronRight, MessageSquareText, SearchX } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { AnswerLibraryView } from "@/features/answers/library";
import { answerLibraryQuery } from "@/features/answers/library-schemas";

import { AnswerCard } from "./answer-card";
import { AnswerFilters } from "./answer-filters";

/**
 * Server-rendered library body for /answers (Phase 11E: one library; the
 * Saved view is `applied.saved`): filters, the result list (metadata only),
 * empty states and pagination links.
 */
export function AnswerLibrary({ view }: { view: AnswerLibraryView }) {
  const { page, applied } = view;
  const basePath = "/answers";
  const variant = applied.saved ? "saved" : "history";
  const clearHref = applied.saved ? "/answers?saved=true" : "/answers";
  const pages = Math.max(1, Math.ceil(page.total / page.pageSize));
  const first = page.total === 0 ? 0 : (page.page - 1) * page.pageSize + 1;
  const last = Math.min(page.total, page.page * page.pageSize);

  return (
    <div className="space-y-5">
      {!view.isEmptyLibrary && <AnswerFilters applied={applied} subjects={view.subjects} modules={view.modules} />}

      {view.isEmptyLibrary ? (
        <EmptyState
          icon={variant === "saved" ? Bookmark : MessageSquareText}
          message={variant === "saved" ? "No saved answers yet." : "No answers yet."}
          description={variant === "saved" ? "Save important answers to quickly find them later." : "Ask AI a question to build your answer history."}
          ctaLabel={variant === "saved" ? "Browse All Answers" : "Generate an Answer"}
          ctaHref={variant === "saved" ? "/answers" : "/ask"}
        />
      ) : page.items.length === 0 ? (
        <EmptyState icon={SearchX} message="No answers match your filters." ctaLabel="Clear filters" ctaHref={clearHref} />
      ) : (
        <>
          <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
            Showing {first}–{last} of {page.total} {page.total === 1 ? "answer" : "answers"}
          </p>
          <ul className="space-y-3">
            {page.items.map((a) => (
              <li key={a.id}>
                <AnswerCard answer={a} variant={variant} />
              </li>
            ))}
          </ul>
          {pages > 1 && (
            <nav aria-label="Pagination" className="flex items-center justify-between gap-3 pt-2">
              <PageLink href={`${basePath}${answerLibraryQuery({ ...applied, page: page.page - 1 })}`} disabled={page.page <= 1}>
                <ChevronLeft aria-hidden /> Previous
              </PageLink>
              <span className="text-muted-foreground text-sm">
                Page {page.page} of {pages}
              </span>
              <PageLink href={`${basePath}${answerLibraryQuery({ ...applied, page: page.page + 1 })}`} disabled={page.page >= pages}>
                Next <ChevronRight aria-hidden />
              </PageLink>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

function PageLink({ href, disabled, children }: { href: string; disabled: boolean; children: React.ReactNode }) {
  if (disabled)
    return (
      <Button variant="outline" size="sm" disabled aria-disabled>
        {children}
      </Button>
    );
  return (
    <Button variant="outline" size="sm" asChild>
      <Link href={href}>{children}</Link>
    </Button>
  );
}

function EmptyState({
  icon: Icon,
  message,
  description,
  ctaLabel,
  ctaHref,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  message: string;
  description?: string;
  ctaLabel: string;
  ctaHref: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-12 text-center">
      <span className="bg-muted flex size-11 items-center justify-center rounded-full">
        <Icon className="text-muted-foreground size-5" aria-hidden />
      </span>
      <p className="text-foreground text-sm font-medium">{message}</p>
      {description && <p className="text-muted-foreground -mt-2 text-sm">{description}</p>}
      <Button asChild size="sm" variant="outline">
        <Link href={ctaHref}>{ctaLabel}</Link>
      </Button>
    </div>
  );
}
