import Link from "next/link";
import { ArrowRight, GraduationCap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { buildSubjectHubHref } from "@/features/subjects/resource-summary";
import type { SubjectWithModules } from "@/types";

export function SubjectHubLinks({ subjects }: { subjects: SubjectWithModules[] }) {
  const active = subjects.filter((subject) => subject.is_active).slice(0, 8);
  if (active.length === 0) return null;

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="bg-primary-soft text-primary flex size-10 shrink-0 items-center justify-center rounded-lg">
            <GraduationCap className="size-5" aria-hidden />
          </span>
          <div className="space-y-1">
            <h2 className="font-medium">Subject resource hubs</h2>
            <p className="text-muted-foreground text-sm">Open a subject to see its Student Corner resources, PYQs, Important Questions, Answers, Exam Prep and Study Plan links in one place.</p>
          </div>
        </div>
        <ul className="grid gap-2 md:grid-cols-2" aria-label="Your subjects">
          {active.map((subject) => (
            <li key={subject.id}>
              <Button asChild variant="outline" className="h-auto w-full justify-between gap-3 p-3 text-left">
                <Link href={buildSubjectHubHref(subject.id)}>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{subject.name}</span>
                    <span className="text-muted-foreground block text-xs">
                      {subject.code ? `${subject.code} · ` : ""}{subject.modules.length} {subject.modules.length === 1 ? "module" : "modules"}
                    </span>
                  </span>
                  <ArrowRight className="size-4 shrink-0" aria-hidden />
                </Link>
              </Button>
            </li>
          ))}
        </ul>
        {subjects.length > active.length ? <Badge variant="secondary">Showing first {active.length} subjects</Badge> : null}
      </CardContent>
    </Card>
  );
}
