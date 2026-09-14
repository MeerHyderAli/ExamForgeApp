import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";

import { AdminSupportUpdateForm } from "@/components/support/admin-support-update-form";
import { AdminSupportRequestFacts, AdminSupportRequestSummary } from "@/components/support/support-request-view";
import { Button } from "@/components/ui/button";
import { requireAdmin } from "@/features/admin/guards";
import { supportRequestIdSchema } from "@/features/support/schemas";
import { getAdminSupportRequest } from "@/lib/data/support-requests";
import { createClient } from "@/lib/supabase/server";
import { SUPPORT_REQUEST_TYPE_LABELS } from "@/types";

export const metadata: Metadata = { title: "Support request · Admin" };

/** Admin guard plus admin-only view means a guessed ID does not expose a student request. */
export default async function AdminSupportRequestPage({ params }: PageProps<"/admin/support/[requestId]">) {
  await requireAdmin();
  const { requestId } = await params;
  if (!supportRequestIdSchema.safeParse(requestId).success) notFound();
  const db = await createClient();
  const request = await getAdminSupportRequest(db, requestId).catch(() => null);
  if (!request) notFound();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-primary text-xs font-semibold tracking-wide uppercase">Support · {SUPPORT_REQUEST_TYPE_LABELS[request.request_type]}</p><h1 className="text-page-title mt-1">{request.title}</h1><p className="text-muted-foreground mt-1 text-sm">Use the response field for the student. Internal notes are restricted to authorized administrators.</p></div><Button asChild variant="ghost" size="sm"><Link href="/admin/support"><ArrowLeft aria-hidden /> Support queue</Link></Button></div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]"><div className="space-y-6"><AdminSupportRequestSummary request={request} /><AdminSupportRequestFacts request={request} /></div><AdminSupportUpdateForm request={request} /></div>
    </div>
  );
}
