import * as React from "react";
import type { LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

/** Friendly empty state: icon tile, headline, explanation and a CTA slot. */
function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  tone = "primary",
  className,
  ...props
}: React.ComponentProps<"div"> & {
  icon: LucideIcon;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  tone?: "primary" | "discovery" | "success" | "warning" | "muted";
}) {
  const tile = {
    primary: "bg-primary-soft text-primary",
    discovery: "bg-discovery-soft text-discovery",
    success: "bg-success-soft text-success-text",
    warning: "bg-warning-soft text-warning-text",
    muted: "bg-muted text-muted-foreground",
  }[tone];
  return (
    <div data-slot="empty-state" className={cn("bg-card flex flex-col items-center rounded-xl border border-dashed px-6 py-10 text-center", className)} {...props}>
      <span className={cn("mb-4 flex size-14 items-center justify-center rounded-2xl", tile)}>
        <Icon className="size-7" aria-hidden="true" />
      </span>
      <h3 className="text-base font-semibold">{title}</h3>
      {description ? <div className="text-muted-foreground mx-auto mt-1.5 max-w-md text-sm">{description}</div> : null}
      {action ? <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export { EmptyState };
