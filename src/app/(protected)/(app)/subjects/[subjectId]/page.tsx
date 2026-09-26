import type { Metadata } from "next";
import type { SubjectWithModules } from "@/types";
import { notFound } from "next/navigation";

import { SubjectResourceHub } from "@/components/subjects/subject-resource-hub";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadSubjectResourceSummary, resolveSubjectHubContext } from "@/features/subjects/resource-summary";
import { listSubjectsWithModules } from "@/lib/data/academic";
import { hasEntitlement } from "@/lib/entitlements";
import { resolveMyEntitlementsForRequest } from "@/lib/entitlements/request";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Subject Resources" };

/**
 * /subjects/[subjectId] — Phase 38 subject-context academic hub.
 *
 * The route parameter is never trusted on its own. The page loads the
 * student's authorised semester subject tree first, then resolves the route
 * subject and optional `?module=` against that tree. The resulting overview is
 * a server-side composition over existing domains only: Student Corner,
 * PYQs, Important Questions, Answers, Exam Prep and Study Plan.
 */
export default async function SubjectPage({ params, searchParams }: PageProps<"/subjects/[subjectId]">) {
  const [{ user, profile }, routeParams, queryParams] = await Promise.all([
    requireOnboardedUser(),
    params,
    searchParams,
  ]);
  const db = await createClient();

  let subjects: SubjectWithModules[] = [];
  try {
    subjects = profile.semester_id ? await listSubjectsWithModules(db, { semesterId: profile.semester_id }) : [];
  } catch {
    notFound();
  }

  const resolved = resolveSubjectHubContext({
    subjectId: routeParams.subjectId,
    searchParams: queryParams,
    subjects,
    profile,
  });
  if (!resolved.ok) notFound();

  const [summary, entitlement] = await Promise.all([
    loadSubjectResourceSummary({ db, user: { id: user.id }, profile }, resolved.value),
    resolveMyEntitlementsForRequest(),
  ]);

  return <SubjectResourceHub summary={summary} hasPremiumResources={hasEntitlement(entitlement.snapshot, "PREMIUM_RESOURCES")} />;
}
