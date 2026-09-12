import type { ReactNode } from "react";
import Link from "next/link";
import { Info, type LucideIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

/** Card shell shared by Recent answers / Recent quizzes. */
export function ActivityCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  const id = title.toLowerCase().replace(/\s+/g, "-");
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle id={`${id}-heading`} className="text-base">
          {title}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent>
        <div aria-labelledby={`${id}-heading`}>{children}</div>
      </CardContent>
    </Card>
  );
}

export function ActivityEmpty({
  icon: Icon,
  message,
  ctaLabel,
  ctaHref,
}: {
  icon: LucideIcon;
  message: string;
  ctaLabel: string;
  ctaHref: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed px-4 py-8 text-center">
      <span className="bg-muted flex size-10 items-center justify-center rounded-full">
        <Icon className="text-muted-foreground size-5" aria-hidden="true" />
      </span>
      <p className="text-muted-foreground text-sm">{message}</p>
      <Button asChild size="sm" variant="outline">
        <Link href={ctaHref}>{ctaLabel}</Link>
      </Button>
    </div>
  );
}

/** Non-blocking notice when the activity query failed. */
export function ActivityUnavailable() {
  return (
    <div className="text-muted-foreground flex items-start gap-2 rounded-lg border border-dashed px-4 py-6 text-sm">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      Your recent activity will appear here once available.
    </div>
  );
}

export function ActivityListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <ul className="divide-y" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i} className="space-y-2 py-3 first:pt-0 last:pb-0">
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-3 w-1/2" />
        </li>
      ))}
    </ul>
  );
}
