"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Loader2, Pencil } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  fetchBranches,
  fetchSchemes,
  fetchSemesters,
  updateAcademicProfileAction,
  type AcademicListResult,
} from "@/features/profile/actions";
import type { SettingsFieldErrors } from "@/features/profile/schemas";
import type { AcademicProfile, Branch, Scheme, Semester } from "@/types";

import { Field, SettingsSection, StatusMessage } from "./settings-section";

type Lists = { schemes: Scheme[]; branches: Branch[] };

/**
 * Read view + focused edit form (scheme → branch → semester cascade, same
 * server actions as onboarding). Saving asks for confirmation first.
 */
export function AcademicInformation({ academic }: { academic: AcademicProfile | null }) {
  const [current, setCurrent] = useState(academic);
  const [editing, setEditing] = useState(false);
  const [status, setStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  return (
    <SettingsSection
      title="Academic Information"
      description="Used to pick the right VTU subjects and modules for you."
      action={
        !editing && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setStatus(null);
              setEditing(true);
            }}
            aria-label="Edit academic details"
          >
            <Pencil aria-hidden /> Edit Academic Details
          </Button>
        )
      }
    >
      {editing ? (
        <EditAcademicForm
          initial={current}
          onCancel={() => setEditing(false)}
          onSaved={(next) => {
            setCurrent(next);
            setEditing(false);
            setStatus({ kind: "success", text: "Academic information updated successfully." });
          }}
        />
      ) : (
        <dl className="space-y-3">
          <Field label="Scheme">{current?.scheme?.name ?? "—"}</Field>
          <Field label="Branch">
            {current?.branch?.name ?? "—"}
            {current?.branch?.code ? <span className="text-muted-foreground font-normal"> ({current.branch.code.toUpperCase()})</span> : null}
          </Field>
          <Field label="Semester">{current?.semester ? `Semester ${current.semester.number}` : "—"}</Field>
          {status && <StatusMessage kind={status.kind}>{status.text}</StatusMessage>}
        </dl>
      )}
    </SettingsSection>
  );
}

