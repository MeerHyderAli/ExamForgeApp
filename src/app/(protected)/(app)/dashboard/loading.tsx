import { RecentAnswersSkeleton } from "@/components/dashboard/recent-answers";
import { RecentQuizzesSkeleton } from "@/components/dashboard/recent-quizzes";
import { StudyOverviewSkeleton } from "@/components/dashboard/study-overview";
import { Skeleton } from "@/components/ui/skeleton";

/** Route-level skeleton shown while the dashboard's first byte is pending. */
export default function DashboardLoading() {
  return (
    <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-10" aria-busy="true">
      <div className="space-y-3">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-80" />
        <Skeleton className="h-4 w-56" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-6 w-32" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      </div>
      <StudyOverviewSkeleton />
      <div className="space-y-3">
        <Skeleton className="h-6 w-36" />
        <div className="grid gap-4 lg:grid-cols-2">
          <RecentAnswersSkeleton />
          <RecentQuizzesSkeleton />
        </div>
      </div>
    </div>
  );
}
