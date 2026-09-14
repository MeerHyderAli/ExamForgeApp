import { Skeleton } from "@/components/ui/skeleton";

/** Lightweight route fallback for pages whose server data can take a moment. */
export function PageLoading({ label }: { label: string }) {
  return (
    <div className="page-container space-y-6" aria-busy="true" aria-label={`Loading ${label}`}>
      <div className="space-y-2">
        <Skeleton className="h-8 w-56 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-52 rounded-xl" />
        <Skeleton className="h-52 rounded-xl" />
      </div>
      <Skeleton className="h-36 rounded-xl" />
    </div>
  );
}
