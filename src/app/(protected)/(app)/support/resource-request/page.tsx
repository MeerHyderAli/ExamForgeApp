import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, ArrowLeft } from "lucide-react";

import { SupportRequestForm } from "@/components/support/support-request-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireOnboardedUser } from "@/features/profile/guards";
import { listSubjectsWithModules } from "@/lib/data/academic";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Request a resource" };

export default async function ResourceRequestPage() {
  const { profile } = await requireOnboardedUser();
  const db = await createClient();
  const subjects = profile.semester_id ? await listSubjectsWithModules(db, { semesterId: profile.semester_id }).catch(() => null) : null;
  return (
    <div className="page-container max-w-3xl space-y-6">
      <PageHeader eyebrow="Help & Support" title="Request a resource" description="Request notes, important questions, previous-year papers, solutions, or study material for your current academic context." actions={<Button asChild variant="ghost" size="sm"><Link href="/support"><ArrowLeft aria-hidden /> Help &amp; Support</Link></Button>} />
      {subjects === null ? <Alert variant="destructive"><AlertCircle aria-hidden /><AlertTitle>Academic context unavailable</AlertTitle><AlertDescription>We couldn&apos;t load your current subject list, so a resource request cannot be scoped safely. Refresh and try again.</AlertDescription></Alert> : <SupportRequestForm kind="resource" subjects={subjects} />}
    </div>
  );
}
