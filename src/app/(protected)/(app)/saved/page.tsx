import type { Metadata } from "next";

import { ComingSoonCard } from "@/components/layout/coming-soon-card";

export const metadata: Metadata = {
  title: "Saved Answers",
};

export default function SavedPage() {
  return (
    <ComingSoonCard
      title="Saved Answers"
      description="Your saved study materials will appear here. Save important answers to access them later."
      phase="Coming soon — Phase 9"
    />
  );
}
