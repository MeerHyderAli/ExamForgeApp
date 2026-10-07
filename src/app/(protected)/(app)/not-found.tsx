import Link from "next/link";
import { FileQuestion } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

/**
 * "Not available" boundary for authenticated app routes.
 *
 * Deliberately distinct from the failure boundary: a missing, archived,
 * unpublished or out-of-scope record is a normal outcome, not a server error,
 * and retrying will not help. It never reveals whether the record exists for
 * somebody else — only that it is not available to this student.
 */
export default function AppNotFound() {
  return (
    <div className="page-container space-y-4">
      <Alert>
        <FileQuestion aria-hidden />
        <AlertTitle>This page isn&apos;t available</AlertTitle>
        <AlertDescription>
          The page or item you opened no longer exists, is no longer published, or isn&apos;t part of your current semester. Try finding it again from your dashboard or search.
        </AlertDescription>
      </Alert>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline">
          <Link href="/dashboard">Back to dashboard</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href="/search">Search</Link>
        </Button>
      </div>
    </div>
  );
}
