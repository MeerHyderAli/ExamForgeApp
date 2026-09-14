import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Plus } from "lucide-react";

import { SupportRequestFilters } from "@/components/support/support-request-filters";
import { StudentRequestList } from "@/components/support/support-request-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireOnboardedUser } from "@/features/profile/guards";
import { studentRequestFiltersSchema } from "@/features/support/schemas";
import { listStudentSupportRequests } from "@/lib/data/support-requests";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My support requests" };

function first(value: string | string[] | undefined): string | undefined {
  return (Array.isArray(value) ? value[0] : value) || undefined;
}

export default async function MySupportRequestsPage({ searchParams }: PageProps<"/support/requests">) {
  await requireOnboardedUser();
  const raw = await searchParams;
  const parsed = studentRequestFiltersSchema.safeParse({ type: first(raw.type), status: first(raw.status) });
  const filters = parsed.success ? parsed.data : {};
  const db = await createClient();
  const requests = await listStudentSupportRequests(db, { requestType: filters.type, status: filters.status }).catch(() => null);
  const filtered = Boolean(filters.type || filters.status);

  return (
    <div className="page-container max-w-5xl space-y-6">
      <PageHeader eyebrow="Help & Support" title="My requests" description="Private in-app support requests and any student-visible response from the ExamForge team." actions={<div className="flex gap-2"><Button asChild variant="ghost" size="sm"><Link href="/support"><ArrowLeft aria-hidden /> Help &amp; Support</Link></Button><Button asChild size="sm"><Link href="/support/contact"><Plus aria-hidden /> New request</Link></Button></div>} />
      <SupportRequestFilters initial={filters} />
      {requests === null ? <Alert variant="destructive"><AlertTitle>Requests unavailable</AlertTitle><AlertDescription>We couldn&apos;t load your private support requests. Please refresh and try again.</AlertDescription></Alert> : <StudentRequestList requests={requests} filtered={filtered} />}
    </div>
  );
}
