import Link from "next/link";
import { BarChart3, CheckCircle2, MinusCircle, XCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { ExamResult } from "@/features/quiz/actions";
import { EXAM_STATUS_COPY, examNextSteps, examStatus } from "@/features/quiz/exam-next-steps";
import { capitalize } from "@/lib/format";

import { ExamQuestionReview } from "./exam-question-review";

export function ExamResultView({ result }: { result: ExamResult }) {
  const status = examStatus(result.total, result.score);
  const copy = EXAM_STATUS_COPY[status];
  const steps = examNextSteps(status, result.subject.id, result.module.id);
  return (
    <div className="space-y-6">
      <Card className="overflow-hidden">
        <CardHeader className="bg-muted/30 border-b">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Badge>Exam</Badge>
            <Badge variant="secondary">{capitalize(result.difficulty)}</Badge>
            <span className="text-muted-foreground">
              {result.subject.name} · Module {result.module.number}: {result.module.name}
            </span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4 py-6">
          {result.autoSubmitted && (
            <p role="status" className="text-sm">
              Time ran out — this exam was submitted automatically with your saved answers.
            </p>
          )}
          <div className="flex flex-col items-center gap-1 text-center" role="status">
            <p className="text-muted-foreground text-sm font-medium tracking-wide uppercase">Your score</p>
            <p className="text-5xl font-semibold tabular-nums tracking-tight">
              {result.score} <span className="text-muted-foreground text-3xl">/ {result.total}</span>
            </p>
            <p className="text-2xl font-medium tabular-nums">{result.accuracy === null ? "—" : `${result.accuracy}%`}</p>
            <Badge variant={status === "strong" ? "default" : "secondary"}>Status: {copy.label}</Badge>
            <p className="text-muted-foreground mt-1">{copy.message}</p>
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <Stat icon={<CheckCircle2 className="size-4" aria-hidden />} label="Correct" value={result.score} />
            <Stat icon={<XCircle className="size-4" aria-hidden />} label="Incorrect" value={result.incorrect} />
            <Stat icon={<MinusCircle className="size-4" aria-hidden />} label="Unanswered" value={result.unanswered} />
            <Stat icon={<BarChart3 className="size-4" aria-hidden />} label="Accuracy" value={result.accuracy === null ? "—" : `${result.accuracy}%`} />
          </dl>
        </CardContent>
      </Card>

      <section aria-labelledby="exam-next-title" className="space-y-3">
        <h2 id="exam-next-title" className="text-lg font-semibold">
          What next?
        </h2>
        <ul className="grid gap-2 sm:grid-cols-3">
          {steps.map((s) => (
            <li key={s.href}>
              <Link href={s.href} className="hover:bg-accent/60 focus-visible:ring-ring/50 flex h-full flex-col rounded-lg border p-3 outline-none focus-visible:ring-[3px]">
                <span className="text-sm font-medium">{s.label}</span>
                <span className="text-muted-foreground text-xs">{s.description}</span>
              </Link>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Result actions">
          <Button asChild>
            <Link href="/performance">View performance</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/quiz?mode=exam">New exam</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link href="/dashboard">Dashboard</Link>
          </Button>
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Question review</CardTitle>
        </CardHeader>
        <CardContent>
          <ExamQuestionReview questions={result.questions} />
        </CardContent>
      </Card>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
  return (
    <div className="rounded-md border p-3">
      <dt className="text-muted-foreground flex items-center gap-1.5">
        {icon}
        {label}
      </dt>
      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
    </div>
  );
}
