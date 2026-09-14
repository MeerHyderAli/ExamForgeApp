import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { SupportRequestForm } from "@/components/support/support-request-form";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireOnboardedUser } from "@/features/profile/guards";

export const metadata: Metadata = { title: "Contact support" };

export default async function ContactSupportPage() {
  await requireOnboardedUser();
  return <div className="page-container max-w-3xl space-y-6"><PageHeader eyebrow="Help & Support" title="Contact support" description="This request stays in ExamForge. There is no support email delivery or chat in this workflow." actions={<Button asChild variant="ghost" size="sm"><Link href="/support"><ArrowLeft aria-hidden /> Help &amp; Support</Link></Button>} /><SupportRequestForm kind="contact" /></div>;
}
