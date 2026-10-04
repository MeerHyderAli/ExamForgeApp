import Link from "next/link";
import { ArrowRight, BookOpen, FileQuestion, GraduationCap, HelpCircle, Library, Search, SearchX, Star } from "lucide-react";

import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { searchFiltersToQuery } from "@/features/search/filters";
import { SEARCH_QUERY_MAX_LENGTH, SEARCH_QUERY_MIN_LENGTH } from "@/features/search/normalize";
import {
  SEARCH_RESULT_TYPE_LABELS,
  SEARCH_TYPE_LABELS,
  type AcademicSearchFilterType,
  type AcademicSearchResult,
  type AcademicSearchResultType,
  type AcademicSearchState,
  type SearchModuleOption,
  type SearchSubjectOption,
} from "@/features/search/types";
import { formatDate } from "@/lib/format";
import { examPrepHref, subjectHubHref } from "@/lib/navigation/academic-context";
import { cn } from "@/lib/utils";
import { DOCUMENT_TYPE_SHORT_LABELS } from "@/types/document";
import { PYQ_EXAM_SESSION_LABELS, PYQ_EXAM_SESSIONS } from "@/types/pyq";

const TYPE_OPTIONS: AcademicSearchFilterType[] = ["all", "subject", "note", "pyq", "important-question", "answer"];

const TYPE_META: Record<AcademicSearchResultType, { icon: typeof Search; variant: BadgeVariant }> = {
  subject: { icon: GraduationCap, variant: "new" },
  note: { icon: BookOpen, variant: "secondary" },
  pyq: { icon: FileQuestion, variant: "warning" },
  "important-question": { icon: Star, variant: "danger" },
  answer: { icon: Library, variant: "discovery" },
};

function TypeBadge({ type }: { type: AcademicSearchResultType }) {
  const meta = TYPE_META[type];
  const Icon = meta.icon;
  return (
    <Badge variant={meta.variant}>
      <Icon aria-hidden />
      {SEARCH_RESULT_TYPE_LABELS[type]}
    </Badge>
  );
}

function selectedContext(state: AcademicSearchState): { subject: SearchSubjectOption | null; activeModule: SearchModuleOption | null } {
  const subject = state.filters.subjectId ? (state.subjectOptions.find((item) => item.id === state.filters.subjectId) ?? null) : null;
  const activeModule = subject && state.filters.moduleId ? (subject.modules.find((item) => item.id === state.filters.moduleId) ?? null) : null;
  return { subject, activeModule };
}

function contextLabel(subject: SearchSubjectOption | null, activeModule: SearchModuleOption | null): string | null {
  if (!subject) return null;
  const subjectName = subject.code ? `${subject.code} · ${subject.name}` : subject.name;
  return activeModule ? `${subjectName} · Module ${activeModule.number}` : subjectName;
}

function activeFilterLabels(state: AcademicSearchState): string[] {
  const { filters } = state;
  const { subject, activeModule } = selectedContext(state);
  const labels: string[] = [];
  if (filters.q) labels.push(`query “${filters.q}”`);
  if (filters.type !== "all") labels.push(SEARCH_TYPE_LABELS[filters.type]);
  const context = contextLabel(subject, activeModule);
  if (context) labels.push(context);
  if (filters.examYear) labels.push(`year ${filters.examYear}`);
  if (filters.examSession) labels.push(PYQ_EXAM_SESSION_LABELS[filters.examSession]);
  return labels;
}

function ContextBadges({ result }: { result: AcademicSearchResult }) {
  const exam = result.examYear && result.examSession ? `${PYQ_EXAM_SESSION_LABELS[result.examSession]} ${result.examYear}` : result.examYear ? String(result.examYear) : null;
  return (
    <div className="flex flex-wrap gap-1.5">
      <TypeBadge type={result.type} />
      {result.documentType ? <Badge variant="outline">{DOCUMENT_TYPE_SHORT_LABELS[result.documentType]}</Badge> : null}
      {result.resourceAccess === "PREMIUM" ? (
        <Badge variant="premium">
          <span aria-hidden>✦</span> Plus
        </Badge>
      ) : null}
      {result.subjectName ? <Badge variant="outline">{result.subjectCode ? `${result.subjectCode} · ${result.subjectName}` : result.subjectName}</Badge> : null}
      {result.moduleNumber ? <Badge variant="outline">Module {result.moduleNumber}</Badge> : null}
      {result.semesterNumber ? <Badge variant="muted">Semester {result.semesterNumber}</Badge> : null}
      {exam ? <Badge variant="info">{exam}</Badge> : null}
    </div>
  );
}

