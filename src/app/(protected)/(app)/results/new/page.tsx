import type { Metadata } from "next";
import Link from "next/link";

import { ResultForm } from "@/components/results/result-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { getAcademicSchemeRule } from "@/features/results/schemes";
import { requireOnboardedUser } from "@/features/profile/guards";
import { listSchemes } from "@/lib/data/academic";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Add semester result" };

export default async function NewResultPage() {
  await requireOnboardedUser();
  const db = await createClient();
  const schemes = await listSchemes(db).then((items) => items.filter((scheme) => getAcademicSchemeRule(scheme) !== null)).catch(() => null);

  return (
    <div className="page-container max-w-4xl space-y-6">
      <PageHeader eyebrow="Academic utilities" title="Add semester result" description="Enter the course credits and letter grades from one grade card. We do not collect a USN or fetch results from VTU." />
      {schemes === null || schemes.length === 0 ? (
        <Alert variant="warning">
          <AlertTitle>No supported scheme is available</AlertTitle>
          <AlertDescription>
            The current academic data does not include a scheme with an authoritative calculation rule. No result can be saved until it does.
            <Button asChild variant="outline" size="sm" className="mt-3"><Link href="/results">Back to results</Link></Button>
          </AlertDescription>
        </Alert>
      ) : (
        <ResultForm schemes={schemes} />
      )}
    </div>
  );
}
