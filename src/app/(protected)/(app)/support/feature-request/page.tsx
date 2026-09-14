import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { SupportRequestForm } from "@/components/support/support-request-form";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireOnboardedUser } from "@/features/profile/guards";

export const metadata: Metadata = { title: "Request a feature" };

export default async function FeatureRequestPage() {
  await requireOnboardedUser();
  return <div className="page-container max-w-3xl space-y-6"><PageHeader eyebrow="Help & Support" title="Request a feature" description="Feature requests are reviewed as product feedback. They do not promise a delivery date or an entitlement." actions={<Button asChild variant="ghost" size="sm"><Link href="/support"><ArrowLeft aria-hidden /> Help &amp; Support</Link></Button>} /><SupportRequestForm kind="feature" /></div>;
}
