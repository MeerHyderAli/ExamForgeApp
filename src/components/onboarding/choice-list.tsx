"use client";

import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

export interface ChoiceOption {
  value: string;
  label: string;
  description?: string;
  badge?: string;
}

/**
 * Accessible single-select list rendered as large tappable cards. Built on
 * the shadcn/ui RadioGroup, so arrow keys / space work out of the box and
 * it stays usable on small screens (no dropdown to fight with).
 */
export function ChoiceList({
  name,
  ariaLabel,
  options,
  value,
  onChange,
  disabled,
  columns = 1,
}: {
  name: string;
  ariaLabel: string;
  options: ChoiceOption[];
  value: string | null;
  onChange: (value: string) => void;
  disabled?: boolean;
  columns?: 1 | 2;
}) {
  return (
    <RadioGroup
      name={name}
      aria-label={ariaLabel}
      value={value ?? ""}
      onValueChange={onChange}
      disabled={disabled}
      className={cn("gap-2", columns === 2 && "grid-cols-2")}
    >
      {options.map((opt) => {
        const id = `${name}-${opt.value}`;
        const selected = value === opt.value;
        return (
          <Label
            key={opt.value}
            htmlFor={id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 text-left font-normal transition-colors",
              "hover:bg-accent/60 has-[:focus-visible]:ring-ring/50 has-[:focus-visible]:ring-[3px]",
              selected && "border-primary bg-primary/5",
              disabled && "cursor-not-allowed opacity-60"
            )}
          >
            <RadioGroupItem id={id} value={opt.value} className="mt-0.5" />
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="flex items-center gap-2">
                <span className="truncate text-sm font-medium">{opt.label}</span>
                {opt.badge ? (
                  <Badge variant="secondary" className="shrink-0">
                    {opt.badge}
                  </Badge>
                ) : null}
              </span>
              {opt.description ? (
                <span className="text-xs text-muted-foreground">{opt.description}</span>
              ) : null}
            </span>
          </Label>
        );
      })}
    </RadioGroup>
  );
}
