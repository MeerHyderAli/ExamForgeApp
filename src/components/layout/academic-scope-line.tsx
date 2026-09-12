import { AlertCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import type { AcademicProfile } from "@/types";

/** "2022 scheme · CSE · Semester 3" as badges, or an unavailable notice. Shared by every page header. */
export function AcademicScopeLine({ academic }: { academic: AcademicProfile | null }) {
  if (academic && (academic.scheme || academic.branch || academic.semester)) {
    return (
      <p className="flex flex-wrap items-center gap-1.5 text-sm">
        {academic.branch ? <Badge variant="secondary">{academic.branch.name}</Badge> : null}
        {academic.semester ? <Badge variant="outline">Semester {academic.semester.number}</Badge> : null}
        {academic.scheme ? <Badge variant="muted">{academic.scheme.name} scheme</Badge> : null}
      </p>
    );
  }
  return (
    <p className="text-muted-foreground flex items-center gap-2 text-sm">
      <AlertCircle className="size-4" aria-hidden="true" />
      Your academic details are unavailable right now.
    </p>
  );
}