function EditAcademicForm({
  initial,
  onCancel,
  onSaved,
}: {
  initial: AcademicProfile | null;
  onCancel: () => void;
  onSaved: (next: AcademicProfile) => void;
}) {
  const ids = { scheme: useId(), branch: useId(), semester: useId(), title: useId(), desc: useId() };
  const [lists, setLists] = useState<{ status: "loading" } | { status: "error"; message: string } | ({ status: "ready" } & Lists)>({ status: "loading" });
  const [schemeId, setSchemeId] = useState(initial?.scheme?.id ?? "");
  const [branchId, setBranchId] = useState(initial?.branch?.id ?? "");
  const [semesterId, setSemesterId] = useState(initial?.semester?.id ?? "");
  const [semesters, setSemesters] = useState<{ key: string; result: AcademicListResult<Semester> } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<SettingsFieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [reload, setReload] = useState(0);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inFlight = useRef(false);

  // scheme + branch lists
  useEffect(() => {
    let alive = true;
    Promise.all([fetchSchemes(), fetchBranches()]).then(([s, b]) => {
      if (!alive) return;
      if (s.ok && b.ok) setLists({ status: "ready", schemes: s.items, branches: b.items });
      else setLists({ status: "error", message: !s.ok ? s.message : !b.ok ? b.message : "" });
    });
    return () => {
      alive = false;
    };
  }, [reload]);

  // semesters for the (scheme, branch) pair; stale responses ignored
  const pairKey = schemeId && branchId ? `${schemeId}:${branchId}:${reload}` : null;
  useEffect(() => {
    if (!pairKey) return;
    let alive = true;
    const [s, b] = pairKey.split(":");
    fetchSemesters({ schemeId: s, branchId: b }).then((result) => alive && setSemesters({ key: pairKey, result }));
    return () => {
      alive = false;
    };
  }, [pairKey]);

  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (confirming && !d.open) d.showModal();
    if (!confirming && d.open) d.close();
  }, [confirming]);

  const semesterList = semesters?.key === pairKey ? semesters.result : null;
  const semesterOptions = semesterList?.ok ? semesterList.items : [];
  const semestersLoading = !!pairKey && semesterList === null;

  const changed =
    schemeId !== (initial?.scheme?.id ?? "") || branchId !== (initial?.branch?.id ?? "") || semesterId !== (initial?.semester?.id ?? "");
  const complete = !!schemeId && !!branchId && !!semesterId;

  const chooseScheme = (id: string) => {
    if (id === schemeId) return;
    setSchemeId(id);
    setBranchId("");
    setSemesterId("");
    setFieldErrors({});
  };
  const chooseBranch = (id: string) => {
    if (id === branchId) return;
    setBranchId(id);
    setSemesterId("");
    setFieldErrors({});
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!complete || !changed) return;
    setConfirming(true);
  };

  const confirm = () => {
    if (inFlight.current) return;
    inFlight.current = true;
    setError(null);
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof updateAcademicProfileAction>>;
      try {
        r = await updateAcademicProfileAction({ schemeId, branchId, semesterId });
      } catch {
        r = { ok: false, message: "We couldn't update your academic information. Please try again." };
      }
      inFlight.current = false;
      setConfirming(false);
      if (r.ok && lists.status === "ready") {
        onSaved({
          scheme: lists.schemes.find((s) => s.id === schemeId) ?? null,
          branch: lists.branches.find((b) => b.id === branchId) ?? null,
          semester: semesterOptions.find((s) => s.id === semesterId) ?? null,
        });
      } else if (!r.ok) {
        if (r.fieldErrors) setFieldErrors(r.fieldErrors);
        if (r.message || !r.fieldErrors) setError(r.message ?? "We couldn't update your academic information. Please try again.");
      }
    });
  };

  if (lists.status === "loading") {
    return (
      <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Loading academic options…
      </p>
    );
  }
  if (lists.status === "error") {
    return (
      <div className="space-y-3">
        <StatusMessage kind="error">{lists.message || "Academic data is currently unavailable. Please try again later."}</StatusMessage>
        <div className="flex gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => { setLists({ status: "loading" }); setReload((k) => k + 1); }}>
            Retry
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Cancel
          </Button>
        </div>
      </div>
    );
  }

  const err = (k: keyof SettingsFieldErrors) =>
    fieldErrors[k] ? (
      <p id={`${ids[k === "schemeId" ? "scheme" : k === "branchId" ? "branch" : "semester"]}-err`} role="alert" className="text-destructive text-xs">
        {fieldErrors[k]}
      </p>
    ) : null;

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor={ids.scheme}>Scheme</Label>
          <NativeSelect
            id={ids.scheme}
            value={schemeId}
            onChange={chooseScheme}
            placeholder="Select a scheme"
            options={lists.schemes.map((s) => ({ value: s.id, label: s.name }))}
            disabled={pending}
            aria-invalid={!!fieldErrors.schemeId}
          />
          {err("schemeId")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.branch}>Branch</Label>
          <NativeSelect
            id={ids.branch}
            value={branchId}
            onChange={chooseBranch}
            placeholder={schemeId ? "Select a branch" : "Select a scheme first"}
            options={lists.branches.map((b) => ({ value: b.id, label: b.code ? `${b.code.toUpperCase()} · ${b.name}` : b.name }))}
            disabled={pending || !schemeId}
            aria-invalid={!!fieldErrors.branchId}
          />
          {err("branchId")}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={ids.semester}>Semester</Label>
          <NativeSelect
            id={ids.semester}
            value={semesterId}
            onChange={(v) => { setSemesterId(v); setFieldErrors({}); }}
            placeholder={
              !pairKey ? "Select scheme and branch first" : semestersLoading ? "Loading semesters…" : semesterList && !semesterList.ok ? "Couldn't load semesters" : semesterOptions.length === 0 ? "No semesters available" : "Select a semester"
            }
            options={semesterOptions.map((s) => ({ value: s.id, label: `Semester ${s.number}` }))}
            disabled={pending || !pairKey || semestersLoading || semesterOptions.length === 0}
            aria-busy={semestersLoading}
            aria-invalid={!!fieldErrors.semesterId}
          />
          {err("semesterId")}
          {semesterList && !semesterList.ok && (
            <Button type="button" variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => setReload((k) => k + 1)}>
              Retry loading semesters
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending || !complete || !changed}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {pending ? "Updating academic information..." : "Save Changes"}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={pending}>
          Cancel
        </Button>
      </div>
      {error && <StatusMessage kind="error">{error}</StatusMessage>}

      <dialog
        ref={dialogRef}
        aria-labelledby={ids.title}
        aria-describedby={ids.desc}
        onClose={() => setConfirming(false)}
        onCancel={(e) => pending && e.preventDefault()}
        className="bg-background text-foreground m-auto w-[calc(100%-2rem)] max-w-md rounded-xl border p-0 shadow-lg backdrop:bg-black/50"
      >
        {confirming && (
          <div className="space-y-4 p-6">
            <div className="space-y-1.5">
              <h2 id={ids.title} className="text-lg font-semibold">
                Change academic information?
              </h2>
              <p id={ids.desc} className="text-muted-foreground text-sm">
                Your new academic profile will be used for future AI answers and quizzes. Your existing study history will remain unchanged.
              </p>
            </div>
            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={() => setConfirming(false)} disabled={pending} autoFocus>
                Cancel
              </Button>
              <Button type="button" onClick={confirm} disabled={pending}>
                {pending && <Loader2 className="animate-spin" aria-hidden />}
                {pending ? "Updating..." : "Confirm Changes"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </form>
  );
}
