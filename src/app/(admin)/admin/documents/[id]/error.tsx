"use client";

import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function AdminDocumentDetailError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="space-y-4">
      <Alert variant="destructive">
        <AlertCircle aria-hidden />
        <AlertTitle>Unable to load this document.</AlertTitle>
        <AlertDescription>Something went wrong while loading the document.</AlertDescription>
      </Alert>
      <Button variant="outline" onClick={reset}>
        Try Again
      </Button>
    </div>
  );
}
