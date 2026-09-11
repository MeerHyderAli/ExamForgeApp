import type { LucideIcon } from "lucide-react";

import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const TONE = {
  primary: "bg-primary-soft text-primary",
  success: "bg-success-soft text-success-text",
  warning: "bg-warning-soft text-warning-text",
  discovery: "bg-discovery-soft text-discovery",
  info: "bg-info-soft text-info-text",
} as const;

export function StatCard({ label, value, icon: Icon, tone = "primary", hint }: { label: string; value: number | string; icon: LucideIcon; tone?: keyof typeof TONE; hint?: string }) {
  return (
    <Card interactive className="flex-row items-center gap-4 p-5">
      <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl", TONE[tone])}>
        <Icon className="size-6" aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-muted-foreground truncate text-sm">{label}</p>
        <p className="text-3xl font-bold tabular-nums">{value}</p>
        {hint ? <p className="text-caption truncate">{hint}</p> : null}
      </div>
    </Card>
  );
}

export function StatCardSkeleton() {
  return (
    <Card className="flex-row items-center gap-4 p-5" aria-hidden="true">
      <Skeleton className="size-12 rounded-xl" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-8 w-12" />
      </div>
    </Card>
  );
}
