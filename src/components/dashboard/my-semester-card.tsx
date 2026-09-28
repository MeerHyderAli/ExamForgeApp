import Link from "next/link";
import { ArrowRight, GraduationCap } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function MySemesterCard({
  branchName,
  semesterNumber,
  subjectCount,
}: {
  branchName: string | null;
  semesterNumber: number | null;
  subjectCount: number | null;
}) {
  const context = [semesterNumber ? `Semester ${semesterNumber}` : null, branchName].filter(Boolean).join(" · ");
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
            <GraduationCap className="size-5" aria-hidden />
          </span>
          <div className="space-y-1">
            <h2 className="font-medium">My Semester</h2>
            <p className="text-muted-foreground text-sm">
              {context || "Your current academic context"}{subjectCount !== null ? ` · ${subjectCount} ${subjectCount === 1 ? "subject" : "subjects"}` : ""}
            </p>
          </div>
        </div>
        <Button asChild variant="outline" className="shrink-0">
          <Link href="/my-semester">
            Open My Semester
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function MySemesterCardSkeleton() {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="bg-muted block size-10 shrink-0 rounded-lg" />
          <div className="space-y-2">
            <span className="bg-muted block h-5 w-28 rounded" />
            <span className="bg-muted block h-4 w-56 rounded" />
          </div>
        </div>
        <span className="bg-muted block h-9 w-40 rounded" />
      </CardContent>
    </Card>
  );
}
