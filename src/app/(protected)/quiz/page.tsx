import type { Metadata } from "next";

import { ComingSoonCard } from "@/components/layout/coming-soon-card";

export const metadata: Metadata = {
  title: "Quiz",
};

export default function QuizPage() {
  return (
    <ComingSoonCard
      title="AI Quizzes"
      description="Generate personalized multiple-choice quizzes for any subject and module, take them interactively, and see your weak topics."
      phase="Arrives in Phase 8 — Quiz Generator"
    />
  );
}
