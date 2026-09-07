import type { Metadata } from "next";

import { ComingSoonCard } from "@/components/layout/coming-soon-card";

export const metadata: Metadata = {
  title: "Ask AI",
};

export default function AskPage() {
  return (
    <ComingSoonCard
      title="Ask AI"
      description="AI-powered exam answers are coming next. You'll pick a subject, module, and marks, then choose Exam or Learn mode."
      phase="Coming next — Phase 7"
    />
  );
}
