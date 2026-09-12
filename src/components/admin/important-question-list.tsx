"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Loader2 } from "lucide-react";

import { PublicationStatusBadge } from "@/components/admin/document-status-badge";
import { MarksBadge, PriorityBadge, SourceBadge } from "@/components/important-questions/question-badges";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  archiveImportantQuestionsAction,
  deleteDraftImportantQuestionsAction,
  publishImportantQuestionsAction,
  unpublishImportantQuestionsAction,
} from "@/features/important-questions/actions";
import type { ImportantQuestionWithScope } from "@/types";

import { ImportantQuestionEditor } from "./important-question-editor";

const dateFmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium" });

type Action = "publish" | "unpublish" | "archive" | "delete";

/**
 * Admin table of important questions with selection + bulk actions and
 * per-row edit/publish/archive. Every action re-validates server-side; the
 * table re-renders from the server after each change.
 */
export function ImportantQuestionList({
  questions,
  modulesBySubject,
}: {
  questions: ImportantQuestionWithScope[];
  modulesBySubject: Record<string, { id: string; number: number; name: string }[]>;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<ImportantQuestionWithScope | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allSelected = questions.length > 0 && questions.every((q) => selected.has(q.id));

  const [pendingDelete, setPendingDelete] = useState<string[] | null>(null);
  const run = (action: Action, ids: string[], confirmDelete = false) => {
    if (ids.length === 0) return;
    if (action === "delete" && !confirmDelete) {
      setPendingDelete(ids);
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const r =
        action === "publish"
          ? await publishImportantQuestionsAction({ ids })
          : action === "unpublish"
            ? await unpublishImportantQuestionsAction({ ids })
            : action === "archive"
              ? await archiveImportantQuestionsAction({ ids })
              : await deleteDraftImportantQuestionsAction({ ids });
      if (!r.ok) {
        setMessage(r.message);
        return;
      }
      const n = "deletedIds" in r ? r.deletedIds.length : r.updatedIds.length;
      const skipped = "skippedIds" in r ? r.skippedIds.length : ids.length - n;
      const verb = action === "publish" ? "Published" : action === "unpublish" ? "Moved to draft" : action === "archive" ? "Archived" : "Deleted";
      setMessage(`${verb} ${n} question${n === 1 ? "" : "s"}${skipped ? ` · ${skipped} skipped (not allowed from current status)` : ""}.`);
      setSelected(new Set());
      router.refresh();
    });
  };

  if (questions.length === 0) {
    return (
      <div className="text-muted-foreground rounded-xl border border-dashed p-8 text-center text-sm">
        No important questions match these filters.{" "}
        <Link href="/admin/important-questions/new" className="text-foreground underline underline-offset-4">
          Add one manually
        </Link>{" "}
        or{" "}
        <Link href="/admin/important-questions/generate" className="text-foreground underline underline-offset-4">
          generate with AI
        </Link>
        .
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground mr-2 tabular-nums" aria-live="polite">
          {selected.size} selected
        </span>
        <Button size="sm" variant="outline" disabled={pending || selected.size === 0} onClick={() => run("publish", [...selected])}>
          Publish
        </Button>
        <Button size="sm" variant="outline" disabled={pending || selected.size === 0} onClick={() => run("unpublish", [...selected])}>
          Unpublish
        </Button>
        <Button size="sm" variant="outline" disabled={pending || selected.size === 0} onClick={() => run("archive", [...selected])}>
          Archive
        </Button>
        <Button size="sm" variant="ghost" className="text-destructive" disabled={pending || selected.size === 0} onClick={() => run("delete", [...selected])}>
          Delete drafts
        </Button>
        {pending && <Loader2 className="text-muted-foreground size-4 animate-spin" aria-label="Working" />}
      </div>
      {message && (
        <p role="status" className="text-muted-foreground text-sm">
          {message}
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full min-w-[56rem] text-sm">
          <thead className="bg-muted/50 text-muted-foreground text-left text-xs uppercase tracking-wide">
            <tr>
              <th className="p-3">
                <input type="checkbox" aria-label="Select all" className="size-4" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(questions.map((q) => q.id)))} />
              </th>
              <th className="p-3 font-medium">Question</th>
              <th className="p-3 font-medium">Subject · Module</th>
              <th className="p-3 font-medium">Marks</th>
              <th className="p-3 font-medium">Priority</th>
              <th className="p-3 font-medium">Source</th>
              <th className="p-3 font-medium">Status</th>
              <th className="p-3 font-medium">Created</th>
              <th className="p-3 font-medium">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {questions.map((q) => (
              <tr key={q.id} className="align-top">
                <td className="p-3">
                  <input type="checkbox" aria-label={`Select question ${q.question.slice(0, 40)}`} className="size-4" checked={selected.has(q.id)} onChange={() => toggle(q.id)} />
                </td>
                <td className="max-w-md p-3">
                  <p className="line-clamp-3" title={q.question}>
                    {q.question}
                  </p>
                </td>
                <td className="p-3 whitespace-nowrap">
                  <div>{q.subject?.code ?? q.subject?.name ?? "—"}</div>
                  <div className="text-muted-foreground text-xs">{q.module ? `Module ${q.module.number}` : "—"}</div>
                </td>
                <td className="p-3 whitespace-nowrap">{q.marks === null ? <span className="text-muted-foreground">—</span> : <MarksBadge marks={q.marks} />}</td>
                <td className="p-3 whitespace-nowrap">
                  <PriorityBadge priority={q.priority} />
                </td>
                <td className="p-3 whitespace-nowrap">
                  <SourceBadge source={q.source_type} />
                </td>
                <td className="p-3 whitespace-nowrap">
                  <PublicationStatusBadge status={q.publication_status} />
                </td>
                <td className="text-muted-foreground p-3 whitespace-nowrap">{dateFmt.format(new Date(q.created_at))}</td>
                <td className="p-3 whitespace-nowrap">
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(q)}>
                      Edit
                    </Button>
                    {q.publication_status !== "published" && (
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run("publish", [q.id])}>
                        Publish
                      </Button>
                    )}
                    {q.publication_status !== "archived" && (
                      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run("archive", [q.id])}>
                        Archive
                      </Button>
                    )}
                    {q.generation_run_id && (
                      <Button size="sm" variant="ghost" asChild>
                        <Link href={`/admin/important-questions/generate/${q.generation_run_id}`}>Generation</Link>
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && (
        <ImportantQuestionEditor
          key={editing.id}
          question={editing}
          modules={modulesBySubject[editing.subject_id] ?? (editing.module ? [editing.module] : [])}
          open
          onClose={() => setEditing(null)}
          onSaved={() => router.refresh()}
        />
      )}
      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title={`Permanently delete ${pendingDelete?.length ?? 0} draft question${pendingDelete?.length === 1 ? "" : "s"}?`}
        description="Published or archived questions are skipped. This cannot be undone."
        confirmLabel="Delete"
        pending={pending}
        onConfirm={() => {
          const ids = pendingDelete ?? [];
          setPendingDelete(null);
          run("delete", ids, true);
        }}
      />
    </div>
  );
}
