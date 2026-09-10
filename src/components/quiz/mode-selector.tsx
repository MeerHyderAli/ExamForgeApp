import Link from "next/link";
import { ClipboardCheck, Timer } from "lucide-react";

import { cn } from "@/lib/utils";

export type QuizMode = "practice" | "exam";

export const QUIZ_MODE_COPY: Record<QuizMode, { label: string; description: string }> = {
  practice: { label: "Practice", description: "Answer at your own pace. Results appear right away." },
  exam: { label: "Exam simulation", description: "Timed, one sitting, progress saved as you go. Results after you submit." },
};

/**
 * Mode is a URL parameter (`/quiz?mode=exam`) so it survives refresh and can
 * be deep-linked from Exam Prep. Rendered as links (a tablist would imply
 * in-page panels; these are separate server-rendered configurations).
 */
export function ModeSelector({ mode, extraParams }: { mode: QuizMode; extraParams?: Record<string, string | undefined> }) {
  const href = (m: QuizMode) => {
    const p = new URLSearchParams();
    if (m === "exam") p.set("mode", "exam");
    for (const [k, v] of Object.entries(extraParams ?? {})) if (v) p.set(k, v);
    const qs = p.toString();
    return qs ? `/quiz?${qs}` : "/quiz";
  };
  return (
    <nav aria-label="Quiz mode" className="grid gap-2 sm:grid-cols-2">
      {(Object.keys(QUIZ_MODE_COPY) as QuizMode[]).map((m) => {
        const selected = m === mode;
        const Icon = m === "exam" ? Timer : ClipboardCheck;
        return (
          <Link
            key={m}
            href={href(m)}
            aria-current={selected ? "page" : undefined}
            className={cn(
              "flex items-start gap-3 rounded-lg border px-4 py-3 transition-colors",
              "hover:bg-accent/60 focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
              selected && "border-primary bg-primary/5"
            )}
          >
            <Icon className="text-primary mt-0.5 size-5 shrink-0" aria-hidden />
            <span className="flex flex-col">
              <span className="text-sm font-medium">
                {QUIZ_MODE_COPY[m].label}
                {selected && <span className="sr-only"> (selected)</span>}
              </span>
              <span className="text-muted-foreground text-xs">{QUIZ_MODE_COPY[m].description}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
