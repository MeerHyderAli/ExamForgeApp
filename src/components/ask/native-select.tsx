import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * Styled native <select>. Native pickers are the most reliable choice on
 * mobile (OS-level sheet, no focus trapping, large touch targets) and are
 * fully keyboard/screen-reader accessible without extra wiring.
 */
export function NativeSelect({
  id,
  value,
  onChange,
  options,
  placeholder,
  disabled,
  className,
  allowEmpty,
  ...rest
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  placeholder: string;
  disabled?: boolean;
  className?: string;
  /** Make the placeholder a real, selectable option (e.g. "All subjects"). */
  allowEmpty?: boolean;
} & Omit<React.ComponentProps<"select">, "onChange" | "value" | "id">) {
  return (
    <div className="relative">
      <select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        className={cn(
          "border-input bg-card h-11 w-full appearance-none rounded-lg border py-2 pr-10 pl-3.5 text-sm transition-[border-color,box-shadow] duration-150 dark:bg-input/20",
          "hover:border-ring/50 focus-visible:border-ring focus-visible:ring-ring/40 outline-none focus-visible:ring-[3px]",
          "disabled:cursor-not-allowed disabled:opacity-60",
          !value && !allowEmpty && "text-muted-foreground",
          className
        )}
        {...rest}
      >
        <option value="" disabled={!allowEmpty}>
          {placeholder}
        </option>
        {options.map((o) => (
          <option key={o.value} value={o.value} className="text-foreground">
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown
        aria-hidden
        className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2"
      />
    </div>
  );
}
