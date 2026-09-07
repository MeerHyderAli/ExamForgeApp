import type { Metadata } from "next";

import { ComingSoonCard } from "@/components/layout/coming-soon-card";

export const metadata: Metadata = {
  title: "Profile",
};

export default function ProfilePage() {
  return (
    <ComingSoonCard
      title="Profile"
      description="Profile management will be expanded in a future phase. Your academic details from onboarding are already in use across the app."
      phase="Coming soon — Phase 9"
    />
  );
}
