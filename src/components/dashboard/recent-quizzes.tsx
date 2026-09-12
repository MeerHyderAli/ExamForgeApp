import { ListChecks } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { RecentQuiz } from "@/lib/data/quizzes";
import { capitalize, formatRelative } from "@/lib/format";

import { ActivityCard, ActivityEmpty, ActivityListSkeleton, ActivityUnavailable } from "./activity-section";

export function RecentQuizzes({ quizzes }: { quizzes: RecentQuiz[] | null }) {
  return (
    <ActivityCard title="Recent quizzes" description="Your latest practice sessions.">
      {quizzes === null ? (
        <ActivityUnavailable />
      ) : quizzes.length === 0 ? (
        <ActivityEmpty
          icon={ListChecks}
          message="No quizzes completed yet."
          ctaLabel="Generate a quiz"
          ctaHref="/quiz"
        />
      ) : (
        <ul className="divide-y">
          {quizzes.map((q) => (
            <li key={q.id} className="py-3 first:pt-0 last:pb-0">
              <p className="truncate text-sm font-medium">
                {q.subject?.name ?? "Subject"}
                {q.module ? ` · Module ${q.module.number}` : ""}
              </p>
              <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <Badge variant="secondary" className="px-1.5 py-0 text-[11px]">
                  {capitalize(q.difficulty)}
                </Badge>
                <span>{q.question_count} questions</span>
                {q.best_attempt ? (
                  <Badge variant="outline" className="px-1.5 py-0 text-[11px] tabular-nums">
                    Score {q.best_attempt.score}/{q.best_attempt.total_questions}
                  </Badge>
                ) : (
                  <span className="italic">Not attempted</span>
                )}
                <time dateTime={q.created_at} className="ml-auto">
                  {formatRelative(q.created_at)}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}
    </ActivityCard>
  );
}

export function RecentQuizzesSkeleton() {
  return (
    <ActivityCard title="Recent quizzes" description="Your latest practice sessions.">
      <ActivityListSkeleton />
    </ActivityCard>
  );
}
