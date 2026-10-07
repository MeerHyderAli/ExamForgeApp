"use client";

import Link from "next/link";
import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * Failure boundary for every authenticated app route that does not declare a
 * more specific one. It keeps the app shell (sidebar, header, tab bar) mounted
 * so a single failing page never looks like the whole product is down, and it
 * shows only a generic message: no error text, stack, SQLSTATE, provider or
 * storage detail ever reaches the student. Nothing was changed by a failed
 * read, so retrying is always safe.
 */
export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page-container space-y-4">
      <Alert variant="destructive">
        <AlertCircle aria-hidden />
        <AlertTitle>We couldn&apos;t load this page</AlertTitle>
        <AlertDescription>
          Something went wrong while loading this page. Nothing was changed. Please try again, or go back to your dashboard.
        </AlertDescription>
      </Alert>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={reset}>
          Try again
        </Button>
        <Button asChild variant="ghost">
          <Link href="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
