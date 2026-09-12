import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

/**
 * Unified badge. Semantic variants consume design tokens only; feature code
 * maps its own domain state (readiness/performance/priority/…) onto one of
 * these — never onto raw palette colours.
 */
const badgeVariants = cva(
  "inline-flex items-center justify-center rounded-full border px-2.5 py-0.5 text-xs font-medium w-fit whitespace-nowrap shrink-0 [&>svg]:size-3 gap-1 [&>svg]:pointer-events-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] transition-[color,box-shadow,background-color] overflow-hidden",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground [a&]:hover:bg-primary/90",
        secondary: "border-transparent bg-secondary text-secondary-foreground [a&]:hover:bg-secondary/90",
        destructive: "border-transparent bg-danger text-danger-foreground [a&]:hover:bg-danger/90",
        outline: "text-foreground [a&]:hover:bg-accent [a&]:hover:text-accent-foreground",
        success: "border-success/30 bg-success-soft text-success-text",
        warning: "border-warning/40 bg-warning-soft text-warning-text",
        danger: "border-danger/30 bg-danger-soft text-danger-text",
        info: "border-info/30 bg-info-soft text-info-text",
        discovery: "border-discovery/30 bg-discovery-soft text-discovery",
        muted: "border-transparent bg-muted text-muted-foreground",
        ai: "border-transparent bg-gradient-to-r from-primary-soft to-discovery-soft text-primary",
        premium: "border-warning/40 bg-warning-soft text-warning-text",
        new: "border-transparent bg-primary-soft text-primary",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

function Badge({ className, variant, asChild = false, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants> & { asChild?: boolean }) {
  const Comp = asChild ? Slot : "span";

  return <Comp data-slot="badge" data-variant={variant ?? "default"} className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export type BadgeVariant = NonNullable<VariantProps<typeof badgeVariants>["variant"]>;

export { Badge, badgeVariants };
