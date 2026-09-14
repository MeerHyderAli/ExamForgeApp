import type { Metadata } from "next";
import Link from "next/link";
import { FileQuestion } from "lucide-react";

import { ResultForm } from "@/components/results/result-form";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireOnboardedUser } from "@/features/profile/guards";
import { resultIdSchema } from "@/features/results/schemas";
import { getAcademicResult } from "@/lib/data/academic-results";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Edit semester result" };

export default async function EditResultPage({ params }: PageProps<"/results/[id]/edit">) {
  await requireOnboardedUser();
  const { id } = await params;
  const parsed = resultIdSchema.safeParse(id);
  const result = parsed.success ? await createClient().then((db) => getAcademicResult(db, parsed.data)).catch(() => null) : null;

  if (!result) {
    return (
      <div className="page-container max-w-4xl">
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed px-4 py-16 text-center">
          <span className="bg-muted flex size-11 items-center justify-center rounded-full"><FileQuestion className="text-muted-foreground size-5" aria-hidden /></span>
          <h1 className="text-lg font-semibold">Result not found</h1>
          <p className="text-muted-foreground max-w-sm text-sm">This result doesn&apos;t exist or you don&apos;t have access to it.</p>
          <Button asChild variant="outline" size="sm"><Link href="/results">Back to results</Link></Button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container max-w-4xl space-y-6">
      <PageHeader eyebrow="Academic utilities" title={`Edit semester ${result.semester_number}`} description="Saving replaces the current course facts and increments this record’s version. No derived GPA from the browser is saved." />
      <ResultForm schemes={[result.scheme]} result={result} />
    </div>
  );
}
