"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Loader2, Pencil } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProfileNameAction } from "@/features/profile/actions";

import { Field, SettingsSection, StatusMessage } from "./settings-section";

export function PersonalInformation({ fullName, email }: { fullName: string | null; email: string }) {
  const [name, setName] = useState(fullName ?? "");
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(name);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const ids = { name: useId(), err: useId() };

  const startEdit = () => {
    setDraft(name);
    setFieldError(null);
    setStatus(null);
    setEditing(true);
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setFieldError(null);
    startTransition(async () => {
      let r: Awaited<ReturnType<typeof updateProfileNameAction>>;
      try {
        r = await updateProfileNameAction({ fullName: draft });
      } catch {
        r = { ok: false, message: "We couldn't update your name. Please try again." };
      }
      inFlight.current = false;
      if (r.ok) {
        setName(r.profile.full_name ?? draft.trim());
        setEditing(false);
        setStatus({ kind: "success", text: "Name updated successfully." });
      } else if (r.fieldErrors?.fullName) {
        setFieldError(r.fieldErrors.fullName);
      } else {
        setStatus({ kind: "error", text: r.message ?? "We couldn't update your name. Please try again." });
      }
    });
  };

  return (
    <SettingsSection
      title="Personal Information"
      description="Your name is shown on the dashboard and in the header."
      action={
        !editing && (
          <Button type="button" variant="outline" size="sm" onClick={startEdit} aria-label="Edit full name">
            <Pencil aria-hidden /> Edit
          </Button>
        )
      }
    >
      {editing ? (
        <form onSubmit={save} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor={ids.name}>Full Name</Label>
            <Input
              id={ids.name}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              autoComplete="name"
              maxLength={100}
              required
              autoFocus
              aria-invalid={!!fieldError}
              aria-describedby={fieldError ? ids.err : undefined}
              disabled={pending}
              className="max-w-md"
            />
            {fieldError && (
              <p id={ids.err} role="alert" className="text-destructive text-sm">
                {fieldError}
              </p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" aria-hidden />}
              {pending ? "Saving..." : "Save Changes"}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
              Cancel
            </Button>
          </div>
          {status?.kind === "error" && <StatusMessage kind="error">{status.text}</StatusMessage>}
        </form>
      ) : (
        <dl className="space-y-3">
          <Field label="Full Name">{name || <span className="text-muted-foreground font-normal">Not set</span>}</Field>
          <Field label="Email">
            <span className="break-all">{email}</span>
            <p className="text-muted-foreground mt-0.5 text-xs font-normal">Email changes are not available yet.</p>
          </Field>
          {status && <StatusMessage kind={status.kind}>{status.text}</StatusMessage>}
        </dl>
      )}
    </SettingsSection>
  );
}
