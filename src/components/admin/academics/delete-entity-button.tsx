"use client";

import { useState, useTransition } from "react";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { deleteEntityAction, fetchEntityDependentsAction } from "@/features/admin/academics/actions";
import { type AcademicEntityKind, DEPENDENT_LABELS } from "@/features/admin/academics/schemas";

/**
 * Deliberate, dependency-aware DELETE control for a catalog entity.
 *
 * Archive/restore remains the PRIMARY action on every row; this is a secondary,
 * visually de-emphasised control. On open it fetches LIVE dependency counts
 * from the server (never hardcoded): if anything depends on the entity the
 * delete is disabled and the admin is told to archive instead; only a fully
 * dependency-free entity can be deleted, behind an explicit confirmation. The
 * server action re-checks admin auth AND the dependency counts, and the DB
 * function re-checks transactionally — this UI is the friendly layer, not the
 * security boundary.
 */
export function DeleteEntityButton({
  kind,
  id,
  label,
  onDeleted,
}: {
  kind: AcademicEntityKind;
  id: string;
  label: string;
  onDeleted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [dependents, setDependents] = useState<{ dependent: string; count: number }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function openDialog() {
    setOpen(true);
    setError(null);
    setDependents(null);
    setLoading(true);
    fetchEntityDependentsAction({ kind, id })
      .then((r) => {
        if (r.ok) setDependents(r.dependents);
        else setError(r.message ?? "We couldn't check dependencies.");
      })
      .catch(() => setError("We couldn't check dependencies."))
      .finally(() => setLoading(false));
  }

  const blocked = (dependents?.length ?? 0) > 0;

  function confirmDelete() {
    start(async () => {
      const r = await deleteEntityAction({ kind, id });
      if (r.ok) {
        setOpen(false);
        onDeleted();
      } else {
        setError(("message" in r && r.message) || "We couldn't delete this item.");
      }
    });
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={`Delete ${label}`}
        title={`Delete ${label}`}
        className="text-muted-foreground hover:text-danger"
        onClick={openDialog}
      >
        <Trash2 className="size-4" />
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={(o) => !pending && setOpen(o)}
        title={`Delete ${label}?`}
        tone="danger"
        pending={pending}
        confirmDisabled={loading || blocked || error !== null}
        confirmLabel={blocked ? "Delete unavailable" : "Delete permanently"}
        cancelLabel="Cancel"
        onConfirm={confirmDelete}
        description={
          <div className="space-y-2">
            {loading ? (
              <p>Checking for dependent records…</p>
            ) : error ? (
              <p className="text-danger">{error}</p>
            ) : blocked ? (
              <div className="space-y-2">
                <p>
                  This can’t be deleted because other records depend on it. Deleting would risk student or content
                  history, so it’s blocked. <strong>Archive it instead</strong> to hide it from students while keeping
                  everything intact.
                </p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {dependents!.map((d) => (
                    <li key={d.dependent}>
                      {d.count} {DEPENDENT_LABELS[d.dependent] ?? d.dependent}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p>
                This {kind} has no dependent records, so it can be permanently deleted. This cannot be undone. Prefer
                archiving if you might need it later.
              </p>
            )}
          </div>
        }
      />
    </>
  );
}
