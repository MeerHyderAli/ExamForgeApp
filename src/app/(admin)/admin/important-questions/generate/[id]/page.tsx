import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { GenerationReview } from "@/components/admin/generation-review";
import { requireAdmin } from "@/features/admin/guards";
import { getGenerationForAdmin } from "@/features/important-questions/core";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Review generated questions · Admin" };

export default async function GenerationReviewPage({ params }: PageProps<"/admin/important-questions/generate/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const db = await createClient();
  const r = await getGenerationForAdmin({ db }, id);
  if (!r.ok) notFound();
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-muted-foreground text-sm">
          <Link href="/admin/important-questions" className="underline underline-offset-4">
            Important Questions
          </Link>{" "}
          / Generation review
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">
          {r.subject ? `${r.subject.code ? `${r.subject.code} · ` : ""}${r.subject.name}` : "Generated questions"}
        </h1>
      </header>
      <GenerationReview generation={r.generation} questions={r.questions} modules={r.modules} />
    </div>
  );
}
