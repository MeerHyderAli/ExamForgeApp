"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password";
import { Skeleton } from "@/components/ui/skeleton";

import { createClient } from "@/lib/supabase/client";

import { resetPassword, type AuthFormState } from "./actions";
import type { FieldErrors } from "./schemas";

const INITIAL_STATE: AuthFormState = null;

type ResetPhase =
  | { status: "validating" }
  | { status: "invalid" }
  | { status: "ready" };

export function ResetPasswordForm() {
  const router = useRouter();
  const [phase, setPhase] = useState<ResetPhase>({ status: "validating" });
  const [state, formAction, pending] = useActionState(
    resetPassword,
    INITIAL_STATE
  );

  // The reset link carries a one-time `code` parameter. Exchange it for a
  // recovery session (browser client); if that fails the link is invalid or
  // expired and the form is never shown.
  useEffect(() => {
    let cancelled = false;

    async function validateLink() {
      const code = new URLSearchParams(window.location.search).get("code");
      if (!code) {
        if (!cancelled) setPhase({ status: "invalid" });
        return;
      }

      const supabase = createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!cancelled) {
        setPhase(error ? { status: "invalid" } : { status: "ready" });
      }
    }

    void validateLink();
    return () => {
      cancelled = true;
    };
  }, []);

  // After a successful reset, all sessions are invalidated — send the user
  // to the login page.
  useEffect(() => {
    if (state?.ok && state.kind === "password-reset") {
      router.push("/auth/login");
    }
  }, [state, router]);

  const fieldErrors: FieldErrors =
    state && !state.ok ? state.fieldErrors ?? {} : {};

  return (
    <Card>
      <CardHeader>
        <CardTitle>Choose a new password</CardTitle>
        <CardDescription>
          Your password will be updated across all your devices.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {phase.status === "validating" ? (
          <div className="space-y-4" aria-label="Checking your reset link">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-9 w-full" />
          </div>
        ) : null}

        {phase.status === "invalid" ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>Link is not valid</AlertTitle>
            <AlertDescription>
              This password reset link is missing, invalid, or has already
              been used. Please request a new one.
            </AlertDescription>
          </Alert>
        ) : null}

        {phase.status === "ready" && state && !state.ok && state.message ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>Reset failed</AlertTitle>
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        ) : null}

        {phase.status === "ready" ? (
          <form action={formAction} className="space-y-4" noValidate>
            <div className="space-y-2">
              <Label htmlFor="newPassword">New password</Label>
              <PasswordInput
                id="newPassword"
                name="newPassword"
                autoComplete="new-password"
                required
                minLength={8}
                disabled={pending}
                aria-invalid={
                  fieldErrors.newPassword ? true : undefined
                }
                aria-describedby={
                  fieldErrors.newPassword
                    ? "newPassword-error"
                    : undefined
                }
              />
              {fieldErrors.newPassword ? (
                <p
                  id="newPassword-error"
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {fieldErrors.newPassword}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmNewPassword">
                Confirm new password
              </Label>
              <PasswordInput
                id="confirmNewPassword"
                name="confirmNewPassword"
                autoComplete="new-password"
                required
                minLength={8}
                disabled={pending}
                aria-invalid={
                  fieldErrors.confirmNewPassword ? true : undefined
                }
                aria-describedby={
                  fieldErrors.confirmNewPassword
                    ? "confirmNewPassword-error"
                    : undefined
                }
              />
              {fieldErrors.confirmNewPassword ? (
                <p
                  id="confirmNewPassword-error"
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {fieldErrors.confirmNewPassword}
                </p>
              ) : null}
            </div>

            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Updating…" : "Update password"}
            </Button>
          </form>
        ) : null}
      </CardContent>
      <CardFooter>
        {phase.status === "invalid" ? (
          <p className="w-full text-center text-sm text-muted-foreground">
            <Link
              href="/auth/forgot-password"
              className="font-medium text-foreground hover:underline"
            >
              Request a new reset link
            </Link>
          </p>
        ) : (
          <p className="w-full text-center text-sm text-muted-foreground">
            <Link
              href="/auth/login"
              className="text-muted-foreground hover:underline"
            >
              Back to log in
            </Link>
          </p>
        )}
      </CardFooter>
    </Card>
  );
}
