import type { Metadata } from "next";

import { ImportantQuestionGenerator } from "@/components/admin/important-question-generator";
import { requireAdmin } from "@/features/admin/guards";
import { getAiConfig } from "@/lib/ai";

export const metadata: Metadata = { title: "Generate important questions · Admin" };

export default async function GenerateImportantQuestionsPage() {
  await requireAdmin();
  let aiConfigured = true;
  try {
    getAiConfig();
  } catch {
    aiConfigured = false;
  }
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Generate important questions</h1>
        <p className="text-muted-foreground">AI analyses the semester syllabus and previous-year question papers you select, then proposes module-wise questions for your review. Nothing is published automatically.</p>
      </header>
      <ImportantQuestionGenerator aiConfigured={aiConfigured} />
    </div>
  );
}
