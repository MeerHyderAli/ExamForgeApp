"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bug, Lightbulb, LifeBuoy, Send, FolderPlus } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldHint, Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createSupportRequestAction } from "@/features/support/actions";
import { EXAM_SESSION_LABELS, EXAM_SESSIONS, RESOURCE_REQUEST_TYPES, RESOURCE_REQUEST_TYPE_LABELS, SUPPORT_REQUEST_TYPE_LABELS, type SubjectWithModules } from "@/types";

type FormKind = "contact" | "bug" | "feature" | "resource";

const formCopy: Record<FormKind, { title: string; description: string; icon: typeof LifeBuoy }> = {
  contact: {
    title: "Contact support",
    description: "Send an in-app request for account or general help. We do not send support email from ExamForge.",
    icon: LifeBuoy,
  },
  bug: {
    title: "Report a bug",
    description: "Tell us what went wrong and what you expected. Do not include passwords, one-time codes, or sensitive academic records.",
    icon: Bug,
  },
  feature: {
    title: "Request a feature",
    description: "Share an improvement that would make ExamForge more useful for your study workflow.",
    icon: Lightbulb,
  },
  resource: {
    title: "Request a resource",
    description: "Ask the admin team to review a resource need for your current academic context. This does not automatically add a document to Student Corner.",
    icon: FolderPlus,
  },
};

function ErrorHint({ id, message }: { id: string; message?: string }) {
  return message ? <FieldHint id={id} error role="alert">{message}</FieldHint> : null;
}

