import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";

import { AdSlot } from "@/components/advertising/ad-slot";
import { ExamPrepLinkCard } from "@/components/exam-prep/exam-prep-link-card";
import { LockedFeatureCta } from "@/components/entitlements/locked-feature-cta";
import { ResourceList } from "@/components/student-corner/resource-list";
import { StudentCornerHeader } from "@/components/student-corner/student-corner-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireOnboardedUser } from "@/features/profile/guards";
import { loadStudentCorner, type StudentContext } from "@/features/student-corner/core";
import { parseResourceFilters } from "@/features/student-corner/filters";
import { getProfileWithAcademics } from "@/lib/data/profiles";
import { getMyEntitlements, hasEntitlement } from "@/lib/entitlements";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "Student Corner",
};

/**
 * /student-corner — published academic resources for the student's own
 * scheme/branch/semester.
 *
 * Server page → requireOnboardedUser() → Student Corner core →
 * student-documents data layer → `student_documents` view. The scope comes
 * from the session profile; URL params only narrow the already-authorized
 * list (validated against the student's real subjects/modules). Resources
 * and the subject tree load in parallel and fail independently: a data
 * failure shows an error state (distinct from "no resources").
 */
export default async function StudentCornerPage({ searchParams }: PageProps<"/student-corner">) {
  const { user, profile } = await requireOnboardedUser();
  const db = await createClient();
  const ctx: StudentContext = {
    db,
    scope: { scheme_id: profile.scheme_id, branch_id: profile.branch_id, semester_id: profile.semester_id },
    storage: null, // presigning happens in the server action, not at page load
  };

  const [academic, data, entitlements, params] = await Promise.all([
    getProfileWithAcademics(db, user.id)
      .then((p) => p?.academic ?? null)
      .catch(() => null),
    loadStudentCorner(ctx),
    getMyEntitlements(db),
    searchParams,
  ]);

  const subjects = data.subjects.ok ? data.subjects.items : [];
  const initialFilters = parseResourceFilters(params, subjects);

  return (
    <div className="page-container space-y-6">
      <StudentCornerHeader academic={academic} />
      {data.resources.ok ? (
        <ResourceList
          resources={data.resources.items}
          subjects={subjects}
          subjectsFailed={!data.subjects.ok}
          initialFilters={initialFilters}
        />
      ) : (
        <Alert variant="destructive">
          <AlertCircle aria-hidden />
          <AlertTitle>Resources are temporarily unavailable.</AlertTitle>
          <AlertDescription>{data.resources.message} Refresh the page to try again.</AlertDescription>
        </Alert>
      )}
      {!hasEntitlement(entitlements, "PREMIUM_RESOURCES") ? (
        <LockedFeatureCta
          compact
          title="Premium resources are available with Plus"
          description="Core resources stay available on Free. Premium document metadata, storage keys and signed links remain protected until a valid Plus entitlement is active."
        />
      ) : null}
      <ExamPrepLinkCard title="Preparing for an exam?" description="Combine these resources with important questions, quizzes and your performance for one subject at a time." cta="Prepare for exam" subjectId={initialFilters.subjectId} moduleId={initialFilters.moduleId} />
      {data.resources.ok ? <AdSlot placement="STUDENT_CORNER" /> : null}
    </div>
  );
}
