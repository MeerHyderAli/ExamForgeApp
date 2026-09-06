import type { Metadata } from "next";

import { ComingSoonCard } from "@/components/layout/coming-soon-card";

export const metadata: Metadata = {
  title: "Saved Answers",
};

export default function SavedPage() {
  return (
    <ComingSoonCard
      title="Saved Answers"
      description="All the AI answers you save will live here — searchable, organized by subject and module, ready for revision."
      phase="Arrives in Phase 9 — Saved Answers"
    />
  );
}
