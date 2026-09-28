import { Skeleton } from "@/components/ui/skeleton";

export default function MySemesterLoading() {
  return (
    <div className="page-container space-y-8">
      <div className="flex items-start gap-4">
        <Skeleton className="size-12 rounded-xl" />
        <div className="space-y-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-6 w-80" />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1.1fr_1.9fr]">
        <Skeleton className="h-36 w-full" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-28 w-full" />)}
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-72 w-full" />)}
      </div>
    </div>
  );
}
