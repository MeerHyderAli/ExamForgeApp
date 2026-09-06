"use client";

import { useActionState, useEffect } from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password";

import { signup, type AuthFormState } from "./actions";
import type { FieldErrors } from "./schemas";

const INITIAL_STATE: AuthFormState = null;

export function SignupForm() {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(signup, INITIAL_STATE);

  // When the project has email confirmation disabled, a session is issued
  // immediately — take the user straight to the dashboard.
  useEffect(() => {
    if (state?.ok && state.kind === "authenticated") {
      router.push(state.redirectTo);
    }
  }, [state, router]);

  const fieldErrors: FieldErrors =
    state && !state.ok ? state.fieldErrors ?? {} : {};
  const confirmationEmail =
    state?.ok && state.kind === "email-confirmation" ? state.email : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your account</CardTitle>
        <CardDescription>
          Start preparing for VTU exams with AI-powered answers and quizzes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {confirmationEmail ? (
          <Alert className="mb-4">
            <AlertTitle>Check your email</AlertTitle>
            <AlertDescription>
              We sent a confirmation link to <strong>{confirmationEmail}</strong>.
              Confirm your address, then log in to continue.
            </AlertDescription>
          </Alert>
        ) : null}

        {state && !state.ok && state.message ? (
          <Alert variant="destructive" className="mb-4">
            <AlertTitle>Sign up failed</AlertTitle>
            <AlertDescription>{state.message}</AlertDescription>
          </Alert>
        ) : null}

        <form action={formAction} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor="fullName">Full name</Label>
            <Input
              id="fullName"
              name="fullName"
              autoComplete="name"
              placeholder="Your full name"
              required
              minLength={2}
              disabled={pending}
              aria-invalid={fieldErrors.fullName ? true : undefined}
              aria-describedby={
                fieldErrors.fullName ? "fullName-error" : undefined
              }
            />
            {fieldErrors.fullName ? (
              <p id="fullName-error" role="alert" className="text-sm text-destructive">
                {fieldErrors.fullName}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@vtu.example"
              required
              disabled={pending}
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={fieldErrors.email ? "email-error" : undefined}
            />
            {fieldErrors.email ? (
              <p id="email-error" role="alert" className="text-sm text-destructive">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="new-password"
              required
              minLength={8}
              disabled={pending}
              aria-invalid={fieldErrors.password ? true : undefined}
              aria-describedby={fieldErrors.password ? "password-error" : undefined}
            />
            {fieldErrors.password ? (
              <p id="password-error" role="alert" className="text-sm text-destructive">
                {fieldErrors.password}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Confirm password</Label>
            <PasswordInput
              id="confirmPassword"
              name="confirmPassword"
              autoComplete="new-password"
              required
              minLength={8}
              disabled={pending}
              aria-invalid={
                fieldErrors.confirmPassword ? true : undefined
              }
              aria-describedby={
                fieldErrors.confirmPassword
                  ? "confirmPassword-error"
                  : undefined
              }
            />
            {fieldErrors.confirmPassword ? (
              <p
                id="confirmPassword-error"
                role="alert"
                className="text-sm text-destructive"
              >
                {fieldErrors.confirmPassword}
              </p>
            ) : null}
          </div>

          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? "Creating account…" : "Create account"}
          </Button>
        </form>
      </CardContent>
      <CardFooter>
        <p className="w-full text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link
            href="/auth/login"
            className="font-medium text-foreground hover:underline"
          >
            Log in
          </Link>
        </p>
      </CardFooter>
    </Card>
  );
}
