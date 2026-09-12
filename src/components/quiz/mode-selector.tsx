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
    <nav aria-label="Quiz mode" className="space-y-2">
      <div className="bg-muted inline-grid w-full grid-cols-2 gap-1 rounded-xl p-1 sm:w-auto sm:min-w-[22rem]">
        {(Object.keys(QUIZ_MODE_COPY) as QuizMode[]).map((m) => {
          const selected = m === mode;
          const Icon = m === "exam" ? Timer : ClipboardCheck;
          return (
            <Link
              key={m}
              href={href(m)}
              aria-current={selected ? "page" : undefined}
              className={cn(
                "flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-medium transition-[background-color,box-shadow,color]",
                "focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
                selected ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Icon className={cn("size-4 shrink-0", selected && "text-primary")} aria-hidden />
              {QUIZ_MODE_COPY[m].label}
              {selected && <span className="sr-only"> (selected)</span>}
            </Link>
          );
        })}
      </div>
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {QUIZ_MODE_COPY[mode].description}
      </p>
    </nav>
  );
}
