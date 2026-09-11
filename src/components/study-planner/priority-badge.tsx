import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { PRIORITY_LABEL, type StudyPriority } from "@/features/study-planner/types";
import { cn } from "@/lib/utils";

const TONE: Record<StudyPriority, BadgeVariant> = { P1: "danger", P2: "warning", P3: "info", P4: "muted" };

/** Text label ("Critical", "High", …) — never colour alone. */
export function PriorityBadge({ priority, className }: { priority: StudyPriority; className?: string }) {
  return (
    <Badge variant={TONE[priority]} data-priority={priority} className={cn(className)}>
      {PRIORITY_LABEL[priority]}
    </Badge>
  );
}
