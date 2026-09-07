import type { Metadata } from "next";

import { ComingSoonCard } from "@/components/layout/coming-soon-card";

export const metadata: Metadata = {
  title: "Quiz",
};

export default function QuizPage() {
  return (
    <ComingSoonCard
      title="Quiz"
      description="Personalized quizzes are coming soon. Choose a subject, module, and difficulty to practise with instant feedback."
      phase="Coming soon — Phase 8"
    />
  );
}
