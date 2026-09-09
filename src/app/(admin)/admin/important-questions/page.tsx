import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Sparkles, Plus } from "lucide-react";

import { ImportantQuestionFilters } from "@/components/admin/important-question-filters";
import { ImportantQuestionList } from "@/components/admin/important-question-list";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAdmin } from "@/features/admin/guards";
import { adminQuestionFiltersSchema, type AdminQuestionFilters } from "@/features/important-questions/schemas";
import { listModules } from "@/lib/data/academic";
import { getAdminImportantQuestionStats, listImportantQuestions } from "@/lib/data/important-questions";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Important Questions · Admin" };

export default async function AdminImportantQuestionsPage({ searchParams }: PageProps<"/admin/important-questions">) {
  await requireAdmin();
  const raw = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  const parsed = adminQuestionFiltersSchema.safeParse({
    scheme: first(raw.scheme),
    branch: first(raw.branch),
    semester: first(raw.semester),
    subject: first(raw.subject),
    module: first(raw.module),
    priority: first(raw.priority),
    status: first(raw.status),
    source: first(raw.source),
    run: first(raw.run),
    q: first(raw.q),
  });
  const f: AdminQuestionFilters = parsed.success ? parsed.data : {};

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Important Questions</h1>
          <p className="text-muted-foreground">Curate module-wise important questions per subject. Students only see published questions in their own scheme, branch and semester.</p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link href="/admin/important-questions/new">
              <Plus aria-hidden /> Add manually
            </Link>
          </Button>
          <Button asChild>
            <Link href="/admin/important-questions/generate">
              <Sparkles aria-hidden /> Generate with AI
            </Link>
          </Button>
        </div>
      </header>

      <Suspense fallback={<Skeleton className="h-20 w-full" />}>
        <Stats />
      </Suspense>

      <section aria-labelledby="iq-heading" className="space-y-4">
        <h2 id="iq-heading" className="text-lg font-semibold tracking-tight">
          All questions
        </h2>
        <ImportantQuestionFilters
          initial={{
            schemeId: f.scheme ?? "",
            branchId: f.branch ?? "",
            semesterId: f.semester ?? "",
            subjectId: f.subject ?? "",
            moduleId: f.module ?? "",
            priority: f.priority ?? "",
            status: f.status ?? "",
            source: f.source ?? "",
            q: f.q ?? "",
          }}
        />
        <Suspense key={JSON.stringify(f)} fallback={<Skeleton className="h-48 w-full" />}>
          <Results filters={f} />
        </Suspense>
      </section>
    </div>
  );
}

async function Stats() {
  const db = await createClient();
  const s = await getAdminImportantQuestionStats(db);
  const items = [
    ["Total", s.total],
    ["Draft", s.draft],
    ["Published", s.published],
    ["Archived", s.archived],
  ] as const;
  return (
    <div className="grid gap-3 sm:grid-cols-4">
      {items.map(([label, value]) => (
        <Card key={label}>
          <CardHeader className="pb-1">
            <CardDescription>{label}</CardDescription>
            <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
          </CardHeader>
          <CardContent />
        </Card>
      ))}
    </div>
  );
}

async function Results({ filters }: { filters: AdminQuestionFilters }) {
  const db = await createClient();
  const questions = await listImportantQuestions(db, {
    schemeId: filters.scheme,
    branchId: filters.branch,
    semesterId: filters.semester,
    subjectId: filters.subject,
    moduleId: filters.module,
    priority: filters.priority,
    publicationStatus: filters.status,
    sourceType: filters.source,
    generationRunId: filters.run,
    q: filters.q,
  });
  // Module options for the inline editor: one query per distinct subject on the page.
  const subjectIds = [...new Set(questions.map((q) => q.subject_id))];
  const modulesBySubject: Record<string, { id: string; number: number; name: string }[]> = {};
  await Promise.all(
    subjectIds.map(async (id) => {
      const mods = await listModules(db, { subjectId: id });
      modulesBySubject[id] = mods.map((m) => ({ id: m.id, number: m.number, name: m.name }));
    })
  );
  return (
    <>
      {filters.run && (
        <p className="text-muted-foreground text-sm">
          Showing questions from one generation run.{" "}
          <Link href={`/admin/important-questions/generate/${filters.run}`} className="text-foreground underline underline-offset-4">
            Open review page
          </Link>
        </p>
      )}
      <ImportantQuestionList questions={questions} modulesBySubject={modulesBySubject} />
    </>
  );
}
