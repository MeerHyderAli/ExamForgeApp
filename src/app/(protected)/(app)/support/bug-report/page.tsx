import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { SupportRequestForm } from "@/components/support/support-request-form";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireOnboardedUser } from "@/features/profile/guards";

export const metadata: Metadata = { title: "Report a bug" };

export default async function BugReportPage() {
  await requireOnboardedUser();
  return <div className="page-container max-w-3xl space-y-6"><PageHeader eyebrow="Help & Support" title="Report a bug" description="A clear report helps us reproduce a problem. Do not include passwords, one-time codes, USNs, marks, or grade cards." actions={<Button asChild variant="ghost" size="sm"><Link href="/support"><ArrowLeft aria-hidden /> Help &amp; Support</Link></Button>} /><SupportRequestForm kind="bug" /></div>;
}
