"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Bookmark, BookmarkCheck, Check, Copy, GraduationCap, Lightbulb, RotateCcw } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { toggleSavedAnswerAction, type GeneratedAnswerView } from "@/features/answers/actions";
import { cn } from "@/lib/utils";

import { Markdown } from "./markdown";

/**
 * Renders one validated, structured answer. Everything comes from the Zod
 * validated response — headings/lists via the safe Markdown renderer,
 * key points as plain text. No raw HTML.
 */
export function AnswerView({
  result,
  onGenerateAgain,
  showSavedLink,
}: {
  result: GeneratedAnswerView;
  onGenerateAgain: () => void;
  /** Link to the Saved view of the answer library. */
  showSavedLink: boolean;
}) {
  const isLearn = result.mode === "learn";
  const [saved, setSaved] = useState(false);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, startTransition] = useTransition();

  const copy = async () => {
    const text = toPlainText(result);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setSaveMessage("Copy isn't available in this browser. Select the text manually.");
    }
  };

  const toggleSave = () => {
    if (!result.id) return;
    const next = !saved;
    setSaveMessage(null);
    startTransition(async () => {
      const r = await toggleSavedAnswerAction({ generatedAnswerId: result.id!, saved: next });
      if (r.ok) setSaved(r.saved);
      else setSaveMessage(r.message);
    });
  };

  return (
    <section aria-labelledby="answer-heading" className="space-y-4">
      {!result.persisted && (
        <Alert>
          <AlertTitle>Answer generated but not saved to your history</AlertTitle>
          <AlertDescription>
            We couldn&apos;t store this answer. Copy it now if you need it — it won&apos;t appear on your dashboard.
          </AlertDescription>
        </Alert>
      )}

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
            {result.marks !== null && <Badge variant="secondary">{result.marks} marks</Badge>}
            <span className="text-muted-foreground text-xs">
              {result.context.subject.name}
              {result.context.subject.code ? ` (${result.context.subject.code})` : ""} · Module{" "}
              {result.context.module.number}: {result.context.module.name}
            </span>
          </div>
          <div>
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">Question</p>
            <h2 id="answer-heading" className="mt-1 text-base font-semibold leading-snug sm:text-lg">
              {result.question}
            </h2>
          </div>
        </CardHeader>

        <CardContent className="space-y-6 pt-6">
          <div>
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-wide">
              {isLearn ? "Explanation" : "Answer"}
            </p>
            <h3 className="mt-1 text-lg font-semibold tracking-tight">{result.answer.title}</h3>
            <Markdown content={result.answer.content} className="mt-3" />
          </div>

          {result.answer.keyPoints.length > 0 && (
            <>
              <Separator />
              <div>
                <h4 className="text-sm font-semibold">{isLearn ? "Things to remember" : "Key points"}</h4>
                <ul className="mt-2 space-y-1.5">
                  {result.answer.keyPoints.map((kp, i) => (
                    <li key={i} className="flex gap-2 text-sm leading-6">
                      <Check className="text-primary mt-1.5 size-3.5 shrink-0" aria-hidden />
                      <span>{kp}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </>
          )}

          {"summary" in result.answer && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm leading-6">
              <span className="font-semibold">In short: </span>
              {result.answer.summary}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Answer actions">
        <Button variant="outline" onClick={onGenerateAgain}>
          <RotateCcw aria-hidden /> Generate again
        </Button>
        <Button variant="outline" onClick={copy} aria-live="polite">
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
          {copied ? "Copied" : "Copy answer"}
        </Button>
        <Button
          variant={saved ? "secondary" : "outline"}
          onClick={toggleSave}
          disabled={!result.id || pending}
          aria-pressed={saved}
          title={!result.id ? "This answer wasn't stored, so it can't be saved." : undefined}
        >
          {saved ? <BookmarkCheck aria-hidden /> : <Bookmark aria-hidden />}
          {saved ? "Saved" : "Save answer"}
        </Button>
        {showSavedLink && (
          <Link href="/answers?saved=true" className="text-primary ml-auto text-sm underline-offset-4 hover:underline">
            View saved answers
          </Link>
        )}
      </div>
      {saveMessage && (
        <p role="status" className="text-destructive text-sm">
          {saveMessage}
        </p>
      )}
    </section>
  );
}

function toPlainText(r: GeneratedAnswerView): string {
  const lines = [
    `Question: ${r.question}`,
    `${r.context.subject.name} · Module ${r.context.module.number}: ${r.context.module.name}`,
    r.marks !== null ? `${r.mode === "exam" ? "Exam" : "Learn"} mode · ${r.marks} marks` : "Learn mode",
    "",
    `# ${r.answer.title}`,
    "",
    r.answer.content,
    "",
    r.mode === "learn" ? "Things to remember:" : "Key points:",
    ...r.answer.keyPoints.map((k) => `- ${k}`),
  ];
  if ("summary" in r.answer) lines.push("", `In short: ${r.answer.summary}`);
  return lines.join("\n");
}
