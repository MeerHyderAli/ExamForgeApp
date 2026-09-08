import Link from "next/link";
import { MessageSquareText } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { RecentAnswer } from "@/lib/data/answers";
import { capitalize, formatRelative } from "@/lib/format";

import { ActivityCard, ActivityEmpty, ActivityListSkeleton, ActivityUnavailable } from "./activity-section";

export function RecentAnswers({ answers }: { answers: RecentAnswer[] | null }) {
  return (
    <ActivityCard title="Recent answers" description="Your latest AI-generated answers.">
      {answers === null ? (
        <ActivityUnavailable />
      ) : answers.length === 0 ? (
        <ActivityEmpty
          icon={MessageSquareText}
          message="No answers generated yet."
          ctaLabel="Ask your first question"
          ctaHref="/ask"
        />
      ) : (
        <ul className="divide-y">
          {answers.map((a) => (
            <li key={a.id} className="py-3 first:pt-0 last:pb-0">
              <Link href={`/answers/${a.id}`} className="line-clamp-2 text-sm font-medium underline-offset-4 hover:underline">
                {a.question}
              </Link>
              <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                <span className="truncate">
                  {a.subject?.name ?? "Subject"}
                  {a.module ? ` · Module ${a.module.number}` : ""}
                </span>
                {a.marks !== null && (
                  <Badge variant="outline" className="px-1.5 py-0 text-[11px]">
                    {a.marks} marks
                  </Badge>
                )}
                <Badge variant="secondary" className="px-1.5 py-0 text-[11px]">
                  {capitalize(a.mode)}
                </Badge>
                <time dateTime={a.created_at} className="ml-auto">
                  {formatRelative(a.created_at)}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}
    </ActivityCard>
  );
}

export function RecentAnswersSkeleton() {
  return (
    <ActivityCard title="Recent answers" description="Your latest AI-generated answers.">
      <ActivityListSkeleton />
    </ActivityCard>
  );
}
