"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";

import { PublicationStatusBadge } from "@/components/admin/document-status-badge";
import { MarksBadge, PriorityBadge } from "@/components/important-questions/question-badges";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  archiveImportantQuestionsAction,
  deleteDraftImportantQuestionsAction,
  publishImportantQuestionsAction,
} from "@/features/important-questions/actions";
import { GENERATION_STATUS_LABELS, type ImportantQuestionGeneration, type ImportantQuestionWithScope } from "@/types";

import { ImportantQuestionEditor } from "./important-question-editor";

/**
 * Review one generation run: questions grouped by module, with per-question
 * edit / remove (draft delete) / select, and "Publish selected" /
 * "Publish all drafts". Every mutation goes through the same server actions
 * as the main list; nothing is auto-published.
 */
export function GenerationReview({
  generation,
  questions,
  modules,
}: {
  generation: ImportantQuestionGeneration;
  questions: ImportantQuestionWithScope[];
  modules: { id: string; number: number; name: string }[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<ImportantQuestionWithScope | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const grouped = useMemo(() => {
    const byModule = new Map<string, ImportantQuestionWithScope[]>();
    for (const q of questions) byModule.set(q.module_id, [...(byModule.get(q.module_id) ?? []), q]);
    return modules.filter((m) => byModule.has(m.id)).map((m) => ({ module: m, items: byModule.get(m.id) ?? [] }));
  }, [questions, modules]);

  const drafts = questions.filter((q) => q.publication_status === "draft");
  const published = questions.filter((q) => q.publication_status === "published").length;
  const failed = generation.status === "failed";

  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null);
  const act = (kind: "publish" | "archive" | "delete", ids: string[], confirmDelete = false) => {
    if (ids.length === 0) return;
    if (kind === "delete" && !confirmDelete) {
      setPendingDelete(ids);
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const r = kind === "publish" ? await publishImportantQuestionsAction({ ids }) : kind === "archive" ? await archiveImportantQuestionsAction({ ids }) : await deleteDraftImportantQuestionsAction({ ids });
      if (!r.ok) {
        setMessage(r.message);
        return;
      }
      const n = "deletedIds" in r ? r.deletedIds.length : r.updatedIds.length;
      setMessage(`${kind === "publish" ? "Published" : kind === "archive" ? "Archived" : "Removed"} ${n} question${n === 1 ? "" : "s"}.`);
      setSelected(new Set());
      router.refresh();
    });
  };
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            Generation {GENERATION_STATUS_LABELS[generation.status].toLowerCase()}
          </CardTitle>
          <CardDescription>
            {new Date(generation.created_at).toLocaleString("en-IN")} · {generation.syllabus_document_count} syllabus + {generation.pyq_document_count} question paper document{generation.pyq_document_count === 1 ? "" : "s"}
            {generation.model_name ? ` · model ${generation.model_name}` : ""}
            {generation.skipped_duplicate_count > 0 ? ` · ${generation.skipped_duplicate_count} duplicate${generation.skipped_duplicate_count === 1 ? "" : "s"} skipped` : ""}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          {failed && (
            <p role="alert" className="text-destructive">
              This generation failed ({generation.error_code ?? "unknown error"}). No questions were saved.
            </p>
          )}
          {generation.analysis_summary && <p className="text-muted-foreground">{generation.analysis_summary}</p>}
          <p>
            {questions.length} question{questions.length === 1 ? "" : "s"} · {drafts.length} draft · {published} published · {questions.length - drafts.length - published} archived
          </p>
        </CardContent>
      </Card>

      {questions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground mr-2 tabular-nums" aria-live="polite">
            {selected.size} selected
          </span>
          <Button size="sm" disabled={pending || selected.size === 0} onClick={() => act("publish", [...selected])}>
            Publish selected
          </Button>
          <Button size="sm" variant="outline" disabled={pending || drafts.length === 0} onClick={() => act("publish", drafts.map((q) => q.id))}>
            Publish all drafts ({drafts.length})
          </Button>
          <Button size="sm" variant="outline" disabled={pending || selected.size === 0} onClick={() => act("archive", [...selected])}>
            Archive selected
          </Button>
          <Button size="sm" variant="ghost" className="text-destructive" disabled={pending || selected.size === 0} onClick={() => act("delete", [...selected])}>
            Remove selected drafts
          </Button>
          <Button size="sm" variant="ghost" asChild>
            <Link href={`/admin/important-questions?run=${generation.id}`}>Open in list</Link>
          </Button>
          {pending && <Loader2 className="text-muted-foreground size-4 animate-spin" aria-label="Working" />}
        </div>
      )}
      {message && (
        <p role="status" className="text-muted-foreground text-sm">
          {message}
        </p>
      )}

      {grouped.map(({ module, items }) => (
        <section key={module.id} aria-labelledby={`mod-${module.id}`} className="space-y-2">
          <h2 id={`mod-${module.id}`} className="text-base font-semibold">
            Module {module.number}: {module.name}
          </h2>
          <ul className="divide-y rounded-xl border">
            {items.map((q) => (
              <li key={q.id} className="flex items-start gap-3 p-3">
                <input type="checkbox" className="mt-1 size-4" aria-label={`Select: ${q.question.slice(0, 40)}`} checked={selected.has(q.id)} onChange={() => toggle(q.id)} disabled={pending} />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-sm">{q.question}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <PriorityBadge priority={q.priority} />
                    <MarksBadge marks={q.marks} />
                    <PublicationStatusBadge status={q.publication_status} />
                    {q.ai_confidence !== null && <span className="text-muted-foreground text-xs">confidence {q.ai_confidence}</span>}
                    {q.evidence && <span className="text-muted-foreground text-xs">· {q.evidence}</span>}
                  </div>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <Button size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(q)}>
                    Edit
                  </Button>
                  {q.publication_status === "draft" && (
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => act("publish", [q.id])}>
                      Publish
                    </Button>
                  )}
                  {q.publication_status === "draft" ? (
                    <Button size="sm" variant="ghost" className="text-destructive" disabled={pending} onClick={() => act("delete", [q.id])}>
                      Remove
                    </Button>
                  ) : q.publication_status === "published" ? (
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => act("archive", [q.id])}>
                      Archive
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {editing && <ImportantQuestionEditor key={editing.id} question={editing} modules={modules} open onClose={() => setEditing(null)} onSaved={() => router.refresh()} />}
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title={`Remove ${pendingDelete?.length ?? 0} draft question${pendingDelete?.length === 1 ? "" : "s"}?`}
        description="They will be removed from this generation. This cannot be undone."
        confirmLabel="Remove"
        pending={pending}
        onConfirm={() => {
          const ids = pendingDelete ?? [];
          setPendingDelete(null);
          act("delete", ids, true);
        }}
      />
    </div>
  );
}
