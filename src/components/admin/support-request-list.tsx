import Link from "next/link";
import { ArrowRight, Inbox } from "lucide-react";

import { SupportPriorityBadge, SupportStatusBadge, supportDate } from "@/components/support/support-request-view";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { SUPPORT_REQUEST_TYPE_LABELS, type AdminSupportRequest } from "@/types";

/** Bounded, server-rendered admin list; no per-row data queries. */
export function AdminSupportRequestList({ requests, filtered }: { requests: readonly AdminSupportRequest[]; filtered: boolean }) {
  if (!requests.length) return <EmptyState icon={Inbox} title={filtered ? "No matching requests" : "No support requests"} description={filtered ? "Try clearing a filter." : "New student support requests will appear here."} />;
  return (
    <ul className="grid gap-3" aria-label="Support requests">
      {requests.map((request) => (
        <li key={request.id}>
          <Card className="p-0"><CardContent className="p-5"><div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div className="min-w-0"><div className="mb-2 flex flex-wrap gap-2"><SupportStatusBadge status={request.status} /><SupportPriorityBadge priority={request.priority} /><Badge variant="outline">{SUPPORT_REQUEST_TYPE_LABELS[request.request_type]}</Badge></div><h2 className="truncate font-semibold">{request.title}</h2><p className="text-muted-foreground mt-1 line-clamp-2 text-sm">{request.description}</p><p className="text-muted-foreground mt-2 text-xs">{request.requester_name ?? "Student"}{request.requester_email ? ` · ${request.requester_email}` : ""} · Updated {supportDate(request.updated_at)}</p></div><Button asChild variant="outline" size="sm"><Link href={`/admin/support/${request.id}`}>Open <ArrowRight aria-hidden /></Link></Button></div></CardContent></Card>
        </li>
      ))}
    </ul>
  );
}
