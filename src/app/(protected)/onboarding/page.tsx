import type { Metadata } from "next";

import { ComingSoonCard } from "@/components/layout/coming-soon-card";

export const metadata: Metadata = {
  title: "Onboarding",
};

export default function OnboardingPage() {
  return (
    <ComingSoonCard
      title="Academic profile"
      description="You'll set your VTU scheme, branch, and semester here. This unlocks subject, module, and marks-aware AI answers."
      phase="Arrives in Phase 4 — Onboarding"
    />
  );
}
