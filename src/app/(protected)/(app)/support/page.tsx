import type { Metadata } from "next";
import Link from "next/link";
import { LifeBuoy } from "lucide-react";

import { SupportHub } from "@/components/support/support-hub";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireOnboardedUser } from "@/features/profile/guards";

export const metadata: Metadata = { title: "Help & Support" };

export default async function SupportPage() {
  await requireOnboardedUser();
  return (
    <div className="page-container max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Help & Support"
        title="How can we help?"
        description="Find answers about real ExamForge features or send a private in-app request to the support team."
        actions={<Button asChild variant="outline"><Link href="/support/requests"><LifeBuoy aria-hidden /> My requests</Link></Button>}
      />
      <SupportHub />
    </div>
  );
}
