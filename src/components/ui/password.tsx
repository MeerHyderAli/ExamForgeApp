"use client";

import * as React from "react";
import { Eye, EyeOff } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input, type InputProps } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type PasswordInputProps = InputProps & {
  /** Initial visibility of the password (default: hidden). */
  show?: boolean;
};

function PasswordInput({ className, show, ...props }: PasswordInputProps) {
  const [visible, setVisible] = React.useState(show ?? false);

  return (
    <div data-slot="password" className="relative">
      <Input
        type={visible ? "text" : "password"}
        className={cn("pr-11", className)}
        {...props}
      />
      <Button
        type="button"
        data-slot="password-toggle"
        data-state={visible ? "visible" : "hidden"}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        variant="ghost"
        disabled={props.disabled}
        onClick={() => setVisible((value) => !value)}
        className="absolute inset-y-0 end-0 size-9 rounded-none px-2 text-muted-foreground hover:bg-transparent hover:text-foreground disabled:hover:bg-transparent"
      >
        {visible ? (
          <Eye className="size-4" aria-hidden="true" />
        ) : (
          <EyeOff className="size-4" aria-hidden="true" />
        )}
      </Button>
    </div>
  );
}

export { PasswordInput };
