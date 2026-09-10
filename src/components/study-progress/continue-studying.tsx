import Link from "next/link";
import { ArrowRight, Play } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { ContinueStudying } from "@/features/study-progress/types";

export function ContinueStudyingCard({ item }: { item: ContinueStudying | null }) {
  return (
    <section aria-labelledby="continue-heading" className="space-y-3">
      <h2 id="continue-heading" className="text-lg font-semibold tracking-tight">
        Continue studying
      </h2>
      {item ? (
        <Card className="border-primary/40" data-continue-source={item.source}>
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span className="bg-primary/10 text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
                <Play className="size-5" aria-hidden />
              </span>
              <div className="min-w-0 space-y-1">
                <h3 className="text-xl font-semibold">{item.title}</h3>
                <p className="text-muted-foreground text-sm">{item.reason}</p>
              </div>
            </div>
            <Button asChild className="shrink-0">
              <Link href={item.href}>
                {item.cta}
                <ArrowRight aria-hidden />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-medium">Nothing to resume yet.</p>
              <p className="text-muted-foreground text-sm">Take a quiz or open your study plan to get a first task.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild>
                <Link href="/study-plan">Open Study Plan</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/quiz">Take a quiz</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
