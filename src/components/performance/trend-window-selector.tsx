import Link from "next/link";

import { TREND_WINDOWS, type TrendWindow } from "@/features/performance/constants";
import { cn } from "@/lib/utils";

/** Server-rendered links: `?trend=7|30` — the server recomputes, no client engine. */
export function TrendWindowSelector({ selected }: { selected: TrendWindow }) {
  return (
    <nav aria-label="Trend window" className="flex gap-1 rounded-lg border p-1">
      {TREND_WINDOWS.map((w) => {
        const active = w === selected;
        return (
          <Link
            key={w}
            href={`/performance?trend=${w}`}
            scroll={false}
            aria-current={active ? "true" : undefined}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {w} days
          </Link>
        );
      })}
    </nav>
  );
}
