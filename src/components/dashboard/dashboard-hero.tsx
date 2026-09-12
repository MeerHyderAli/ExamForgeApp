import Link from "next/link";
import { ArrowRight, Gauge, Sparkles } from "lucide-react";

import { ReadinessStatusBadge } from "@/components/readiness/readiness-status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ProgressRing } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { READINESS_ORDER, READINESS_STATUSES, type ReadinessStatus } from "@/features/readiness/constants";
import type { ExamReadiness } from "@/features/readiness/types";
import { firstName } from "@/lib/format";
import type { AcademicProfile } from "@/types";

function greeting(now: Date): string {
  const h = now.getHours();
  if (h < 5) return "Burning the midnight oil";
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

/** Headline readiness = the riskiest status among subjects with evidence (same order as /readiness). */
function headlineStatus(r: ExamReadiness): ReadinessStatus | null {
  if (!r.hasEvidence) return null;
  const ordered = [...READINESS_STATUSES].sort((a, b) => READINESS_ORDER[a] - READINESS_ORDER[b]);
  for (const s of ordered) if (r.overview.counts[s] > 0 && s !== "NOT_STARTED") return s;
  return null;
}

/**
 * Dashboard hero: greeting, programme, quick progress ring (subjects with
 * evidence ÷ subjects) and the headline readiness badge. Pure presentation
 * over the existing readiness DTO — nothing is computed differently here.
 */
export function DashboardHero({ fullName, academic, readiness, now = new Date() }: { fullName: string | null; academic: AcademicProfile | null; readiness: ExamReadiness | null; now?: Date }) {
  const name = firstName(fullName);
  const subjectCount = readiness?.overview.subjectCount ?? 0;
  const started = readiness ? subjectCount - readiness.overview.counts.NOT_STARTED : 0;
  const ready = readiness?.overview.counts.READY ?? 0;
  const pct = subjectCount > 0 ? Math.round((started / subjectCount) * 100) : 0;
  const status = readiness ? headlineStatus(readiness) : null;

  return (
    <Card variant="gradient" className="overflow-hidden" data-dashboard-hero>
      <CardContent className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 space-y-4">
          <div className="space-y-1.5">
            <p className="text-primary text-sm font-semibold">{greeting(now)}</p>
            <h1 className="text-hero">Welcome back{name ? `, ${name}` : ""}</h1>
            <p className="text-muted-foreground text-[15px]">Ready to continue your exam preparation?</p>
          </div>
          {academic ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              {academic.branch ? <Badge variant="secondary">{academic.branch.name}</Badge> : null}
              {academic.semester ? <Badge variant="outline">Semester {academic.semester.number}</Badge> : null}
              {academic.scheme ? <Badge variant="muted">{academic.scheme.name} scheme</Badge> : null}
            </div>
          ) : (
            <p className="text-muted-foreground text-sm">Your academic details couldn&apos;t be loaded right now.</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {status ? (
              <span className="flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">Headline readiness:</span>
                <ReadinessStatusBadge status={status} />
              </span>
            ) : (
              <span className="text-muted-foreground flex items-center gap-2 text-sm">
                <Gauge className="size-4" aria-hidden="true" />
                Take a quiz to unlock your readiness status.
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button asChild>
              <Link href="/study-plan">
                What should I study next?
                <ArrowRight aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/assistant">
                <Sparkles aria-hidden="true" />
                Ask the assistant
              </Link>
            </Button>
          </div>
        </div>

        <div className="flex items-center gap-5 lg:flex-col lg:items-end lg:gap-2">
          <ProgressRing value={pct} size={112} stroke={10} tone={pct >= 75 ? "success" : pct > 0 ? "primary" : "muted"} label={`Subjects started: ${started} of ${subjectCount}`}>
            <span className="text-2xl font-bold tabular-nums">{pct}%</span>
            <span className="text-muted-foreground text-[11px]">started</span>
          </ProgressRing>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm lg:text-right">
            <dt className="text-muted-foreground">Subjects</dt>
            <dd className="font-semibold tabular-nums">{subjectCount || "—"}</dd>
            <dt className="text-muted-foreground">Exam-ready</dt>
            <dd className="font-semibold tabular-nums">{readiness ? ready : "—"}</dd>
          </dl>
        </div>
      </CardContent>
    </Card>
  );
}

export function DashboardHeroSkeleton({ fullName, academic }: { fullName: string | null; academic: AcademicProfile | null }) {
  const name = firstName(fullName);
  return (
    <Card variant="gradient" aria-busy="true">
      <CardContent className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Skeleton className="h-4 w-28" />
            <h1 className="text-hero">Welcome back{name ? `, ${name}` : ""}</h1>
            <p className="text-muted-foreground text-[15px]">Ready to continue your exam preparation?</p>
          </div>
          <div className="flex gap-2">
            {academic?.branch ? <Badge variant="secondary">{academic.branch.name}</Badge> : <Skeleton className="h-6 w-24 rounded-full" />}
            {academic?.semester ? <Badge variant="outline">Semester {academic.semester.number}</Badge> : <Skeleton className="h-6 w-24 rounded-full" />}
          </div>
          <Skeleton className="h-6 w-56 rounded-full" />
          <div className="flex gap-2">
            <Skeleton className="h-10 w-48" />
            <Skeleton className="h-10 w-40" />
          </div>
        </div>
        <Skeleton className="size-28 rounded-full" />
      </CardContent>
    </Card>
  );
}
