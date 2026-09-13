import type { Metadata } from "next";
import Link from "next/link";
import { FileQuestion } from "lucide-react";

import { ResultDetail } from "@/components/results/result-summary";
import { Button } from "@/components/ui/button";
import { requireOnboardedUser } from "@/features/profile/guards";
import { resultIdSchema } from "@/features/results/schemas";
import { getAcademicResult, listAcademicResults } from "@/lib/data/academic-results";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Semester result" };

/** RLS deliberately makes an unknown/cross-user result indistinguishable. */
export default async function ResultDetailPage({ params }: PageProps<"/results/[id]">) {
  const { user } = await requireOnboardedUser();
  const { id } = await params;
  const parsed = resultIdSchema.safeParse(id);
  const db = await createClient();
  const result = parsed.success ? await getAcademicResult(db, parsed.data).catch(() => null) : null;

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

  const allResults = await listAcademicResults(db, user.id).catch(() => [result]);
  return <div className="page-container max-w-5xl"><ResultDetail result={result} allResults={allResults} /></div>;
}
