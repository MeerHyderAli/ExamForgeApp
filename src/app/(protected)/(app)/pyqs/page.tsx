import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, FileQuestion, Search } from "lucide-react";

import { PyqLibrary } from "@/components/pyqs/pyq-library";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadPyqLibrary } from "@/features/pyqs/core";
import { searchHref } from "@/lib/navigation/academic-context";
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
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-3">
            <div className="bg-primary-soft text-primary flex size-12 items-center justify-center rounded-xl">
              <FileQuestion aria-hidden />
            </div>
            <div>
              <h1 className="text-page-title">Previous Year Question Papers</h1>
              <p className="text-muted-foreground max-w-2xl">
                Browse published PYQs by branch, exam year, session, and optional academic classification. Unclassified question papers remain discoverable.
              </p>
            </div>
          </div>
          {result.ok ? (
            <Button asChild variant="secondary" className="w-full sm:w-auto">
              <Link href={searchHref(null, null, { type: "pyq", year: result.filters.examYear, session: result.filters.examSession })}>
                <Search className="size-4" aria-hidden />
                Search PYQs
              </Link>
            </Button>
          ) : null}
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
