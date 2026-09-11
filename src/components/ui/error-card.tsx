import * as React from "react";
import { AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Friendly error card with an optional retry. Announced via role="alert". */
function ErrorCard({
  title = "Something went wrong",
  description = "Please try again in a moment.",
  onRetry,
  retryLabel = "Try again",
  action,
  className,
  ...props
}: React.ComponentProps<"div"> & { title?: string; description?: React.ReactNode; onRetry?: () => void; retryLabel?: string; action?: React.ReactNode }) {
  return (
    <div role="alert" data-slot="error-card" className={cn("bg-card border-danger/30 flex flex-col items-start gap-3 rounded-xl border p-5 sm:flex-row sm:items-center", className)} {...props}>
      <span className="bg-danger-soft text-danger-text flex size-10 shrink-0 items-center justify-center rounded-xl">
        <AlertTriangle className="size-5" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        <div className="text-muted-foreground text-sm">{description}</div>
      </div>
      {onRetry ? (
        <Button variant="outline" onClick={onRetry} className="shrink-0">
          {retryLabel}
        </Button>
      ) : null}
      {action}
    </div>
  );
}

export { ErrorCard };
