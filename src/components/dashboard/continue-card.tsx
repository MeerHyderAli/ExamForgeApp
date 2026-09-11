import Link from "next/link";
import { ArrowRight, Gauge, Play } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ContinueStudying } from "@/features/study-progress/types";

/**
 * Featured "Continue studying" card for the dashboard. `item` is the same
 * pointer /progress and /exam-prep use (in-progress exam → planner start task
 * → recent subject); readiness is offered as the secondary path.
 */
export function ContinueCard({ item }: { item: ContinueStudying | null }) {
  return (
    <Card variant="elevated" className="border-primary/20 h-full" data-continue-source={item?.source ?? "none"}>
      <CardContent className="flex h-full flex-col gap-5">
        <div className="flex items-start gap-3">
          <span className="bg-primary text-primary-foreground elevation-1 flex size-12 shrink-0 items-center justify-center rounded-xl">
            <Play className="size-6" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-caption font-semibold tracking-wide uppercase">Continue studying</p>
            <h2 className="text-xl font-semibold">{item ? item.title : "Start your first session"}</h2>
            <p className="text-muted-foreground text-sm">{item ? item.reason : "Take a quiz or open your study plan to get a first task."}</p>
          </div>
        </div>
        <div className="mt-auto flex flex-wrap gap-2">
          {item ? (
            <Button asChild size="lg">
              <Link href={item.href}>
                {item.cta}
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
          ) : (
            <>
              <Button asChild size="lg">
                <Link href="/study-plan">Open Study Plan</Link>
              </Button>
              <Button asChild variant="outline" size="lg">
                <Link href="/quiz">Take a quiz</Link>
              </Button>
            </>
          )}
          <Button asChild variant="ghost" size="lg">
            <Link href="/readiness">
              <Gauge aria-hidden="true" />
              Check readiness
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export function ContinueCardSkeleton() {
  return (
    <Card variant="elevated" className="h-full" aria-busy="true">
      <CardContent className="space-y-5">
        <div className="flex items-start gap-3">
          <Skeleton className="size-12 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-6 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-11 w-36" />
          <Skeleton className="h-11 w-36" />
        </div>
      </CardContent>
    </Card>
  );
}
