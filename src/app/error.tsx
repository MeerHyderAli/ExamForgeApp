"use client";

import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * App-level error boundary.
 *
 * Surfaces two distinct, user-friendly states:
 * 1. Supabase environment variables are missing (common in a fresh clone).
 * 2. Any other unexpected runtime error.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  // NEXT_PUBLIC_ values are inlined at build time, so this reliably tells
  // us whether the app was built without Supabase configuration.
  const missingSupabaseConfig =
    typeof process.env.NEXT_PUBLIC_SUPABASE_URL === "undefined";

  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="w-full max-w-md space-y-5">
        <div className="flex justify-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-destructive/10">
            <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
          </span>
        </div>

        <Alert variant="destructive">
          <AlertTitle>
            {missingSupabaseConfig
              ? "Supabase is not configured"
              : "Something went wrong"}
          </AlertTitle>
          <AlertDescription>
            {missingSupabaseConfig
              ? "This application needs Supabase environment variables to provide authentication. Copy .env.example to .env.local, add your project's URL and anon key, then restart the dev server."
              : "An unexpected error occurred. Please try again — if it keeps happening, refresh the page."}
          </AlertDescription>
        </Alert>

        <div className="flex justify-center">
          <Button variant="outline" onClick={reset}>
            Try again
          </Button>
        </div>

        {error.digest ? (
          <p className="text-center text-xs text-muted-foreground">
            Reference: {error.digest}
          </p>
        ) : null}
      </div>
    </main>
  );
}
