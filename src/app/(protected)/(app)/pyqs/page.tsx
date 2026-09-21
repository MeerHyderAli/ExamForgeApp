import type { Metadata } from "next";
import { AlertCircle, FileQuestion } from "lucide-react";

import { PyqLibrary } from "@/components/pyqs/pyq-library";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadPyqLibrary } from "@/features/pyqs/core";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Previous Year Question Papers" };

export default async function PyqsPage({ searchParams }: PageProps<"/pyqs">) {
  const { profile } = await requireOnboardedUser();
  const db = await createClient();
  const params = await searchParams;
  const result = await loadPyqLibrary({ db, storage: null }, params, { defaultBranchId: profile.branch_id });

  return (
    <div className="page-container space-y-8">
      <header className="space-y-3">
        <div className="bg-primary-soft text-primary flex size-12 items-center justify-center rounded-xl">
          <FileQuestion aria-hidden />
        </div>
        <div>
          <h1 className="text-page-title">Previous Year Question Papers</h1>
          <p className="text-muted-foreground max-w-2xl">
            Browse published PYQs by branch, exam year, session, and optional academic classification. Unclassified question papers remain discoverable.
          </p>
        </div>
      </header>

      {result.ok ? (
        <PyqLibrary state={result} />
      ) : (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Could not load PYQs</AlertTitle>
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}
