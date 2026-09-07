import { AlertCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { firstName } from "@/lib/format";
import type { AcademicProfile } from "@/types";

/**
 * Greeting + academic context line. `academic` is null when the joined
 * scheme/branch/semester rows could not be loaded — the greeting still
 * renders and a subtle notice replaces the context line.
 */
export function WelcomeHeader({
  fullName,
  academic,
}: {
  fullName: string | null;
  academic: AcademicProfile | null;
}) {
  const name = firstName(fullName);

  return (
    <header className="space-y-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          Welcome back{name ? `, ${name}` : ""}
        </h1>
        <p className="text-muted-foreground mt-1">Ready to continue your exam preparation?</p>
      </div>

      {academic ? (
        <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {academic.branch ? (
            <span className="text-foreground font-medium">{academic.branch.name}</span>
          ) : null}
          {academic.semester ? (
            <>
              <span aria-hidden="true">·</span>
              <span>Semester {academic.semester.number}</span>
            </>
          ) : null}
          {academic.scheme ? (
            <>
              <span aria-hidden="true">·</span>
              <Badge variant="secondary">{academic.scheme.name}</Badge>
            </>
          ) : null}
        </p>
      ) : (
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <AlertCircle className="size-4" aria-hidden="true" />
          Your academic details couldn&apos;t be loaded right now.
        </p>
      )}
    </header>
  );
}
