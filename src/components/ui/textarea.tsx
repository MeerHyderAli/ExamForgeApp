import * as React from "react";

import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "border-input placeholder:text-muted-foreground bg-card flex field-sizing-content min-h-20 w-full rounded-lg border px-3.5 py-2.5 text-base transition-[color,box-shadow,border-color] duration-150 outline-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/20",
        "hover:border-ring/50 focus-visible:border-ring focus-visible:ring-ring/40 focus-visible:ring-[3px]",
        "aria-invalid:border-danger aria-invalid:ring-danger/20 dark:aria-invalid:ring-danger/40",
        className
      )}
      {...props}
    />
  );
}

export { Textarea };
