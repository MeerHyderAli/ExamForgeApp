import { Check, Minus } from "lucide-react";

import { cn } from "@/lib/utils";

/** Number grid: answered ✓ / unanswered — (icons + labels, never colour only). */
export function ExamQuestionNav({ answers, current, onSelect, label = "Questions" }: { answers: readonly (number | null)[]; current: number | null; onSelect: (i: number) => void; label?: string }) {
  return (
    <nav aria-label={label}>
      <ol className="flex flex-wrap gap-2">
        {answers.map((a, i) => {
          const done = a !== null;
          const isCurrent = i === current;
          return (
            <li key={i}>
              <button
                type="button"
                onClick={() => onSelect(i)}
                aria-current={isCurrent ? "step" : undefined}
                aria-label={`Question ${i + 1}, ${done ? "answered" : "not answered"}${isCurrent ? ", current" : ""}`}
                className={cn(
                  "flex h-10 min-w-10 items-center justify-center gap-0.5 rounded-md border px-2 text-sm font-medium transition-colors",
                  "hover:bg-accent focus-visible:ring-ring/50 outline-none focus-visible:ring-[3px]",
                  done ? "border-primary/40 bg-primary/10" : "border-dashed",
                  isCurrent && "ring-primary ring-2 ring-offset-2"
                )}
              >
                {i + 1}
                {done ? <Check className="size-3" aria-hidden /> : <Minus className="text-muted-foreground size-3" aria-hidden />}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