/** A typed, in-app-only submitter. Student identity/status/priority are absent from every payload. */
export function SupportRequestForm({
  kind,
  subjects = [],
  academicScope,
}: {
  kind: FormKind;
  subjects?: readonly SubjectWithModules[];
  academicScope?: string;
}) {
  const router = useRouter();
  const formId = useId();
  const copy = formCopy[kind];
  const Icon = copy.icon;
  const [requestType, setRequestType] = useState<"ACCOUNT_HELP" | "GENERAL_HELP">("GENERAL_HELP");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [expectedBehavior, setExpectedBehavior] = useState("");
  const [reproductionDetails, setReproductionDetails] = useState("");
  const [whyUseful, setWhyUseful] = useState("");
  const [resourceType, setResourceType] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [moduleId, setModuleId] = useState("");
  const [requestedSession, setRequestedSession] = useState("");
  const [requestedYear, setRequestedYear] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const selectedSubject = useMemo(() => subjects.find((subject) => subject.id === subjectId) ?? null, [subjectId, subjects]);
  const field = (name: string, label: string, control: React.ReactNode, hint?: string) => {
    const error = fieldErrors[name];
    const id = `${formId}-${name}`;
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        {control}
        {hint ? <FieldHint>{hint}</FieldHint> : null}
        <ErrorHint id={`${id}-error`} message={error} />
      </div>
    );
  };
  const inputProps = (name: string) => ({
    disabled: pending,
    "aria-invalid": !!fieldErrors[name],
    "aria-describedby": fieldErrors[name] ? `${formId}-${name}-error` : undefined,
    onFocus: () => setFieldErrors((current) => ({ ...current, [name]: "" })),
  });

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    setMessage(null);
    const raw =
      kind === "contact"
        ? { requestType, title, description }
        : kind === "bug"
          ? { requestType: "BUG_REPORT", title, whatHappened: description, bugExpectedBehavior: expectedBehavior, bugReproductionDetails: reproductionDetails }
          : kind === "feature"
            ? { requestType: "FEATURE_REQUEST", title, description, featureWhyUseful: whyUseful }
            : { requestType: "RESOURCE_REQUEST", title, description, resourceType, subjectId, moduleId, requestedSession, requestedYear };

    startTransition(async () => {
      let response: Awaited<ReturnType<typeof createSupportRequestAction>>;
      try {
        response = await createSupportRequestAction(raw);
      } catch {
        response = { ok: false, message: "We couldn't save your request. Please try again." };
      }
      if (response.ok) {
        router.push(`/support/requests/${response.requestId}`);
        router.refresh();
        return;
      }
      setFieldErrors(response.fieldErrors ?? {});
      setMessage(response.message ?? "Please review the highlighted fields and try again.");
    });
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-6">
      {message ? <Alert variant="destructive"><AlertTitle>Request not sent</AlertTitle><AlertDescription>{message}</AlertDescription></Alert> : null}
      <Card>
        <CardHeader>
          <div className="bg-primary-soft text-primary mb-1 flex size-10 items-center justify-center rounded-xl"><Icon className="size-5" aria-hidden /></div>
          <CardTitle>{copy.title}</CardTitle>
          <CardDescription>{copy.description}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5">
          {kind === "contact"
            ? field(
                "requestType",
                "What do you need help with?",
                <NativeSelect
                  id={`${formId}-requestType`}
                  value={requestType}
                  onChange={(value) => { setRequestType(value as "ACCOUNT_HELP" | "GENERAL_HELP"); setFieldErrors((current) => ({ ...current, requestType: "" })); }}
                  options={(["GENERAL_HELP", "ACCOUNT_HELP"] as const).map((value) => ({ value, label: SUPPORT_REQUEST_TYPE_LABELS[value] }))}
                  placeholder="Choose help type"
                  disabled={pending}
                  aria-invalid={!!fieldErrors.requestType}
                  aria-describedby={fieldErrors.requestType ? `${formId}-requestType-error` : undefined}
                />
              )
            : null}

          {field(
            "title",
            kind === "bug" ? "Short bug title" : kind === "feature" ? "Feature title" : kind === "resource" ? "What do you need?" : "Short title",
            <Input id={`${formId}-title`} value={title} onChange={(event) => setTitle(event.target.value)} maxLength={160} required placeholder={kind === "bug" ? "For example: Quiz submit button does not respond" : "Briefly describe your request"} {...inputProps("title")} />
          )}

          {kind === "resource" ? (
            <>
              <div className="rounded-lg border bg-muted/30 px-3.5 py-3 text-sm">
                <p className="font-medium">Academic context captured with this request</p>
                <p className="text-muted-foreground mt-1">{academicScope ?? "Your current scheme, branch, and semester will be saved."} It will stay attached to this request even if your profile changes later.</p>
              </div>
              {field(
                "resourceType",
                "Resource needed",
                <NativeSelect
                  id={`${formId}-resourceType`}
                  value={resourceType}
                  onChange={(value) => { setResourceType(value); setFieldErrors((current) => ({ ...current, resourceType: "" })); }}
                  options={RESOURCE_REQUEST_TYPES.map((value) => ({ value, label: RESOURCE_REQUEST_TYPE_LABELS[value] }))}
                  placeholder="Choose a resource type"
                  disabled={pending}
                  aria-invalid={!!fieldErrors.resourceType}
                  aria-describedby={fieldErrors.resourceType ? `${formId}-resourceType-error` : undefined}
                />
              )}
              <div className="grid gap-5 sm:grid-cols-2">
                {field(
                  "subjectId",
                  "Subject (optional)",
                  <NativeSelect
                    id={`${formId}-subjectId`}
                    value={subjectId}
                    onChange={(value) => { setSubjectId(value); setModuleId(""); setFieldErrors((current) => ({ ...current, subjectId: "", moduleId: "" })); }}
                    options={subjects.map((subject) => ({ value: subject.id, label: subject.code ? `${subject.code} · ${subject.name}` : subject.name }))}
                    placeholder="Any subject in this semester"
                    allowEmpty
                    disabled={pending}
                    aria-invalid={!!fieldErrors.subjectId}
                    aria-describedby={fieldErrors.subjectId ? `${formId}-subjectId-error` : undefined}
                  />
                )}
                {field(
                  "moduleId",
                  "Module (optional)",
                  <NativeSelect
                    id={`${formId}-moduleId`}
                    value={moduleId}
                    onChange={(value) => { setModuleId(value); setFieldErrors((current) => ({ ...current, moduleId: "" })); }}
                    options={(selectedSubject?.modules ?? []).map((module) => ({ value: module.id, label: `Module ${module.number} · ${module.name}` }))}
                    placeholder={selectedSubject ? "Any module" : "Choose a subject first"}
                    allowEmpty
                    disabled={pending || !selectedSubject}
                    aria-invalid={!!fieldErrors.moduleId}
                    aria-describedby={fieldErrors.moduleId ? `${formId}-moduleId-error` : undefined}
                  />
                )}
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                {field(
                  "requestedSession",
                  "Exam session (optional)",
                  <NativeSelect
                    id={`${formId}-requestedSession`}
                    value={requestedSession}
                    onChange={(value) => setRequestedSession(value)}
                    options={EXAM_SESSIONS.map((value) => ({ value, label: EXAM_SESSION_LABELS[value] }))}
                    placeholder="Not specific to a session"
                    allowEmpty
                    disabled={pending}
                    aria-invalid={!!fieldErrors.requestedSession}
                    aria-describedby={fieldErrors.requestedSession ? `${formId}-requestedSession-error` : undefined}
                  />
                )}
                {field(
                  "requestedYear",
                  "Year (optional)",
                  <Input id={`${formId}-requestedYear`} type="number" inputMode="numeric" min="2000" max="2100" value={requestedYear} onChange={(event) => setRequestedYear(event.target.value)} placeholder="For example: 2025" {...inputProps("requestedYear")} />
                )}
              </div>
            </>
          ) : null}

          {field(
            kind === "bug" ? "whatHappened" : "description",
            kind === "bug" ? "What happened?" : kind === "feature" ? "Describe the feature" : kind === "resource" ? "Details" : "How can we help?",
            <Textarea id={`${formId}-${kind === "bug" ? "whatHappened" : "description"}`} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={4000} required placeholder={kind === "resource" ? "Include the topic, format, and any details that would help the review." : "Share enough detail for the team to understand your request."} {...inputProps(kind === "bug" ? "whatHappened" : "description")} />
          )}

          {kind === "bug"
            ? field(
                "bugExpectedBehavior",
                "What did you expect to happen?",
                <Textarea id={`${formId}-bugExpectedBehavior`} value={expectedBehavior} onChange={(event) => setExpectedBehavior(event.target.value)} maxLength={2000} required placeholder="Describe the expected behaviour." {...inputProps("bugExpectedBehavior")} />
              )
            : null}
          {kind === "bug"
            ? field(
                "bugReproductionDetails",
                "Steps to reproduce (optional)",
                <Textarea id={`${formId}-bugReproductionDetails`} value={reproductionDetails} onChange={(event) => setReproductionDetails(event.target.value)} maxLength={4000} placeholder="For example: open Quiz, choose a subject, then tap Submit." {...inputProps("bugReproductionDetails")} />
              )
            : null}
          {kind === "feature"
            ? field(
                "featureWhyUseful",
                "Why would this help?",
                <Textarea id={`${formId}-featureWhyUseful`} value={whyUseful} onChange={(event) => setWhyUseful(event.target.value)} maxLength={2000} required placeholder="Explain the study problem this would solve." {...inputProps("featureWhyUseful")} />
              )
            : null}
        </CardContent>
      </Card>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" disabled={pending} onClick={() => router.back()}>Cancel</Button>
        <Button type="submit" loading={pending}><Send aria-hidden /> Send request</Button>
      </div>
    </form>
  );
}
