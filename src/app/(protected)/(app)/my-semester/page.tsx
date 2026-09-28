import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { MySemesterDashboard } from "@/components/my-semester/my-semester-dashboard";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadMySemesterSummary, parseMySemesterFilter } from "@/features/my-semester/summary";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "My Semester" };

/**
 * /my-semester — Phase 39 current-semester academic dashboard.
 *
 * Scope is derived only from the authenticated/onboarded profile. URL params
 * may filter the already-loaded subject list, but can never override scheme,
 * branch, semester or subject membership.
 */
export default async function MySemesterPage({ searchParams }: PageProps<"/my-semester">) {
  const [{ user, profile }, params] = await Promise.all([requireOnboardedUser(), searchParams]);
  const db = await createClient();
  const result = await loadMySemesterSummary({ db, user: { id: user.id }, profile });
  const filter = parseMySemesterFilter(params);

  if (!result.ok) {
    return (
      <div className="page-container">
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>My Semester is temporarily unavailable.</AlertTitle>
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      </div>
    );
  }

  return <MySemesterDashboard summary={result.summary} filter={filter} />;
}
