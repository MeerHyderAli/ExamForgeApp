"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { capitalize } from "@/lib/format";
import { cn } from "@/lib/utils";

export function formatClock(seconds: number): string {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r.toString().padStart(2, "0")}`;
}

/**
 * Display-only countdown. The server computed `secondsRemaining` at load
 * time from the attempt's immutable `created_at`; refreshing re-reads it, so
 * the clock can't be reset from the browser. Announces at 5 and 1 minutes.
 */
export function ExamHeader({
  subject,
  module: mod,
  difficulty,
  secondsRemaining,
  onExpire,
}: {
  subject: string;
  module: { number: number; name: string };
  difficulty: string;
  secondsRemaining: number;
  onExpire: () => void;
}) {
  const [left, setLeft] = useState(secondsRemaining);
  useEffect(() => {
    const deadline = Date.now() + secondsRemaining * 1000;
    const tick = () => {
      const next = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setLeft(next);
      if (next === 0) {
        clearInterval(id);
        onExpire();
      }
    };
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
    // onExpire is stable (ref-backed) in the runner
  }, [secondsRemaining, onExpire]);

  const warn = left <= 60;
  const announce = left === 300 ? "5 minutes remaining" : left === 60 ? "1 minute remaining" : left === 0 ? "Time is up" : "";
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Badge>Exam</Badge>
        <Badge variant="secondary">{capitalize(difficulty)}</Badge>
        <span className="text-muted-foreground">
          {subject} · Module {mod.number}: {mod.name}
        </span>
      </div>
      <p className={cn("flex items-center gap-1.5 font-medium tabular-nums", warn && "text-destructive")} aria-label={`Time remaining ${formatClock(left)}`}>
        <Clock className="size-4" aria-hidden />
        <span aria-hidden>{formatClock(left)}</span>
        <span className="sr-only" aria-live="assertive" aria-atomic="true">
          {announce}
        </span>
      </p>
    </div>
  );
}
