import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Chip / pill for subjects, modules, filters and scopes. Selected state is
 * conveyed by colour + weight + a check icon + `aria-current`/`aria-pressed`,
 * never colour alone. Render as a link (`asChild` + <Link>) or a button.
 */
function Chip({
  className,
  selected = false,
  asChild = false,
  size = "md",
  children,
  ...props
}: React.ComponentProps<"button"> & { selected?: boolean; asChild?: boolean; size?: "sm" | "md" }) {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp
      data-slot="chip"
      data-selected={selected || undefined}
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border font-medium whitespace-nowrap transition-[background-color,border-color,color,transform,box-shadow] duration-150 ease-out outline-none select-none",
        "focus-visible:ring-ring/50 focus-visible:ring-[3px] active:scale-[0.97] motion-reduce:active:scale-100 disabled:pointer-events-none disabled:opacity-50",
        size === "sm" ? "h-7 px-2.5 text-xs" : "h-8 px-3 text-sm",
        selected ? "border-primary bg-primary text-primary-foreground elevation-1" : "bg-card text-foreground hover:bg-accent hover:border-ring/40 dark:bg-input/20",
        className
      )}
      {...(asChild ? {} : { type: "button" as const, "aria-pressed": props["aria-pressed"] ?? selected })}
      {...props}
    >
      {asChild ? (
        children
      ) : (
        <>
          {selected ? <Check className="size-3.5" aria-hidden="true" /> : null}
          {children}
        </>
      )}
    </Comp>
  );
}

export { Chip };
