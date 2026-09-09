import type { Metadata } from "next";

import { ImportantQuestionForm } from "@/components/admin/important-question-form";
import { requireAdmin } from "@/features/admin/guards";

export const metadata: Metadata = { title: "New important question · Admin" };

export default async function NewImportantQuestionPage() {
  await requireAdmin();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Add important question</h1>
        <p className="text-muted-foreground">Manually curated questions are saved as drafts unless you choose to publish immediately.</p>
      </header>
      <ImportantQuestionForm />
    </div>
  );
}
