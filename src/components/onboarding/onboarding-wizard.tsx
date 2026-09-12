"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Check, Loader2, RefreshCw } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  completeOnboarding,
  fetchBranches,
  fetchSchemes,
  fetchSemesters,
  type AcademicListResult,
} from "@/features/profile/actions";
import { fullNameSchema, type OnboardingFieldErrors } from "@/features/profile/schemas";
import type { Branch, Scheme, Semester } from "@/types";

import { ChoiceList } from "./choice-list";

/**
 * Five-step onboarding wizard (name → scheme → branch → semester → review).
 *
 * State is held in memory for the whole flow, so going back never loses a
 * selection. Academic lists come from the database via server actions —
 * nothing academic is hardcoded here. Schemes and branches are fetched by
 * the server page for the first paint; the client can refetch them when
 * the user retries after a failure.
 */

const STEPS = [
  { key: "name", title: "Welcome", short: "Name" },
  { key: "scheme", title: "Your VTU scheme", short: "Scheme" },
  { key: "branch", title: "Your branch", short: "Branch" },
  { key: "semester", title: "Your semester", short: "Semester" },
  { key: "review", title: "Review & finish", short: "Review" },
] as const;

type StepKey = (typeof STEPS)[number]["key"];

type Async<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; items: T[] };

function fromResult<T>(r: AcademicListResult<T>): Async<T> {
  return r.ok ? { status: "ready", items: r.items } : { status: "error", message: r.message };
}

export interface OnboardingWizardProps {
  initialFullName: string;
  schemes: AcademicListResult<Scheme>;
  branches: AcademicListResult<Branch>;
  /** Set when the profile row could not be loaded (migrations not applied?). */
  profileWarning?: string;
}

