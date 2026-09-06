import type { Metadata } from "next";

import { ComingSoonCard } from "@/components/layout/coming-soon-card";

export const metadata: Metadata = {
  title: "Ask AI",
};

export default function AskPage() {
  return (
    <ComingSoonCard
      title="Ask AI"
      description="Ask any question, pick your subject and module, choose 2 / 5 / 10 marks and Exam or Learn mode — and get a structured, exam-ready answer."
      phase="Arrives in Phase 7 — AI Answer Generator"
    />
  );
}
