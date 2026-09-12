"use client";

import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/** Load failure for the answer library / detail (message per Phase 9 brief). */
export default function AnswersError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="page-container max-w-4xl space-y-4">
      <Alert variant="destructive">
        <AlertCircle aria-hidden />
        <AlertTitle>Something went wrong</AlertTitle>
        <AlertDescription>We couldn&apos;t load your answers. Please try again.</AlertDescription>
      </Alert>
      <Button variant="outline" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
