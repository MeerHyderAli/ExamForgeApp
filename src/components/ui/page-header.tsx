import * as React from "react";

import { cn } from "@/lib/utils";

/** Consistent page heading block: eyebrow, title, description, actions. */
function PageHeader({ title, description, eyebrow, actions, children, className, ...props }: React.ComponentProps<"header"> & { title: React.ReactNode; description?: React.ReactNode; eyebrow?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header data-slot="page-header" className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)} {...props}>
      <div className="min-w-0 space-y-1.5">
        {eyebrow ? <p className="text-primary text-xs font-semibold tracking-wide uppercase">{eyebrow}</p> : null}
        <h1 className="text-page-title">{title}</h1>
        {description ? <p className="text-muted-foreground max-w-2xl text-[15px]">{description}</p> : null}
        {children}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

export { PageHeader };
