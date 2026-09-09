import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  IMPORTANT_QUESTION_PRIORITY_LABELS,
  IMPORTANT_QUESTION_SOURCE_LABELS,
  type ImportantQuestionPriority,
  type ImportantQuestionSourceType,
} from "@/types";

/** Text + colour (never colour alone). Priority is safe for students; source is admin-only. */
const PRIORITY_STYLES: Record<ImportantQuestionPriority, string> = {
  very_important: "border-transparent bg-rose-500/15 text-rose-700 dark:text-rose-300",
  important: "border-transparent bg-amber-500/15 text-amber-700 dark:text-amber-300",
  frequently_asked: "border-transparent bg-sky-500/15 text-sky-700 dark:text-sky-300",
};

export function PriorityBadge({ priority }: { priority: ImportantQuestionPriority }) {
  return (
    <Badge variant="outline" className={cn(PRIORITY_STYLES[priority])}>
      <span className="sr-only">Priority: </span>
      {IMPORTANT_QUESTION_PRIORITY_LABELS[priority]}
    </Badge>
  );
}

export function MarksBadge({ marks }: { marks: number | null }) {
  if (marks === null) return null;
  return (
    <Badge variant="secondary" className="tabular-nums">
      {marks} {marks === 1 ? "mark" : "marks"}
    </Badge>
  );
}

export function SourceBadge({ source }: { source: ImportantQuestionSourceType }) {
  return (
    <Badge variant="outline">
      <span className="sr-only">Source: </span>
      {IMPORTANT_QUESTION_SOURCE_LABELS[source]}
    </Badge>
  );
}
