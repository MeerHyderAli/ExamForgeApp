import { Badge } from "@/components/ui/badge";
import { PRIORITY_LABEL, type StudyPriority } from "@/features/study-planner/types";
import { cn } from "@/lib/utils";

const TONE: Record<StudyPriority, string> = {
  P1: "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400",
  P2: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  P3: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  P4: "text-muted-foreground",
};

/** Text label ("Critical", "High", …) — never colour alone. */
export function PriorityBadge({ priority, className }: { priority: StudyPriority; className?: string }) {
  return (
    <Badge variant="outline" data-priority={priority} className={cn(TONE[priority], className)}>
      {PRIORITY_LABEL[priority]}
    </Badge>
  );
}
