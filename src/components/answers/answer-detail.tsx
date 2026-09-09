"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, GraduationCap, Lightbulb } from "lucide-react";

import { Markdown } from "@/components/ask/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import type { AnswerDetail as AnswerDetailRow } from "@/lib/data/answers";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

import { DeleteAnswerButton } from "./delete-answer-button";
import { SaveAnswerButton } from "./save-answer-button";

/**
 * Full answer view for /answers/[id]. Same header layout and the same safe
 * Markdown renderer as Ask AI — one answer format across the app.
 */
export function AnswerDetail({ answer, from }: { answer: AnswerDetailRow; from: "/answers" | "/answers?saved=true" }) {
  const [message, setMessage] = useState<string | null>(null);
  const isLearn = answer.mode === "learn";

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" asChild className="-ml-2">
        <Link href={from}>
          <ArrowLeft aria-hidden /> {from === "/answers?saved=true" ? "Back to saved answers" : "Back to answers"}
        </Link>
      </Button>

      <Card className={cn("overflow-hidden", isLearn && "border-emerald-500/30")}>
        <CardHeader className="space-y-3 border-b bg-muted/30 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <Badge
              variant={isLearn ? "outline" : "default"}
              className={cn("gap-1", isLearn && "border-emerald-500/40 text-emerald-700 dark:text-emerald-400")}
            >
              {isLearn ? <Lightbulb className="size-3" aria-hidden /> : <GraduationCap className="size-3" aria-hidden />}
              {isLearn ? "Learning Mode" : "Exam Mode"}
            </Badge>
            {answer.marks !== null && <Badge variant="secondary">{answer.marks} marks</Badge>}
            <span className="text-muted-foreground text-xs">
              {answer.subject?.name ?? "Subject"}
              {answer.subject?.code ? ` (${answer.subject.code})` : ""}
              {answer.module ? ` · Module ${answer.module.number}: ${answer.module.name}` : ""}
            </span>
          </div>
          <div>
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">Question</p>
            <h1 className="mt-1 text-base font-semibold leading-snug break-words sm:text-lg">{answer.question}</h1>
            <p className="text-muted-foreground mt-2 text-xs">
              Generated <time dateTime={answer.created_at}>{formatDate(answer.created_at)}</time>
              {answer.saved_at && (
                <>
                  {" "}
                  · Saved <time dateTime={answer.saved_at}>{formatDate(answer.saved_at)}</time>
                </>
              )}
            </p>
          </div>
        </CardHeader>
        <CardContent className="pt-6">
          <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">{isLearn ? "Explanation" : "Answer"}</p>
          <Markdown content={answer.answer} className="mt-3" />
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Answer actions">
        <SaveAnswerButton answerId={answer.id} initialSaved={!!answer.saved_at} onError={setMessage} />
        <DeleteAnswerButton answerId={answer.id} questionPreview={answer.question} redirectTo={from} onError={setMessage} />
      </div>
      {message && (
        <p role="status" className="text-destructive text-sm">
          {message}
        </p>
      )}
    </div>
  );
}
