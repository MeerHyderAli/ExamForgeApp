import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { notFound } from "next/navigation";

import { StudentSupportRequestDetail } from "@/components/support/support-request-view";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireOnboardedUser } from "@/features/profile/guards";
import { supportRequestIdSchema } from "@/features/support/schemas";
import { getStudentSupportRequest } from "@/lib/data/support-requests";
import { createClient } from "@/lib/supabase/server";
import { SUPPORT_REQUEST_TYPE_LABELS } from "@/types";

export const metadata: Metadata = { title: "Support request" };

/** The student-safe view makes unknown and another student's UUID indistinguishable. */
export default async function SupportRequestDetailPage({ params }: PageProps<"/support/requests/[requestId]">) {
  await requireOnboardedUser();
  const { requestId } = await params;
  if (!supportRequestIdSchema.safeParse(requestId).success) notFound();
  const db = await createClient();
  const request = await getStudentSupportRequest(db, requestId).catch(() => null);
  if (!request) notFound();

  return (
    <div className="page-container max-w-4xl space-y-6">
      <PageHeader eyebrow={`Help & Support · ${SUPPORT_REQUEST_TYPE_LABELS[request.request_type]}`} title={request.title} description="Private request detail. Staff-only internal notes are not part of this view." actions={<Button asChild variant="ghost" size="sm"><Link href="/support/requests"><ArrowLeft aria-hidden /> My requests</Link></Button>} />
      <StudentSupportRequestDetail request={request} />
    </div>
  );
}
