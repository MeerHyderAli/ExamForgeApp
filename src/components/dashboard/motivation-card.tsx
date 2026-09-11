import { Lightbulb } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";

/** Rotating study tip — deterministic by day of year, no backend. */
const TIPS = [
  "Revise a weak module for 25 minutes, then quiz yourself on it. Retrieval beats re-reading.",
  "Attempt previous year questions under time pressure — VTU papers repeat patterns.",
  "Explain a concept out loud as if teaching a friend. Gaps show up immediately.",
  "Start with the module you avoid the most. Momentum follows the hardest step.",
  "Short, regular sessions beat one long cram. Aim for consistency this week.",
  "Turn every important question into a 2-line summary you can recall in the exam hall.",
  "Sleep is part of revision — memory consolidates overnight.",
] as const;

export function MotivationCard({ now = new Date() }: { now?: Date }) {
  const start = Date.UTC(now.getUTCFullYear(), 0, 0);
  const day = Math.floor((now.getTime() - start) / 86_400_000);
  const tip = TIPS[day % TIPS.length];
  return (
    <Card variant="soft" data-motivation>
      <CardContent className="flex items-start gap-3">
        <span className="bg-warning-soft text-warning-text flex size-10 shrink-0 items-center justify-center rounded-xl">
          <Lightbulb className="size-5" aria-hidden="true" />
        </span>
        <div>
          <p className="text-caption font-semibold tracking-wide uppercase">Tip of the day</p>
          <p className="mt-0.5 text-sm">{tip}</p>
        </div>
      </CardContent>
    </Card>
  );
}
