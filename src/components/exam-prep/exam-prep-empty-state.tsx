import Link from "next/link";
import { BookOpen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** No subjects in scope (should be impossible for an onboarded student). */
export function ExamPrepNoSubjects() {
  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 px-6 py-12 text-center">
        <span className="bg-muted flex size-12 items-center justify-center rounded-full">
          <BookOpen
            className="text-muted-foreground size-6"
            aria-hidden="true"
          />
        </span>
        <div className="space-y-1">
          <h2 className="text-lg font-medium">
            Your academic subjects are not available yet.
          </h2>
          <p className="text-muted-foreground text-sm">
            Check your scheme, branch and semester in your profile, or explore
            the resources published for your semester.
          </p>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild>
            <Link href="/profile">Check profile</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/student-corner">Explore Student Corner</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
