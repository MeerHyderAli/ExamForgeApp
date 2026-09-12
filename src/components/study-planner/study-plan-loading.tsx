import { Skeleton } from "@/components/ui/skeleton";

export function StudyPlanSkeleton() {
  return (
    <div className="page-container space-y-8" aria-busy="true" aria-label="Loading study plan">
      <div className="space-y-3">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
        <Skeleton className="h-5 w-64" />
      </div>
      <Skeleton className="h-24 rounded-xl" />
      <div className="space-y-3">
        <Skeleton className="h-6 w-28" />
        <Skeleton className="h-32 rounded-xl" />
      </div>
      <div className="space-y-3">
        <Skeleton className="h-6 w-40" />
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-36 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
