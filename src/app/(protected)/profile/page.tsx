import type { Metadata } from "next";

import { ComingSoonCard } from "@/components/layout/coming-soon-card";

export const metadata: Metadata = {
  title: "Profile",
};

export default function ProfilePage() {
  return (
    <ComingSoonCard
      title="Profile & academic settings"
      description="Update your full name, VTU scheme, branch, and semester. These details keep every AI answer aligned with your syllabus."
      phase="Arrives with Phase 4 & 9 — Profile"
    />
  );
}
