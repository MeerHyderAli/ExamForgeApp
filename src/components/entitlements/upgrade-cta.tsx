import Link from "next/link";
import { LockKeyhole, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * One truthful, presentational upgrade prompt for places where a student has
 * encountered a real Plus benefit or a real Free-plan limit. It is never an
 * authorization mechanism: the destination, server actions and database still
 * independently enforce the current entitlement.
 */
export function UpgradeCta({
  title,
  description,
  compact = false,
  locked = false,
  href = "/plans",
  actionLabel = "Upgrade to Plus",
}: {
  title: string;
  description: string;
  compact?: boolean;
  /** Use the lock treatment only where access to an actual Plus feature was denied. */
  locked?: boolean;
  href?: string;
  actionLabel?: string;
}) {
  return (
    <Card
      className={compact ? "border-warning/40 bg-warning-soft/30" : "border-warning/40 bg-gradient-to-br from-warning-soft/60 to-card"}
      data-upgrade-cta
      data-locked-feature={locked || undefined}
    >
      <CardHeader className={compact ? "p-4 pb-2" : undefined}>
        <div className="text-warning-text flex items-center gap-2 text-sm font-medium">
          {locked ? <LockKeyhole className="size-4" aria-hidden /> : <Sparkles className="size-4" aria-hidden />}
          {locked ? "Plus feature" : "Get more with Plus"}
        </div>
        <CardTitle className={compact ? "text-base" : undefined}>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className={compact ? "p-4 pt-2" : undefined}>
        <Button asChild size="sm" variant="outline">
          <Link href={href}>
            <Sparkles aria-hidden />
            {actionLabel}
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
