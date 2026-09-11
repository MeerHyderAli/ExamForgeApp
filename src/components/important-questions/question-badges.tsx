import { Badge, type BadgeVariant } from "@/components/ui/badge";
import {
  IMPORTANT_QUESTION_PRIORITY_LABELS,
  IMPORTANT_QUESTION_SOURCE_LABELS,
  type ImportantQuestionPriority,
  type ImportantQuestionSourceType,
} from "@/types";

/** Text + colour (never colour alone). Priority is safe for students; source is admin-only. */
const PRIORITY_STYLES: Record<ImportantQuestionPriority, BadgeVariant> = { very_important: "danger", important: "warning", frequently_asked: "info" };

export function PriorityBadge({ priority }: { priority: ImportantQuestionPriority }) {
  return (
    <Badge variant={PRIORITY_STYLES[priority]}>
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
