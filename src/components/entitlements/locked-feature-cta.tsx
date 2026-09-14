import Link from "next/link";
import { LockKeyhole, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Reusable presentational CTA. Access is always enforced by the server/database. */
export function LockedFeatureCta({
  title,
  description,
  compact = false,
}: {
  title: string;
  description: string;
  compact?: boolean;
}) {
  return (
    <Card className={compact ? "border-warning/40 bg-warning-soft/30" : "border-warning/40 bg-gradient-to-br from-warning-soft/60 to-card"} data-locked-feature>
      <CardHeader className={compact ? "p-4 pb-2" : undefined}>
        <div className="text-warning-text flex items-center gap-2 text-sm font-medium">
          <LockKeyhole className="size-4" aria-hidden />
          Plus feature
        </div>
        <CardTitle className={compact ? "text-base" : undefined}>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className={compact ? "p-4 pt-2" : undefined}>
        <Button asChild size="sm" variant="outline">
          <Link href="/plans">
            <Sparkles aria-hidden />
            View plans
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
