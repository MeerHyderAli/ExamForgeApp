"use client";

import { useId, useRef, useState, useTransition } from "react";
import { KeyRound, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password";
import { changePasswordAction } from "@/features/profile/actions";
import type { SettingsFieldErrors } from "@/features/profile/schemas";

import { SettingsSection, StatusMessage } from "./settings-section";

const FIELDS = [
  { key: "currentPassword", label: "Current Password", autoComplete: "current-password" },
  { key: "newPassword", label: "New Password", autoComplete: "new-password" },
  { key: "confirmNewPassword", label: "Confirm New Password", autoComplete: "new-password" },
] as const;

export function SecuritySettings() {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ currentPassword: "", newPassword: "", confirmNewPassword: "" });
  const [fieldErrors, setFieldErrors] = useState<SettingsFieldErrors>({});
  const [status, setStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const baseId = useId();

  const reset = () => {
    setValues({ currentPassword: "", newPassword: "", confirmNewPassword: "" });
    setFieldErrors({});
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setFieldErrors({});
    setStatus(null);
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof changePasswordAction>>;
      try {
        r = await changePasswordAction(values);
      } catch {
        r = { ok: false, message: "Unable to update password. Please try again." };
      }
      inFlight.current = false;
      if (r.ok) {
        reset();
        setOpen(false);
        setStatus({ kind: "success", text: "Password updated successfully." });
      } else {
        if (r.fieldErrors) setFieldErrors(r.fieldErrors);
        if (r.message) setStatus({ kind: "error", text: r.message });
      }
    });
  };

  return (
    <SettingsSection
      title="Security"
      description="Change the password you use to sign in."
      action={
        !open && (
          <Button type="button" variant="outline" size="sm" onClick={() => { reset(); setStatus(null); setOpen(true); }}>
            <KeyRound aria-hidden /> Change Password
          </Button>
        )
      }
    >
      {open ? (
        <form onSubmit={submit} noValidate className="max-w-md space-y-4">
          {FIELDS.map((f) => {
            const id = `${baseId}-${f.key}`;
            const err = fieldErrors[f.key];
            return (
              <div key={f.key} className="space-y-1.5">
                <Label htmlFor={id}>{f.label}</Label>
                <PasswordInput
                  id={id}
                  name={f.key}
                  value={values[f.key]}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                  autoComplete={f.autoComplete}
                  required
                  disabled={pending}
                  aria-invalid={!!err}
                  aria-describedby={err ? `${id}-err` : f.key === "newPassword" ? `${id}-hint` : undefined}
                />
                {f.key === "newPassword" && !err && (
                  <p id={`${id}-hint`} className="text-muted-foreground text-xs">
                    At least 8 characters.
                  </p>
                )}
                {err && (
                  <p id={`${id}-err`} role="alert" className="text-destructive text-sm">
                    {err}
                  </p>
                )}
              </div>
            );
          })}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {pending ? "Updating password..." : "Update Password"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => { reset(); setOpen(false); }} disabled={pending}>
              Cancel
            </Button>
          </div>
          {status?.kind === "error" && <StatusMessage kind="error">{status.text}</StatusMessage>}
        </form>
      ) : (
        <div className="space-y-2">
          <p className="text-muted-foreground text-sm">You&apos;ll be asked for your current password to confirm it&apos;s you.</p>
          {status && <StatusMessage kind={status.kind}>{status.text}</StatusMessage>}
        </div>
      )}
    </SettingsSection>
  );
}
