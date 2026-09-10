import Link from "next/link";
import { CheckCircle2, ClipboardCheck, Timer } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { HISTORY_ITEM_LIMIT, RECENT_WINDOW_DAYS } from "@/features/study-progress/constants";
import type { HistoryDay, HistoryItem, HistoryWindow } from "@/features/study-progress/types";
import { cn } from "@/lib/utils";

const KIND_LABEL: Record<HistoryItem["kind"], string> = {
  quiz_completed: "Quiz",
  exam_completed: "Exam",
  study_task_completed: "Study task",
};
const KIND_ICON = { quiz_completed: ClipboardCheck, exam_completed: Timer, study_task_completed: CheckCircle2 } as const;

const TIME_FMT = new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

export function RecentActivity({ days, window, truncated }: { days: readonly HistoryDay[]; window: HistoryWindow; truncated: boolean }) {
  return (
    <section aria-labelledby="activity-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="activity-heading" className="text-lg font-semibold tracking-tight">
          Recent activity
        </h2>
        <nav aria-label="History range" className="flex gap-1">
          {(["recent", "all"] as const).map((w) => (
            <Button key={w} asChild size="sm" variant={w === window ? "default" : "outline"}>
              <Link href={w === "all" ? "/progress?range=all" : "/progress"} aria-current={w === window ? "page" : undefined}>
                {w === "recent" ? `Last ${RECENT_WINDOW_DAYS} days` : "All"}
              </Link>
            </Button>
          ))}
        </nav>
      </div>
      {days.length === 0 ? (
        <Card>
          <CardContent className="p-5">
            <p className="font-medium">No activity {window === "recent" ? `in the last ${RECENT_WINDOW_DAYS} days` : "yet"}.</p>
            <p className="text-muted-foreground text-sm">Completed quizzes, exams and study-plan tasks will appear here. Opening a page doesn&apos;t count.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {days.map((d) => (
            <section key={d.date} aria-labelledby={`day-${d.date}`} className="space-y-2">
              <h3 id={`day-${d.date}`} className="text-muted-foreground text-sm font-medium">
                <time dateTime={d.date}>{d.label}</time>
              </h3>
              <ol className="space-y-2">
                {d.items.map((it) => {
                  const Icon = KIND_ICON[it.kind];
                  return (
                    <li key={it.id}>
                      <Card data-activity-kind={it.kind}>
                        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex min-w-0 items-start gap-3">
                            <Icon className={cn("mt-0.5 size-5 shrink-0", it.kind === "study_task_completed" ? "text-emerald-600" : "text-primary")} aria-hidden />
                            <div className="min-w-0">
                              <p className="font-medium">
                                {it.title}
                                {it.score ? (
                                  <span className="text-muted-foreground font-normal">
                                    {" "}
                                    — {it.score.score}/{it.score.total}
                                  </span>
                                ) : null}
                              </p>
                              <p className="text-muted-foreground text-sm">
                                {it.detail ?? "General"} ·{" "}
                                <time dateTime={it.at}>{TIME_FMT.format(new Date(it.at))}</time>
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-2">
                            <Badge variant="secondary">{KIND_LABEL[it.kind]}</Badge>
                            {it.contextHref ? (
                              <Button asChild variant="ghost" size="sm">
                                <Link href={it.contextHref}>
                                  Prepare
                                  <span className="sr-only">: {it.detail}</span>
                                </Link>
                              </Button>
                            ) : null}
                            <Button asChild variant="ghost" size="sm">
                              <Link href={it.href}>
                                {it.kind === "study_task_completed" ? "Open" : "View result"}
                                <span className="sr-only">: {it.title}</span>
                              </Link>
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    </li>
                  );
                })}
              </ol>
            </section>
          ))}
          {truncated ? <p className="text-muted-foreground text-xs">Showing the most recent {HISTORY_ITEM_LIMIT} activities.</p> : null}
        </div>
      )}
    </section>
  );
}
