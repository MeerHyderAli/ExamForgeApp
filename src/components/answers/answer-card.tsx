"use client";

import { useState } from "react";
import Link from "next/link";
import { BookmarkCheck, GraduationCap, Lightbulb } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { AnswerSummary } from "@/lib/data/answers";
import { formatRelative } from "@/lib/format";
import { cn } from "@/lib/utils";

import { DeleteAnswerButton } from "./delete-answer-button";
import { SaveAnswerButton } from "./save-answer-button";

/**
 * One answer in a list — metadata only, never the body. Shared by /answers
 * and /saved (`variant="saved"` shows the saved date instead of created).
 */
export function AnswerCard({ answer, variant = "history" }: { answer: AnswerSummary; variant?: "history" | "saved" }) {
  const [message, setMessage] = useState<string | null>(null);
  const isLearn = answer.mode === "learn";
  const date = variant === "saved" && answer.saved_at ? answer.saved_at : answer.created_at;
  const href = variant === "saved" ? `/answers/${answer.id}?from=saved` : `/answers/${answer.id}`;

  return (
    <Card className={cn("overflow-hidden", isLearn && "border-emerald-500/20")}>
      <CardContent className="space-y-3 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <Link
            href={href}
            className="focus-visible:ring-ring/50 min-w-0 flex-1 rounded-sm text-base font-semibold leading-snug break-words outline-none hover:underline focus-visible:ring-[3px]"
          >
            {answer.question}
          </Link>
          {answer.saved_at && (
            <span className="text-muted-foreground flex shrink-0 items-center gap-1 text-xs" title="Saved">
              <BookmarkCheck className="size-3.5" aria-hidden /> Saved
            </span>
          )}
        </div>

        <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className="truncate font-medium text-foreground/80">{answer.subject?.name ?? "Subject"}</span>
          {answer.module && <span>· Module {answer.module.number}</span>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {answer.marks !== null && <Badge variant="secondary">{answer.marks} Marks</Badge>}
          <Badge
            variant={isLearn ? "outline" : "default"}
            className={cn("gap-1", isLearn && "border-emerald-500/40 text-emerald-700 dark:text-emerald-400")}
          >
            {isLearn ? <Lightbulb className="size-3" aria-hidden /> : <GraduationCap className="size-3" aria-hidden />}
            {isLearn ? "Learn Mode" : "Exam Mode"}
          </Badge>
          <time dateTime={date} className="text-muted-foreground ml-auto text-xs">
            {variant === "saved" ? "Saved" : "Generated"} {formatRelative(date)}
          </time>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t pt-3">
          <SaveAnswerButton answerId={answer.id} initialSaved={!!answer.saved_at} size="sm" onError={setMessage} />
          <DeleteAnswerButton answerId={answer.id} questionPreview={answer.question} size="sm" onError={setMessage} />
          <Link href={href} className="text-primary ml-auto text-sm underline-offset-4 hover:underline">
            Open
          </Link>
        </div>
        {message && (
          <p role="status" className="text-destructive text-sm">
            {message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
