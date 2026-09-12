import * as React from "react";

import { cn } from "@/lib/utils";

export type InputProps = React.ComponentProps<"input"> & {
  /** Optional leading icon (decorative). */
  icon?: React.ReactNode;
};

function Input({ className, type, icon, ...props }: InputProps) {
  const control = (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "file:text-foreground placeholder:text-muted-foreground selection:bg-primary selection:text-primary-foreground border-input bg-card flex h-10 w-full min-w-0 rounded-lg border px-3.5 py-2 text-base transition-[color,box-shadow,border-color] duration-150 outline-none file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm dark:bg-input/20",
        "hover:border-ring/50 focus-visible:border-ring focus-visible:ring-ring/40 focus-visible:ring-[3px]",
        "aria-invalid:border-danger aria-invalid:ring-danger/20 dark:aria-invalid:ring-danger/40",
        icon && "pl-10",
        className
      )}
      {...props}
    />
  );
  if (!icon) return control;
  return (
    <div className="relative">
      <span className="text-muted-foreground pointer-events-none absolute inset-y-0 left-3.5 flex items-center [&>svg]:size-4" aria-hidden="true">
        {icon}
      </span>
      {control}
    </div>
  );
}

/** Helper / error text under a field. Pair with `aria-describedby`. */
function FieldHint({ className, error = false, ...props }: React.ComponentProps<"p"> & { error?: boolean }) {
  return <p data-slot="field-hint" className={cn("text-xs", error ? "text-danger-text" : "text-muted-foreground", className)} {...props} />;
}

export { Input, FieldHint };