export function OnboardingWizard({
  initialFullName,
  schemes: initialSchemes,
  branches: initialBranches,
  profileWarning,
}: OnboardingWizardProps) {
  const router = useRouter();

  const [stepIndex, setStepIndex] = useState(0);
  const step: StepKey = STEPS[stepIndex].key;

  // ---- form state (in memory for the whole flow) ---------------------------
  const [fullName, setFullName] = useState(initialFullName);
  const [schemeId, setSchemeId] = useState<string | null>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [semesterId, setSemesterId] = useState<string | null>(null);

  // ---- academic data -------------------------------------------------------
  const [schemes, setSchemes] = useState<Async<Scheme>>(fromResult(initialSchemes));
  const [branches, setBranches] = useState<Async<Branch>>(fromResult(initialBranches));

  // ---- feedback ------------------------------------------------------------
  const [fieldErrors, setFieldErrors] = useState<OnboardingFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, startSubmit] = useTransition();
  const [refetching, startRefetch] = useTransition();
  const submittedRef = useRef(false);

  // Selecting a scheme/branch invalidates any previously chosen semester
  // and triggers a fresh load below (keyed on the pair).
  function chooseScheme(id: string) {
    if (id === schemeId) return;
    setSchemeId(id);
    setSemesterId(null);
  }
  function chooseBranch(id: string) {
    if (id === branchId) return;
    setBranchId(id);
    setSemesterId(null);
  }

  // Load semesters for the current (scheme, branch) pair. `reloadKey` lets
  // the user retry after a failure. Stale responses are ignored.
  const [reloadKey, setReloadKey] = useState(0);
  const pairKey = schemeId && branchId ? `${schemeId}:${branchId}:${reloadKey}` : null;
  const [semesterResult, setSemesterResult] = useState<{
    key: string;
    result: AcademicListResult<Semester>;
  } | null>(null);

  useEffect(() => {
    if (!pairKey) return;
    let cancelled = false;
    const [sId, bId] = pairKey.split(":");
    fetchSemesters({ schemeId: sId, branchId: bId })
      .then((result) => {
        if (!cancelled) setSemesterResult({ key: pairKey, result });
      })
      .catch(() => {
        if (!cancelled) setSemesterResult({ key: pairKey, result: fail() });
      });
    return () => {
      cancelled = true;
    };
  }, [pairKey]);

  const semesters = useMemo<Async<Semester>>(() => {
    if (!pairKey) return { status: "idle" };
    if (semesterResult?.key === pairKey) return fromResult(semesterResult.result);
    return { status: "loading" };
  }, [pairKey, semesterResult]);

  const reloadSchemes = () =>
    startRefetch(async () => {
      setSchemes({ status: "loading" });
      setSchemes(fromResult(await fetchSchemes().catch(() => fail())));
    });
  const reloadBranches = () =>
    startRefetch(async () => {
      setBranches({ status: "loading" });
      setBranches(fromResult(await fetchBranches().catch(() => fail())));
    });
  const reloadSemesters = () => setReloadKey((k) => k + 1);

  // ---- derived -------------------------------------------------------------
  const selectedScheme = useMemo(
    () => (schemes.status === "ready" ? schemes.items.find((s) => s.id === schemeId) : undefined),
    [schemes, schemeId]
  );
  const selectedBranch = useMemo(
    () => (branches.status === "ready" ? branches.items.find((b) => b.id === branchId) : undefined),
    [branches, branchId]
  );
  const selectedSemester = useMemo(
    () =>
      semesters.status === "ready" ? semesters.items.find((s) => s.id === semesterId) : undefined,
    [semesters, semesterId]
  );

  const nameValid = fullNameSchema.safeParse(fullName).success;
  const canContinue: Record<StepKey, boolean> = {
    name: nameValid,
    scheme: Boolean(selectedScheme),
    branch: Boolean(selectedBranch),
    semester: Boolean(selectedSemester),
    review: Boolean(nameValid && selectedScheme && selectedBranch && selectedSemester),
  };

  // ---- navigation ----------------------------------------------------------
  function next() {
    if (step === "name") {
      const parsed = fullNameSchema.safeParse(fullName);
      if (!parsed.success) {
        setFieldErrors({ fullName: parsed.error.issues[0]?.message });
        return;
      }
      setFullName(parsed.data);
    }
    setFieldErrors({});
    setStepIndex((i) => Math.min(i + 1, STEPS.length - 1));
  }
  function back() {
    setFieldErrors({});
    setSubmitError(null);
    setStepIndex((i) => Math.max(i - 1, 0));
  }
  function goTo(key: StepKey) {
    setStepIndex(STEPS.findIndex((s) => s.key === key));
  }

  function submit() {
    if (submittedRef.current || submitting || !canContinue.review) return;
    submittedRef.current = true;
    setSubmitError(null);
    setFieldErrors({});
    startSubmit(async () => {
      try {
        const result = await completeOnboarding({ fullName, schemeId, branchId, semesterId });
        if (result.ok) {
          router.replace("/dashboard");
          router.refresh();
          return; // keep submittedRef locked while navigating
        }
        setSubmitError(result.message ?? null);
        setFieldErrors(result.fieldErrors ?? {});
        if (result.fieldErrors?.semesterId) goTo("semester");
        else if (result.fieldErrors?.fullName) goTo("name");
      } catch {
        setSubmitError("Something went wrong while saving. Check your connection and try again.");
      } finally {
        // Unlock only on failure paths; success navigates away.
        submittedRef.current = false;
      }
    });
  }

  const busy = submitting || refetching;
  const progress = ((stepIndex + 1) / STEPS.length) * 100;

  return (
    <Card className="w-full">
      <CardHeader className="space-y-4">
        {/* Progress indicator */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Step {stepIndex + 1} of {STEPS.length}
            </span>
            <span className="font-medium text-foreground">{STEPS[stepIndex].short}</span>
          </div>
          <Progress value={progress} aria-label={`Onboarding progress: step ${stepIndex + 1} of ${STEPS.length}`} />
          <ol className="hidden grid-cols-5 gap-1 text-[11px] text-muted-foreground sm:grid" aria-hidden="true">
            {STEPS.map((s, i) => (
              <li
                key={s.key}
                className={
                  i === stepIndex
                    ? "font-medium text-foreground"
                    : i < stepIndex
                      ? "text-primary"
                      : undefined
                }
              >
                {s.short}
              </li>
            ))}
          </ol>
        </div>

        <div>
          <CardTitle className="text-xl">{STEPS[stepIndex].title}</CardTitle>
          <CardDescription className="mt-1">
            {step === "name" && "Tell us your name so we can personalise your study space."}
            {step === "scheme" && "Select the VTU scheme your syllabus follows."}
            {step === "branch" && "Select your engineering branch."}
            {step === "semester" && "Select the semester you are currently in."}
            {step === "review" && "Check your details. You can change them later from your profile."}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {profileWarning ? (
          <Alert variant="destructive">
            <AlertCircle aria-hidden="true" />
            <AlertTitle>Profile unavailable</AlertTitle>
            <AlertDescription>{profileWarning}</AlertDescription>
          </Alert>
        ) : null}

        {submitError ? (
          <Alert variant="destructive" role="alert">
            <AlertCircle aria-hidden="true" />
            <AlertTitle>Couldn&apos;t finish onboarding</AlertTitle>
            <AlertDescription>{submitError}</AlertDescription>
          </Alert>
        ) : null}

        {step === "name" && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <Label htmlFor="fullName">Full name</Label>
            <Input
              id="fullName"
              name="fullName"
              autoComplete="name"
              autoFocus
              placeholder="e.g. Ananya Rao"
              value={fullName}
              maxLength={100}
              disabled={busy}
              onChange={(e) => {
                setFullName(e.target.value);
                if (fieldErrors.fullName) setFieldErrors({});
              }}
              aria-invalid={fieldErrors.fullName ? true : undefined}
              aria-describedby={fieldErrors.fullName ? "fullName-error" : "fullName-hint"}
            />
            {fieldErrors.fullName ? (
              <p id="fullName-error" role="alert" className="text-sm text-destructive">
                {fieldErrors.fullName}
              </p>
            ) : (
              <p id="fullName-hint" className="text-xs text-muted-foreground">
                This is how you&apos;ll be greeted on your dashboard.
              </p>
            )}
          </form>
        )}

        {step === "scheme" && (
          <AsyncList
            state={schemes}
            label="Scheme"
            emptyMessage="No schemes are available yet."
            onRetry={reloadSchemes}
            render={(items) => (
              <ChoiceList
                name="scheme"
                ariaLabel="VTU scheme"
                value={schemeId}
                onChange={chooseScheme}
                disabled={busy}
                options={items.map((s) => ({
                  value: s.id,
                  label: s.name,
                  description: s.year ? `Effective from ${s.year}` : undefined,
                }))}
              />
            )}
          />
        )}

        {step === "branch" && (
          <AsyncList
            state={branches}
            label="Branch"
            emptyMessage="No branches are available yet."
            onRetry={reloadBranches}
            render={(items) => (
              <ChoiceList
                name="branch"
                ariaLabel="Engineering branch"
                value={branchId}
                onChange={chooseBranch}
                disabled={busy}
                options={items.map((b) => ({
                  value: b.id,
                  label: b.name,
                  badge: b.code,
                }))}
              />
            )}
          />
        )}

        {step === "semester" && (
          <AsyncList
            state={semesters}
            label="Semester"
            emptyMessage={`No semesters are set up yet for ${selectedScheme?.name ?? "this scheme"} · ${selectedBranch?.code ?? "this branch"}.`}
            onRetry={reloadSemesters}
            render={(items) => (
              <ChoiceList
                name="semester"
                ariaLabel="Semester"
                value={semesterId}
                onChange={setSemesterId}
                disabled={busy}
                columns={2}
                options={items.map((s) => ({
                  value: s.id,
                  label: `Semester ${s.number}`,
                }))}
              />
            )}
          />
        )}
        {step === "semester" && fieldErrors.semesterId ? (
          <p role="alert" className="text-sm text-destructive">
            {fieldErrors.semesterId}
          </p>
        ) : null}

        {step === "review" && (
          <dl className="divide-y rounded-lg border">
            <ReviewRow label="Full name" value={fullName} onEdit={() => goTo("name")} disabled={busy} />
            <ReviewRow
              label="Scheme"
              value={selectedScheme?.name ?? "—"}
              onEdit={() => goTo("scheme")}
              disabled={busy}
            />
            <ReviewRow
              label="Branch"
              value={selectedBranch ? `${selectedBranch.name} (${selectedBranch.code})` : "—"}
              onEdit={() => goTo("branch")}
              disabled={busy}
            />
            <ReviewRow
              label="Semester"
              value={selectedSemester ? `Semester ${selectedSemester.number}` : "—"}
              onEdit={() => goTo("semester")}
              disabled={busy}
            />
          </dl>
        )}
      </CardContent>

      <CardFooter className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
        <Button
          type="button"
          variant="ghost"
          onClick={back}
          disabled={stepIndex === 0 || busy}
          className="w-full sm:w-auto"
        >
          <ArrowLeft aria-hidden="true" />
          Back
        </Button>

        {step === "review" ? (
          <Button
            type="button"
            onClick={submit}
            disabled={!canContinue.review || busy}
            className="w-full sm:w-auto"
          >
            {submitting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Check aria-hidden="true" />}
            {submitting ? "Saving…" : "Finish setup"}
          </Button>
        ) : (
          <Button
            type="button"
            onClick={next}
            disabled={!canContinue[step] || busy}
            className="w-full sm:w-auto"
          >
            Next
            <ArrowRight aria-hidden="true" />
          </Button>
        )}
      </CardFooter>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// helpers
// ---------------------------------------------------------------------------

function fail<T>(): AcademicListResult<T> {
  return {
    ok: false,
    message: "Academic data is currently unavailable. Please try again later.",
  };
}

function AsyncList<T>({
  state,
  label,
  emptyMessage,
  onRetry,
  render,
}: {
  state: Async<T>;
  label: string;
  emptyMessage: string;
  onRetry: () => void;
  render: (items: T[]) => React.ReactNode;
}) {
  if (state.status === "loading" || state.status === "idle") {
    return (
      <div className="grid gap-3" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading {label.toLowerCase()} options…</span>
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded-lg" />
        ))}
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <Alert variant="destructive" role="alert">
        <AlertCircle aria-hidden="true" />
        <AlertTitle>{label} options unavailable</AlertTitle>
        <AlertDescription className="gap-3">
          <p>{state.message}</p>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw aria-hidden="true" />
            Retry
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  if (state.items.length === 0) {
    return (
      <Alert>
        <AlertCircle aria-hidden="true" />
        <AlertTitle>Nothing to choose yet</AlertTitle>
        <AlertDescription className="gap-3">
          <p>{emptyMessage}</p>
          <Button type="button" size="sm" variant="outline" onClick={onRetry}>
            <RefreshCw aria-hidden="true" />
            Refresh
          </Button>
        </AlertDescription>
      </Alert>
    );
  }
  return <>{render(state.items)}</>;
}

function ReviewRow({
  label,
  value,
  onEdit,
  disabled,
}: {
  label: string;
  value: string;
  onEdit: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="truncate text-sm font-medium">{value}</dd>
      </div>
      <Button type="button" variant="link" size="sm" onClick={onEdit} disabled={disabled} className="shrink-0 px-0">
        Change
      </Button>
    </div>
  );
}
