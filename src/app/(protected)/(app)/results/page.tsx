import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, Plus } from "lucide-react";

import { ResultsHistory } from "@/components/results/result-summary";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { requireOnboardedUser } from "@/features/profile/guards";
import { listAcademicResults } from "@/lib/data/academic-results";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Results" };

/** Private manual academic-result hub; it intentionally does not feed preparation analytics. */
export default async function ResultsPage() {
  const { user } = await requireOnboardedUser();
  const db = await createClient();
  const results = await listAcademicResults(db, user.id).catch(() => null);

  return (
    <div className="page-container max-w-5xl space-y-6">
      <PageHeader
        eyebrow="Academic utilities"
        title="Semester results"
        description="Private, student-entered academic records. These grades are separate from quizzes, study progress, Performance Analytics, and Readiness."
        actions={<Button asChild><Link href="/results/new"><Plus aria-hidden /> Add result</Link></Button>}
      />
      {results === null ? (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Results unavailable</AlertTitle>
          <AlertDescription>We couldn&apos;t load your private academic records. Please refresh to try again.</AlertDescription>
        </Alert>
      ) : (
        <ResultsHistory results={results} />
      )}
    </div>
  );
}
