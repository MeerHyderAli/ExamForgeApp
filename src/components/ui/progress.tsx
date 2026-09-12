import * as React from "react";

import { cn } from "@/lib/utils";

type Tone = "primary" | "success" | "warning" | "danger" | "info" | "muted";
const TONE_BG: Record<Tone, string> = {
  primary: "bg-primary",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
  info: "bg-info",
  muted: "bg-muted-foreground/60",
};
const TONE_STROKE: Record<Tone, string> = {
  primary: "stroke-primary",
  success: "stroke-success",
  warning: "stroke-warning",
  danger: "stroke-danger",
  info: "stroke-info",
  muted: "stroke-muted-foreground/60",
};

/** Linear progress bar. `value` is 0–100. */
function Progress({ className, value = 0, tone = "primary", ...props }: React.ComponentProps<"div"> & { value?: number; tone?: Tone }) {
  const clamped = Math.min(100, Math.max(0, value));
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped)} data-slot="progress" className={cn("bg-muted relative h-2 w-full overflow-hidden rounded-full", className)} {...props}>
      <div data-slot="progress-indicator" className={cn("h-full w-full flex-1 rounded-full transition-transform duration-500 ease-out motion-reduce:transition-none", TONE_BG[tone])} style={{ transform: `translateX(-${100 - clamped}%)` }} />
    </div>
  );
}

/** Segmented progress: `total` cells, `value` filled (e.g. modules covered). */
function SegmentedProgress({ value, total, tone = "primary", className, label, ...props }: React.ComponentProps<"div"> & { value: number; total: number; tone?: Tone; label?: string }) {
  const cells = Math.max(0, Math.floor(total));
  const filled = Math.min(cells, Math.max(0, Math.floor(value)));
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={cells} aria-valuenow={filled} aria-label={label} data-slot="segmented-progress" className={cn("flex gap-1", className)} {...props}>
      {Array.from({ length: cells }, (_, i) => (
        <span key={i} className={cn("h-2 flex-1 rounded-full transition-colors duration-300", i < filled ? TONE_BG[tone] : "bg-muted")} />
      ))}
    </div>
  );
}

/** Circular progress / stat ring. `value` 0–100; children render in the centre. */
function ProgressRing({ value, size = 96, stroke = 8, tone = "primary", className, children, label, ...props }: Omit<React.ComponentProps<"div">, "children"> & { value: number; size?: number; stroke?: number; tone?: Tone; children?: React.ReactNode; label?: string }) {
  const clamped = Math.min(100, Math.max(0, value));
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped)} aria-label={label} data-slot="progress-ring" className={cn("relative inline-flex shrink-0 items-center justify-center", className)} style={{ width: size, height: size }} {...props}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90" aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-muted" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - clamped / 100)} className={cn("transition-[stroke-dashoffset] duration-700 ease-out motion-reduce:transition-none", TONE_STROKE[tone])} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

export { Progress, SegmentedProgress, ProgressRing };
export type { Tone as ProgressTone };
