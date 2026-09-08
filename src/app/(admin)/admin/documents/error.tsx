"use client";

import { AlertCircle } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

export default function AdminDocumentsError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="space-y-4">
      <Alert variant="destructive">
        <AlertCircle aria-hidden />
        <AlertTitle>Unable to load documents.</AlertTitle>
        <AlertDescription>Something went wrong while loading the document list.</AlertDescription>
      </Alert>
      <Button variant="outline" onClick={reset}>
        Try Again
      </Button>
    </div>
  );
}
