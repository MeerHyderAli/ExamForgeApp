import type { LucideIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function StatCard({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: number | string;
  icon: LucideIcon;
}) {
  return (
    <Card className="flex-row items-center gap-4 p-4">
      <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
        <Icon className="text-muted-foreground size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-muted-foreground truncate text-sm">{label}</p>
        <p className="text-2xl font-semibold tabular-nums">{value}</p>
      </div>
    </Card>
  );
}

export function StatCardSkeleton() {
  return (
    <Card className="flex-row items-center gap-4 p-4" aria-hidden="true">
      <Skeleton className="size-10 rounded-lg" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-7 w-12" />
      </div>
    </Card>
  );
}