function ResultCard({ result }: { result: AcademicSearchResult }) {
  const viewSubjectHref = result.subjectId && result.type !== "subject" ? subjectHubHref(result.subjectId, result.moduleId) : null;
  const prepareHref = result.subjectId ? examPrepHref(result.subjectId, result.moduleId) : null;

  return (
    <Card interactive className="h-full">
      <CardContent className="flex h-full flex-col gap-4 p-5">
        <div className="space-y-3">
          <ContextBadges result={result} />
          <div className="space-y-1">
            <h2 className="text-lg leading-snug font-semibold">{result.title}</h2>
            {result.description ? <p className="text-muted-foreground line-clamp-3 text-sm">{result.description}</p> : null}
            {result.resourceAccess === "PREMIUM" ? <p className="text-muted-foreground text-xs">Plus resource — opening follows your current subscription access.</p> : null}
          </div>
        </div>
        <dl className="text-muted-foreground mt-auto flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {result.branchName ? (
            <div className="flex gap-1">
              <dt>Branch:</dt>
              <dd>{result.branchName}</dd>
            </div>
          ) : null}
          {result.moduleName ? (
            <div className="flex gap-1">
              <dt>Module:</dt>
              <dd>{result.moduleName}</dd>
            </div>
          ) : null}
          {result.createdAt ? (
            <div className="flex gap-1">
              <dt>Added:</dt>
              <dd>
                <time dateTime={result.createdAt}>{formatDate(result.createdAt)}</time>
              </dd>
            </div>
          ) : null}
        </dl>
        <div className="flex flex-col gap-2">
          <Button asChild className="w-full justify-between">
            <Link href={result.href} aria-label={`Open ${SEARCH_RESULT_TYPE_LABELS[result.type]} result: ${result.title}`}>
              Open result
              <ArrowRight className="size-4" aria-hidden />
            </Link>
          </Button>
          {viewSubjectHref || prepareHref ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {viewSubjectHref ? (
                <Button asChild variant="outline" size="sm">
                  <Link href={viewSubjectHref}>View subject</Link>
                </Button>
              ) : null}
              {prepareHref ? (
                <Button asChild variant="ghost" size="sm">
                  <Link href={prepareHref}>Prepare for subject</Link>
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}

function SearchForm({ state }: { state: AcademicSearchState }) {
  const filters = state.filters;
  const selectedModules = state.filters.subjectId ? state.moduleOptions : [];
  const moduleDisabled = !state.filters.subjectId || selectedModules.length === 0;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Search academic content</CardTitle>
      </CardHeader>
      <CardContent>
        <form action="/search" className="grid gap-4 lg:grid-cols-6" role="search">
          <div className="space-y-1.5 lg:col-span-3">
            <Label htmlFor="academic-search-q">Search query</Label>
            <Input
              id="academic-search-q"
              name="q"
              type="search"
              icon={<Search />}
              defaultValue={filters.q}
              minLength={SEARCH_QUERY_MIN_LENGTH}
              maxLength={SEARCH_QUERY_MAX_LENGTH}
              placeholder="Search subjects, notes, PYQs, questions or answers…"
              aria-describedby="academic-search-help"
              className="h-11"
            />
            <p id="academic-search-help" className="text-muted-foreground text-xs">
              Deterministic metadata/text matching only. Queries must be {SEARCH_QUERY_MIN_LENGTH}–{SEARCH_QUERY_MAX_LENGTH} normalized characters.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="academic-search-type">Resource type</Label>
            <select id="academic-search-type" name="type" defaultValue={filters.type} className="border-input bg-card h-11 w-full rounded-lg border px-3.5 py-2 text-sm dark:bg-input/20">
              {TYPE_OPTIONS.map((type) => (
                <option key={type} value={type}>
                  {SEARCH_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="academic-search-subject">Subject</Label>
            <select id="academic-search-subject" name="subject" defaultValue={filters.subjectId ?? ""} aria-describedby="academic-search-subject-help" className="border-input bg-card h-11 w-full rounded-lg border px-3.5 py-2 text-sm dark:bg-input/20">
              <option value="">All current-semester subjects</option>
              {state.subjectOptions.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.code ? `${subject.code} · ${subject.name}` : subject.name}
                </option>
              ))}
            </select>
            <p id="academic-search-subject-help" className="text-muted-foreground text-xs">
              Subject ids are validated against your profile before search is applied.
            </p>
          </div>

          <div className="space-y-1.5 lg:col-span-2">
            <Label htmlFor="academic-search-module">Module</Label>
            <select id="academic-search-module" name="module" defaultValue={filters.moduleId ?? ""} disabled={moduleDisabled} aria-describedby="academic-search-module-help" className="border-input bg-card h-11 w-full rounded-lg border px-3.5 py-2 text-sm disabled:opacity-60 dark:bg-input/20">
              <option value="">{filters.subjectId ? "All modules in subject" : "Choose a subject for module scope"}</option>
              {selectedModules.map((module) => (
                <option key={module.id} value={module.id}>
                  Module {module.number} · {module.name}
                </option>
              ))}
            </select>
            <p id="academic-search-module-help" className="text-muted-foreground text-xs">
              Choose a subject before choosing a module. Stale or cross-subject module params are discarded.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="academic-search-year">PYQ year</Label>
            <Input id="academic-search-year" name="year" type="number" min={2000} max={2100} defaultValue={filters.examYear ?? ""} placeholder="Any" aria-describedby="academic-search-pyq-help" className="h-11" />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="academic-search-session">PYQ session</Label>
            <select id="academic-search-session" name="session" defaultValue={filters.examSession ?? ""} aria-describedby="academic-search-pyq-help" className="border-input bg-card h-11 w-full rounded-lg border px-3.5 py-2 text-sm dark:bg-input/20">
              <option value="">Any</option>
              {PYQ_EXAM_SESSIONS.map((session) => (
                <option key={session} value={session}>
                  {PYQ_EXAM_SESSION_LABELS[session]}
                </option>
              ))}
            </select>
            <p id="academic-search-pyq-help" className="text-muted-foreground text-xs">
              PYQ-only filters are ignored when a non-PYQ resource type is selected.
            </p>
          </div>

          <div className="flex flex-wrap items-end gap-2 lg:col-span-2">
            <Button type="submit">Search</Button>
            <Button asChild variant="outline">
              <Link href="/search">Clear filters</Link>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function SearchContextSummary({ state }: { state: AcademicSearchState }) {
  const { subject, activeModule } = selectedContext(state);
  if (!subject) return null;
  const clearModule = `/search${searchFiltersToQuery(state.filters, { moduleId: null, page: 1 })}`;
  const clearSubject = `/search${searchFiltersToQuery(state.filters, { subjectId: null, moduleId: null, page: 1 })}`;
  const subjectName = subject.code ? `${subject.code} · ${subject.name}` : subject.name;
  return (
    <Card variant="soft" aria-labelledby="academic-search-context-heading">
      <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <p id="academic-search-context-heading" className="text-sm font-medium">
            Searching within validated subject context
          </p>
          <div className="flex flex-wrap gap-2">
            <Badge variant="outline">{subjectName}</Badge>
            {activeModule ? <Badge variant="outline">Module {activeModule.number} · {activeModule.name}</Badge> : null}
          </div>
          <p className="text-muted-foreground text-sm">This context came from your authorised academic profile, not from untrusted query text.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={subjectHubHref(subject.id, activeModule?.id ?? null)}>View subject</Link>
          </Button>
          {activeModule ? (
            <Button asChild variant="ghost" size="sm">
              <Link href={clearModule}>Clear module</Link>
            </Button>
          ) : null}
          <Button asChild variant="ghost" size="sm">
            <Link href={clearSubject}>Clear subject</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function StatusActions({ state }: { state: AcademicSearchState }) {
  const { filters } = state;
  const { subject, activeModule } = selectedContext(state);
  const clearFiltersHref = `/search${searchFiltersToQuery(filters, { type: "all", subjectId: null, moduleId: null, examYear: null, examSession: null, page: 1 })}`;
  const removePyqFiltersHref = `/search${searchFiltersToQuery(filters, { examYear: null, examSession: null, page: 1 })}`;
  const clearModuleHref = `/search${searchFiltersToQuery(filters, { moduleId: null, page: 1 })}`;
  const noResults = state.kind === "results" && state.results.length === 0;
  const actions: Array<{ label: string; href: string; variant?: "default" | "outline" | "ghost" }> = [];

  if (state.kind === "no-query") {
    actions.push({ label: "Browse your subjects", href: "/my-semester", variant: "outline" });
    if (subject) actions.push({ label: "Browse subject hub", href: subjectHubHref(subject.id, activeModule?.id ?? null), variant: "ghost" });
  } else if (noResults || state.kind === "invalid-filter" || state.kind === "invalid-query") {
    if (state.kind !== "invalid-query") actions.push({ label: filters.q ? "Clear filters" : "Reset search", href: clearFiltersHref, variant: "outline" });
    if (subject) actions.push({ label: "Browse subject hub", href: subjectHubHref(subject.id, activeModule?.id ?? null), variant: "ghost" });
    if (activeModule) actions.push({ label: "Search subject only", href: clearModuleHref, variant: "ghost" });
    if (filters.type === "pyq" || filters.examYear || filters.examSession) {
      if (filters.examYear || filters.examSession) actions.push({ label: "Remove year/session", href: removePyqFiltersHref, variant: "ghost" });
      actions.push({ label: "Browse PYQs", href: "/pyqs", variant: "ghost" });
    }
    actions.push({ label: "Browse your subjects", href: "/my-semester", variant: "ghost" });
  } else if (state.kind === "error") {
    actions.push({ label: "Try a fresh search", href: "/search", variant: "outline" });
  }

  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 pt-2">
      {actions.map((action) => (
        <Button key={`${action.label}:${action.href}`} asChild variant={action.variant ?? "default"} size="sm">
          <Link href={action.href}>{action.label}</Link>
        </Button>
      ))}
    </div>
  );
}

function StatusCard({ state }: { state: AcademicSearchState }) {
  if (state.kind === "results" && state.results.length > 0) return null;
  const icon = state.kind === "no-query" ? HelpCircle : SearchX;
  const Icon = icon;
  const title = state.kind === "error" ? "Search unavailable" : state.kind === "invalid-query" ? "Search query needs adjustment" : state.kind === "invalid-filter" ? "No results for those filters" : state.kind === "no-query" ? "Start with a search" : "No results";
  const filters = activeFilterLabels(state);
  return (
    <Card variant={state.kind === "error" ? "default" : "soft"}>
      <CardContent className="flex flex-col gap-3 p-6 sm:flex-row sm:items-start">
        <span className="bg-muted flex size-11 shrink-0 items-center justify-center rounded-xl" aria-hidden>
          <Icon className="size-5" />
        </span>
        <div className="space-y-2">
          <h2 className="font-medium">{title}</h2>
          <p className="text-muted-foreground text-sm">{state.message}</p>
          {state.kind === "no-query" ? <p className="text-muted-foreground text-sm">You can search subject names, visible notes/resources, PYQ metadata, important questions and your saved answers for your current semester.</p> : null}
          {filters.length > 0 && state.kind !== "no-query" ? (
            <p className="text-muted-foreground text-sm">
              Active filters: <span className="font-medium text-foreground">{filters.join(" · ")}</span>
            </p>
          ) : null}
          <StatusActions state={state} />
        </div>
      </CardContent>
    </Card>
  );
}

function Pagination({ state }: { state: AcademicSearchState }) {
  if (state.results.length === 0 && !state.pageInfo.hasMore) return null;
  const prev = state.pageInfo.page > 1 ? `/search${searchFiltersToQuery(state.filters, { page: state.pageInfo.page - 1 })}` : null;
  const next = state.pageInfo.hasMore ? `/search${searchFiltersToQuery(state.filters, { page: state.pageInfo.page + 1 })}` : null;
  return (
    <nav aria-label="Search pagination" className="flex flex-wrap items-center justify-between gap-3">
      <Button asChild={!!prev} variant="outline" size="sm" disabled={!prev} aria-disabled={!prev}>
        {prev ? <Link href={prev}>Previous</Link> : <span>Previous</span>}
      </Button>
      <p className="text-muted-foreground text-sm">Page {state.pageInfo.page}</p>
      <Button asChild={!!next} variant="outline" size="sm" disabled={!next} aria-disabled={!next}>
        {next ? <Link href={next}>Next</Link> : <span>Next</span>}
      </Button>
    </nav>
  );
}

export function AcademicSearchPage({ state }: { state: AcademicSearchState }) {
  const first = state.results.length === 0 ? 0 : (state.pageInfo.page - 1) * state.pageInfo.pageSize + 1;
  const last = first === 0 ? 0 : first + state.results.length - 1;
  return (
    <div className="page-container space-y-8">
      <header className="space-y-4">
        <div className="flex items-start gap-4">
          <span className="bg-primary-soft text-primary flex size-12 shrink-0 items-center justify-center rounded-xl">
            <Search aria-hidden />
          </span>
          <div className="space-y-2">
            <p className="text-muted-foreground text-sm">Academic discovery</p>
            <h1 className="text-page-title">Search</h1>
            <p className="text-muted-foreground max-w-2xl">
              Search your current-semester subjects, visible resources, PYQs, important questions and your own answers. Results link back to the existing ExamForge pages.
            </p>
          </div>
        </div>
      </header>

      <SearchContextSummary state={state} />
      <SearchForm state={state} />
      <StatusCard state={state} />

      {state.results.length > 0 ? (
        <section aria-labelledby="academic-search-results-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="academic-search-results-heading" className="text-section-title">Results</h2>
            <p className="text-muted-foreground text-sm" role="status" aria-live="polite">
              Showing {first}–{last} of {state.pageInfo.windowCount} bounded-window {state.pageInfo.windowCount === 1 ? "match" : "matches"}
            </p>
          </div>
          <ul className={cn("grid gap-4", state.results.length === 1 ? "md:grid-cols-1" : "md:grid-cols-2 xl:grid-cols-3")}>
            {state.results.map((result) => (
              <li key={`${result.type}:${result.id}`}>
                <ResultCard result={result} />
              </li>
            ))}
          </ul>
          <Pagination state={state} />
        </section>
      ) : null}
    </div>
  );
}
