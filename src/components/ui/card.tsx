import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const cardVariants = cva("bg-card text-card-foreground flex flex-col gap-6 rounded-xl border py-6 transition-[box-shadow,transform,border-color] duration-200 ease-out", {
  variants: {
    variant: {
      default: "elevation-1",
      elevated: "elevation-2 border-transparent",
      soft: "bg-muted/60 border-transparent shadow-none",
      gradient: "surface-gradient elevation-1",
      outline: "shadow-none",
    },
    interactive: {
      true: "hover-lift focus-within:ring-ring/40 focus-within:ring-[3px]",
    },
  },
  defaultVariants: { variant: "default" },
});

function Card({ className, variant, interactive, ...props }: React.ComponentProps<"div"> & VariantProps<typeof cardVariants>) {
  return <div data-slot="card" data-variant={variant ?? "default"} className={cn(cardVariants({ variant, interactive }), className)} {...props} />;
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn("@container/card-header grid auto-rows-min grid-rows-[auto_auto] items-start gap-1.5 px-6 has-data-[slot=card-action]:grid-cols-[1fr_auto] [.border-b]:pb-6", className)}
      {...props}
    />
  );
}

/** Tinted header band (gradient header variant). */
function CardBanner({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-banner" className={cn("surface-gradient -mt-6 rounded-t-xl border-b px-6 py-4", className)} {...props} />;
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-title" className={cn("leading-snug font-semibold", className)} {...props} />;
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-description" className={cn("text-muted-foreground text-sm", className)} {...props} />;
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-action" className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)} {...props} />;
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-content" className={cn("px-6", className)} {...props} />;
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return <div data-slot="card-footer" className={cn("flex items-center px-6 [.border-t]:pt-6", className)} {...props} />;
}

export { Card, CardHeader, CardBanner, CardFooter, CardTitle, CardAction, CardDescription, CardContent, cardVariants };
