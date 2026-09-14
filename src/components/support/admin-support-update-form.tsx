"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save } from "lucide-react";

import { NativeSelect } from "@/components/ask/native-select";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldHint } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { updateSupportRequestAction } from "@/features/support/actions";
import { SUPPORT_REQUEST_PRIORITIES, SUPPORT_REQUEST_PRIORITY_LABELS, SUPPORT_REQUEST_STATUS_LABELS, SUPPORT_STATUS_TRANSITIONS, type AdminSupportRequest, type SupportRequestStatus } from "@/types";

/** Admin-only client editor; role and lifecycle are independently rechecked by action + DB. */
export function AdminSupportUpdateForm({ request }: { request: AdminSupportRequest }) {
  const id = useId();
  const router = useRouter();
  const [status, setStatus] = useState<SupportRequestStatus>(request.status);
  const [priority, setPriority] = useState(request.priority);
  const [studentVisibleResponse, setStudentVisibleResponse] = useState(request.student_visible_response ?? "");
  const [internalNote, setInternalNote] = useState(request.internal_note ?? "");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const statuses = useMemo(
    () => [request.status, ...SUPPORT_STATUS_TRANSITIONS[request.status]].map((value) => ({ value, label: SUPPORT_REQUEST_STATUS_LABELS[value] })),
    [request.status]
  );
  const error = (field: string) => fieldErrors[field] ? <FieldHint id={`${id}-${field}-error`} error role="alert">{fieldErrors[field]}</FieldHint> : null;
  const clear = (field: string) => setFieldErrors((current) => ({ ...current, [field]: "" }));

  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFieldErrors({});
    setMessage(null);
    startTransition(async () => {
      let response: Awaited<ReturnType<typeof updateSupportRequestAction>>;
      try {
        response = await updateSupportRequestAction({ requestId: request.id, expectedStatus: request.status, status, priority, studentVisibleResponse, internalNote });
      } catch {
        response = { ok: false, message: "We couldn't update this request. Please try again." };
      }
      if (response.ok) {
        router.refresh();
        return;
      }
      setFieldErrors(response.fieldErrors ?? {});
      setMessage(response.message ?? "Please review the highlighted fields and try again.");
    });
  };

  return (
    <form noValidate onSubmit={submit} className="space-y-5">
      {message ? <Alert variant="destructive"><AlertTitle>Update not saved</AlertTitle><AlertDescription>{message}</AlertDescription></Alert> : null}
      <Card>
        <CardHeader><CardTitle>Admin response and workflow</CardTitle><CardDescription>Only this response is visible to the student. Internal notes remain hidden from the student-safe request projection.</CardDescription></CardHeader>
        <CardContent className="grid gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor={`${id}-status`}>Status</Label><NativeSelect id={`${id}-status`} value={status} onChange={(value) => { setStatus(value as SupportRequestStatus); clear("status"); }} options={statuses} placeholder="Choose status" disabled={pending} aria-invalid={!!fieldErrors.status} aria-describedby={fieldErrors.status ? `${id}-status-error` : undefined} />{error("status")}</div>
            <div className="space-y-1.5"><Label htmlFor={`${id}-priority`}>Priority</Label><NativeSelect id={`${id}-priority`} value={priority} onChange={(value) => { setPriority(value as typeof priority); clear("priority"); }} options={SUPPORT_REQUEST_PRIORITIES.map((value) => ({ value, label: SUPPORT_REQUEST_PRIORITY_LABELS[value] }))} placeholder="Choose priority" disabled={pending} aria-invalid={!!fieldErrors.priority} aria-describedby={fieldErrors.priority ? `${id}-priority-error` : undefined} />{error("priority")}</div>
          </div>
          <div className="space-y-1.5"><Label htmlFor={`${id}-student-response`}>Student-visible response</Label><Textarea id={`${id}-student-response`} value={studentVisibleResponse} onChange={(event) => { setStudentVisibleResponse(event.target.value); clear("studentVisibleResponse"); }} maxLength={4000} disabled={pending} aria-invalid={!!fieldErrors.studentVisibleResponse} aria-describedby={fieldErrors.studentVisibleResponse ? `${id}-studentVisibleResponse-error` : undefined} placeholder="Explain the next step or resolution for the student." />{error("studentVisibleResponse")}</div>
          <div className="space-y-1.5"><Label htmlFor={`${id}-internal-note`}>Internal note</Label><Textarea id={`${id}-internal-note`} value={internalNote} onChange={(event) => { setInternalNote(event.target.value); clear("internalNote"); }} maxLength={4000} disabled={pending} aria-invalid={!!fieldErrors.internalNote} aria-describedby={fieldErrors.internalNote ? `${id}-internalNote-error` : undefined} placeholder="Private staff context. This is never shown to the student." />{error("internalNote")}</div>
        </CardContent>
      </Card>
      <Button type="submit" loading={pending}><Save aria-hidden /> Save support update</Button>
    </form>
  );
}
