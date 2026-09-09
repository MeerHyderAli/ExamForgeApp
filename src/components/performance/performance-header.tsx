import { Badge } from "@/components/ui/badge";
import type { AcademicProfile } from "@/types";

export function PerformanceHeader({ academic }: { academic: AcademicProfile | null }) {
  return (
    <header className="space-y-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Performance</h1>
        <p className="text-muted-foreground mt-1">Track your quiz performance, identify weak areas and focus your study time.</p>
      </div>
      <p className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        {academic?.semester ? <Badge variant="secondary">Semester {academic.semester.number}</Badge> : null}
        <span>Based on your current semester activity.</span>
      </p>
    </header>
  );
}
