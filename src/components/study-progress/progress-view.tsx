import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import type { StudyProgressOverview } from "@/features/study-progress/types";

import { ContinueStudyingCard } from "./continue-studying";
import { ProgressSummary } from "./progress-summary";
import { RecentActivity } from "./recent-activity";
import { RevisionLinks } from "./revision-links";
import { SubjectProgressList } from "./subject-progress";

/** /progress composition (server). */
export function ProgressView({ overview }: { overview: StudyProgressOverview }) {
  const now = new Date(overview.generatedAt);
  return (
    <>
      {overview.degraded ? (
        <Alert>
          <AlertCircle aria-hidden />
          <AlertDescription>Your study plan couldn&apos;t be loaded, so &quot;Continue studying&quot; may not reflect today&apos;s plan.</AlertDescription>
        </Alert>
      ) : null}
      <ContinueStudyingCard item={overview.continueStudying} />
      <ProgressSummary totals={overview.totals} activeDates={overview.days.map((d) => d.date)} />
      <RecentActivity days={overview.days} window={overview.window} truncated={overview.truncated} />
      <SubjectProgressList subjects={overview.subjects} now={now} />
      <RevisionLinks />
    </>
  );
}
