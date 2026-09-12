import Link from "next/link";
import { ArrowRight, ClipboardList } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** Compact entry point from /performance to the workflow page. Navigation only. */
export function StudyPlanLinkCard() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="bg-muted flex size-10 shrink-0 items-center justify-center rounded-lg">
            <ClipboardList className="text-muted-foreground size-5" aria-hidden="true" />
          </span>
          <div className="space-y-1">
            <h2 className="font-medium">Your next step</h2>
            <p className="text-muted-foreground text-sm">Turn these insights into an ordered study plan with tasks you can tick off.</p>
          </div>
        </div>
        <Button asChild className="shrink-0">
          <Link href="/study-plan">
            Open Study Plan
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
