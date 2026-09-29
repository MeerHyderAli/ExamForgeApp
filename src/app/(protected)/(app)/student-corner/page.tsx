import type { Metadata } from "next";
import Link from "next/link";
import { AlertCircle, FileQuestion, Search } from "lucide-react";

import { AdSlot } from "@/components/advertising/ad-slot";
import { ExamPrepLinkCard } from "@/components/exam-prep/exam-prep-link-card";
import { LockedFeatureCta } from "@/components/entitlements/locked-feature-cta";
import { ResourceList } from "@/components/student-corner/resource-list";
import { StudentCornerHeader } from "@/components/student-corner/student-corner-header";
import { SubjectHubLinks } from "@/components/subjects/subject-hub-links";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { requireOnboardedUser } from "@/features/profile/guards";
import { resolveContextualPyqHref } from "@/features/pyqs/core";
import { loadStudentCorner, type StudentContext } from "@/features/student-corner/core";
import { parseResourceFilters } from "@/features/student-corner/filters";
import { hasEntitlement } from "@/lib/entitlements";
import { resolveMyEntitlementsForRequest } from "@/lib/entitlements/request";
import { searchHref } from "@/lib/navigation/academic-context";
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
  const { profile } = await requireOnboardedUser();
  const academic = profile.academic;
  const db = await createClient();
  const ctx: StudentContext = {
    db,
    scope: { scheme_id: profile.scheme_id, branch_id: profile.branch_id, semester_id: profile.semester_id },
    storage: null, // presigning happens in the server action, not at page load
  };

  // Resolve entitlements ONCE for the request: the resolution feeds both the
  // page's premium gating (via .snapshot) and the ad slot's eligibility, so the
  // page and the <AdSlot> share a single get_my_entitlement_state RPC.
  const [data, eligibility, params] = await Promise.all([
    loadStudentCorner(ctx),
    resolveMyEntitlementsForRequest(),
    searchParams,
  ]);
  const entitlements = eligibility.snapshot;

  const subjects = data.subjects.ok ? data.subjects.items : [];
  const initialFilters = parseResourceFilters(params, subjects);
  const pyqHref = await resolveContextualPyqHref(db, {
    branchId: profile.branch_id,
    semesterId: profile.semester_id,
    subjectId: initialFilters.subjectId,
  });

  return (
    <div className="page-container space-y-6">
      <StudentCornerHeader academic={academic} />
      {data.subjects.ok ? <SubjectHubLinks subjects={subjects} /> : null}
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
      <Card>
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
              <Search className="size-5" aria-hidden />
            </span>
            <div className="space-y-1">
              <h2 className="font-medium">Search academic resources</h2>
              <p className="text-muted-foreground text-sm">Find matching notes and resources while keeping this validated subject or module context when one is selected.</p>
            </div>
          </div>
          <Button asChild variant="outline" className="shrink-0">
            <Link href={searchHref(initialFilters.subjectId, initialFilters.moduleId, { type: "note" })}>Search resources</Link>
          </Button>
        </CardContent>
      </Card>
      {!hasEntitlement(entitlements, "PREMIUM_RESOURCES") ? (
        <LockedFeatureCta
          compact
          title="Premium resources are available with Plus"
          description="Core resources stay available on Free. Premium document metadata, storage keys and signed links remain protected until a valid Plus entitlement is active."
        />
      ) : null}
      <Card>
        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
              <FileQuestion className="size-5" aria-hidden />
            </span>
            <div className="space-y-1">
              <h2 className="font-medium">Previous Year Question Papers</h2>
              <p className="text-muted-foreground text-sm">Browse published PYQ collections by branch, year, session and optional subject metadata.</p>
            </div>
          </div>
          <Button asChild variant="outline" className="shrink-0"><Link href={pyqHref}>Open PYQs</Link></Button>
        </CardContent>
      </Card>
      <ExamPrepLinkCard title="Preparing for an exam?" description="Combine these resources with important questions, quizzes and your performance for one subject at a time." cta="Prepare for exam" subjectId={initialFilters.subjectId} moduleId={initialFilters.moduleId} />
      {data.resources.ok ? <AdSlot placement="STUDENT_CORNER" eligibility={eligibility} /> : null}
    </div>
  );
}
