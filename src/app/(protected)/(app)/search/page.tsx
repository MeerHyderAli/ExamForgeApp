import type { Metadata } from "next";

import { AcademicSearchPage } from "@/components/search/academic-search-page";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadAcademicSearch } from "@/features/search/search";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Search" };

/**
 * /search — Phase 40 deterministic academic discovery.
 *
 * Scope comes only from the authenticated/onboarded profile. URL parameters
 * are UI filters validated against the student's current academic tree; they
 * never authorize scheme, branch, semester, subject or module access.
 */
export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const [{ user, profile }, params] = await Promise.all([requireOnboardedUser(), searchParams]);
  const db = await createClient();
  const state = await loadAcademicSearch({ db, user: { id: user.id }, profile }, params);
  return <AcademicSearchPage state={state} />;
}
