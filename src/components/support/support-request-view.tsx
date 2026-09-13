import Link from "next/link";
import { ArrowRight, CheckCircle2, Clock3, LifeBuoy, MessageSquareText } from "lucide-react";

import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import type { AdminSupportRequest, StudentSupportRequest, SupportRequestPriority, SupportRequestStatus } from "@/types";
import { RESOURCE_REQUEST_TYPE_LABELS, SUPPORT_REQUEST_PRIORITY_LABELS, SUPPORT_REQUEST_STATUS_LABELS, SUPPORT_REQUEST_TYPE_LABELS } from "@/types";

export type SupportRequestView = StudentSupportRequest | AdminSupportRequest;

const statusVariant: Record<SupportRequestStatus, BadgeVariant> = {
  OPEN: "info",
  IN_PROGRESS: "warning",
  WAITING_FOR_STUDENT: "discovery",
  RESOLVED: "success",
  CLOSED: "muted",
};

const priorityVariant: Record<SupportRequestPriority, BadgeVariant> = {
  LOW: "muted",
  NORMAL: "outline",
  HIGH: "danger",
};

export function supportDate(value: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export function SupportStatusBadge({ status }: { status: SupportRequestStatus }) {
  return <Badge variant={statusVariant[status]}>{SUPPORT_REQUEST_STATUS_LABELS[status]}</Badge>;
}

export function SupportPriorityBadge({ priority }: { priority: SupportRequestPriority }) {
  return <Badge variant={priorityVariant[priority]}>Priority: {SUPPORT_REQUEST_PRIORITY_LABELS[priority]}</Badge>;
}

export function requestScopeText(request: SupportRequestView): string | null {
  if (!request.resource_type) return null;
  const parts = [request.scheme_name, request.branch_name, request.semester_number ? `Semester ${request.semester_number}` : null];
  const subject = request.subject_name ? `${request.subject_code ? `${request.subject_code} · ` : ""}${request.subject_name}` : null;
  const moduleLabel = request.module_name ? `Module ${request.module_number ?? ""} · ${request.module_name}` : null;
  if (subject) parts.push(subject);
  if (moduleLabel) parts.push(moduleLabel);
  return parts.filter(Boolean).join(" · ");
}

export function StudentRequestList({ requests, filtered }: { requests: readonly StudentSupportRequest[]; filtered: boolean }) {
  if (!requests.length) {
    return (
      <EmptyState
        icon={LifeBuoy}
        title={filtered ? "No matching requests" : "No support requests yet"}
        description={filtered ? "Try another status or request type." : "Ask for help, report a bug, request a feature, or request a study resource from the Help & Support hub."}
        action={<Button asChild><Link href="/support">Open Help &amp; Support</Link></Button>}
      />
    );
  }
  return (
    <ul className="grid gap-3" aria-label="Your support requests">
      {requests.map((request) => {
        const scope = requestScopeText(request);
        return (
          <li key={request.id}>
            <Card interactive className="gap-4 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="mb-2 flex flex-wrap items-center gap-2"><SupportStatusBadge status={request.status} /><Badge variant="outline">{SUPPORT_REQUEST_TYPE_LABELS[request.request_type]}</Badge></div>
                  <h2 className="truncate font-semibold">{request.title}</h2>
                  <p className="text-muted-foreground mt-1 line-clamp-2 text-sm">{request.description}</p>
                  {scope ? <p className="text-muted-foreground mt-2 text-xs">{RESOURCE_REQUEST_TYPE_LABELS[request.resource_type!]} · {scope}</p> : null}
                  <p className="text-muted-foreground mt-2 text-xs">Updated {supportDate(request.updated_at)}</p>
                </div>
                <Button asChild variant="outline" size="sm"><Link href={`/support/requests/${request.id}`}>View <ArrowRight aria-hidden /></Link></Button>
              </div>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

function RequestFacts({ request, admin }: { request: SupportRequestView; admin: boolean }) {
  const scope = requestScopeText(request);
  return (
    <Card variant="soft">
      <CardHeader><CardTitle>Request details</CardTitle><CardDescription>Submitted {supportDate(request.created_at)}. Last updated {supportDate(request.updated_at)}.</CardDescription></CardHeader>
      <CardContent className="grid gap-4 text-sm sm:grid-cols-2">
        <div><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Request type</p><p className="mt-1 font-medium">{SUPPORT_REQUEST_TYPE_LABELS[request.request_type]}</p></div>
        <div><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Current status</p><div className="mt-1"><SupportStatusBadge status={request.status} /></div></div>
        {admin ? <div><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Priority</p><div className="mt-1"><SupportPriorityBadge priority={request.priority} /></div></div> : null}
        {request.resolved_at ? <div><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Resolved</p><p className="mt-1 font-medium">{supportDate(request.resolved_at)}</p></div> : null}
        {request.closed_at ? <div><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Closed</p><p className="mt-1 font-medium">{supportDate(request.closed_at)}</p></div> : null}
        {request.resource_type ? <div className="sm:col-span-2"><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Requested resource</p><p className="mt-1 font-medium">{RESOURCE_REQUEST_TYPE_LABELS[request.resource_type]}</p>{scope ? <p className="text-muted-foreground mt-1">{scope}</p> : null}{request.requested_session || request.requested_year ? <p className="text-muted-foreground mt-1">{[request.requested_session ? request.requested_session[0].toUpperCase() + request.requested_session.slice(1) : null, request.requested_year].filter(Boolean).join(" ")}</p> : null}</div> : null}
      </CardContent>
    </Card>
  );
}

export function StudentSupportRequestDetail({ request }: { request: StudentSupportRequest }) {
  return (
    <div className="space-y-5">
      {request.student_visible_response ? (
        <Card variant="gradient">
          <CardHeader><div className="text-primary mb-1 flex items-center gap-2"><MessageSquareText className="size-4" aria-hidden /><span className="text-xs font-semibold tracking-wide uppercase">Support response</span></div><CardTitle>Update from ExamForge support</CardTitle></CardHeader>
          <CardContent><p className="whitespace-pre-wrap text-sm leading-6">{request.student_visible_response}</p></CardContent>
        </Card>
      ) : request.status === "WAITING_FOR_STUDENT" ? (
        <Card variant="soft"><CardContent className="flex gap-3 py-5"><Clock3 className="text-warning-text mt-0.5 size-5 shrink-0" aria-hidden /><div><p className="font-medium">The team needs more information</p><p className="text-muted-foreground mt-1 text-sm">There is no reply field in this phase. Create a new in-app contact request with the extra detail and reference this request title.</p></div></CardContent></Card>
      ) : null}
      <Card>
        <CardHeader><CardTitle>{request.title}</CardTitle><CardDescription>Your submitted description appears below. This request is visible only to you and authorized ExamForge administrators.</CardDescription></CardHeader>
        <CardContent><p className="whitespace-pre-wrap text-sm leading-6">{request.description}</p>
          {request.bug_expected_behavior ? <div className="mt-5 border-t pt-4"><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Expected behaviour</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{request.bug_expected_behavior}</p>{request.bug_reproduction_details ? <><p className="text-muted-foreground mt-4 text-xs font-medium tracking-wide uppercase">Reproduction details</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{request.bug_reproduction_details}</p></> : null}</div> : null}
          {request.feature_why_useful ? <div className="mt-5 border-t pt-4"><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Why this would help</p><p className="mt-1 whitespace-pre-wrap text-sm leading-6">{request.feature_why_useful}</p></div> : null}
        </CardContent>
      </Card>
      <RequestFacts request={request} admin={false} />
    </div>
  );
}

export function AdminSupportRequestFacts({ request }: { request: AdminSupportRequest }) {
  return <RequestFacts request={request} admin />;
}

export function AdminSupportRequestSummary({ request }: { request: AdminSupportRequest }) {
  return (
    <Card>
      <CardHeader><CardTitle>Student request</CardTitle><CardDescription>In-app support is the only contact channel in this phase.</CardDescription></CardHeader>
      <CardContent className="space-y-5 text-sm">
        <div><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Requester</p><p className="mt-1 font-medium">{request.requester_name ?? "Student"}</p>{request.requester_email ? <p className="text-muted-foreground mt-0.5">{request.requester_email}</p> : null}</div>
        <div><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Submitted request</p><p className="mt-1 whitespace-pre-wrap leading-6">{request.description}</p></div>
        {request.bug_expected_behavior ? <div><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Expected behaviour</p><p className="mt-1 whitespace-pre-wrap leading-6">{request.bug_expected_behavior}</p>{request.bug_reproduction_details ? <><p className="text-muted-foreground mt-3 text-xs font-medium tracking-wide uppercase">Reproduction details</p><p className="mt-1 whitespace-pre-wrap leading-6">{request.bug_reproduction_details}</p></> : null}</div> : null}
        {request.feature_why_useful ? <div><p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">Why useful</p><p className="mt-1 whitespace-pre-wrap leading-6">{request.feature_why_useful}</p></div> : null}
      </CardContent>
    </Card>
  );
}

export function ResolvedNotice({ status }: { status: SupportRequestStatus }) {
  return status === "RESOLVED" ? <p className="text-success-text flex items-center gap-2 text-sm"><CheckCircle2 className="size-4" aria-hidden /> This request is marked resolved.</p> : null;
}
