import type { ReactNode } from "react";
import Link from "next/link";
import { FileQuestion, FilterX } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { PYQ_EXAM_SESSIONS, examSessionLabel } from "@/features/pyqs/schemas";
import { PYQ_PAGE_SIZE, pyqHref, pyqSessionLabel, type PyqFacetCount, type PyqLibraryState } from "@/features/pyqs/core";
import type { StudentPyqFile } from "@/types";

import { PyqFileActions } from "./pyq-file-actions";

function bytes(size: number): string {
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / 1024 / 1024).toFixed(1)} MB`;
}

type FilterPatch = Partial<Omit<PyqLibraryState["filters"], "page">> & { page?: number | null };

function hrefFrom(state: PyqLibraryState, patch: FilterPatch) {
  return pyqHref({ ...state.filters, ...patch, page: patch.page ?? null });
}

function countFor(items: PyqFacetCount[], value: string | number | null | undefined): number | null {
  if (value == null || value === "") return null;
  return items.find((item) => item.value === String(value))?.count ?? null;
}

function CountPill({ href, label, count, active = false }: { href: string; label: string; count: number; active?: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "true" : undefined}
      className={`focus-visible:ring-ring/50 inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs transition-colors outline-none focus-visible:ring-[3px] ${
        active ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-accent"
      }`}
    >
      <span>{label}</span>
      <span className={active ? "text-primary-foreground/80" : "text-muted-foreground"}>{count}</span>
    </Link>
  );
}

function PaginationLink({ href, children }: { href: string | null; children: ReactNode }) {
  if (!href) {
    return (
      <Button variant="outline" size="sm" disabled aria-disabled>
        {children}
      </Button>
    );
  }
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={href}>{children}</Link>
    </Button>
  );
}

function EmptyState({ state }: { state: PyqLibraryState }) {
  if (!state.emptyState) return null;
  return (
    <Card variant="soft">
      <CardContent className="flex flex-col gap-4 p-6 sm:flex-row sm:items-start">
        <span className="bg-muted flex size-11 shrink-0 items-center justify-center rounded-xl" aria-hidden>
          <FilterX className="size-5" />
        </span>
        <div className="space-y-2">
          <h3 className="font-medium">{state.emptyState.title}</h3>
          <p className="text-muted-foreground text-sm">{state.emptyState.description}</p>
          <ul className="text-muted-foreground list-disc space-y-1 pl-5 text-sm">
            {state.emptyState.suggestions.map((item) => <li key={item}>{item}</li>)}
          </ul>
          <Button asChild variant="outline" size="sm"><Link href={pyqHref({ branchId: state.filters.branchId })}>Clear extra filters</Link></Button>
        </div>
      </CardContent>
    </Card>
  );
}

function PaperCard({ file, state }: { file: StudentPyqFile; state: PyqLibraryState }) {
  const title = file.title ?? file.subject_code ?? file.original_filename;
  const subtitle = file.subject_name ?? (file.subject_code ? "Unclassified question paper" : "Unclassified Question Paper");
  const sameSubject = file.subject_id ? hrefFrom(state, { subjectId: file.subject_id, semesterId: file.semester_id, schemeId: file.scheme_id, selectedPaperId: null, page: null }) : null;
  const sameSemester = file.semester_id ? hrefFrom(state, { semesterId: file.semester_id, schemeId: file.scheme_id, subjectId: null, selectedPaperId: null, page: null }) : null;
  const sameSession = hrefFrom(state, { branchId: file.branch_id, examYear: file.exam_year, examSession: file.exam_session, selectedPaperId: null, page: null });
  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex items-start gap-3">
          <span className="bg-muted rounded-lg p-2"><FileQuestion aria-hidden /></span>
          <div className="min-w-0 space-y-1">
            <h3 className="font-medium">{title}</h3>
            <p className="text-muted-foreground text-sm">{subtitle}</p>
            <div className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <span>{file.branch_code} · {pyqSessionLabel(file.exam_session)} {file.exam_year}</span>
              {file.scheme_name ? <span>{file.scheme_name}</span> : null}
              {file.semester_number ? <span>Semester {file.semester_number}</span> : null}
              <span>PDF · {bytes(file.file_size)}</span>
            </div>
          </div>
        </div>
        {file.description ? <p className="text-muted-foreground text-sm">{file.description}</p> : null}
        <div className="flex flex-wrap gap-2 text-xs">
          {sameSubject ? <Button asChild size="sm" variant="outline"><Link href={sameSubject}>Same subject</Link></Button> : null}
          {sameSemester ? <Button asChild size="sm" variant="outline"><Link href={sameSemester}>Same semester</Link></Button> : null}
          <Button asChild size="sm" variant="outline"><Link href={sameSession}>Same session</Link></Button>
          <Button asChild size="sm" variant="ghost"><Link href={hrefFrom(state, { selectedPaperId: file.id })}>Details & related</Link></Button>
        </div>
        <PyqFileActions fileId={file.id} label={title} />
      </CardContent>
    </Card>
  );
}

function SelectedPaper({ state }: { state: PyqLibraryState }) {
  const file = state.selectedFile;
  if (!file) return null;
  const title = file.title ?? file.subject_code ?? file.original_filename;
  return (
    <Card variant="gradient">
      <CardHeader>
        <CardTitle>Selected question paper</CardTitle>
        <CardDescription>{title} · {file.branch_code} · {pyqSessionLabel(file.exam_session)} {file.exam_year}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <PaperCard file={file} state={state} />
        <div className="space-y-3">
          <h3 className="font-medium">Related papers</h3>
          {state.relatedFiles.length === 0 ? (
            <p className="text-muted-foreground text-sm">No related published papers were found yet.</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {state.relatedFiles.map((related) => (
                <Link key={related.id} href={hrefFrom(state, { selectedPaperId: related.id, branchId: related.branch_id, examYear: related.exam_year, examSession: related.exam_session })} className="hover:bg-accent rounded-lg border p-3 text-sm transition-colors">
                  <span className="font-medium">{related.title ?? related.subject_code ?? related.original_filename}</span>
                  <span className="text-muted-foreground mt-1 block text-xs">{related.subject_name ?? "Unclassified"} · {pyqSessionLabel(related.exam_session)} {related.exam_year}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function PyqLibrary({ state }: { state: PyqLibraryState }) {
  const currentYear = state.filters.examYear ?? "";
  const pages = Math.max(1, Math.ceil(state.fileTotal / PYQ_PAGE_SIZE));
  const branchCount = countFor(state.counts.branches, state.filters.branchId);
  const yearCount = countFor(state.counts.years, state.filters.examYear);
  const sessionCount = countFor(state.counts.sessions, state.filters.examSession);

  return (
    <div className="space-y-8">
      <section aria-label="PYQ counts" className="grid gap-3 md:grid-cols-3">
        <Card variant="soft"><CardContent className="p-4"><p className="text-muted-foreground text-xs">Selected branch</p><p className="font-medium">{state.branches.find((b) => b.id === state.filters.branchId)?.code ?? "Branch"} — {branchCount ?? state.fileTotal} papers</p></CardContent></Card>
        <Card variant="soft"><CardContent className="p-4"><p className="text-muted-foreground text-xs">Selected year</p><p className="font-medium">{state.filters.examYear ? `${state.filters.examYear} — ${yearCount ?? state.fileTotal} papers` : "All years"}</p></CardContent></Card>
        <Card variant="soft"><CardContent className="p-4"><p className="text-muted-foreground text-xs">Selected session</p><p className="font-medium">{state.filters.examSession ? `${pyqSessionLabel(state.filters.examSession)} — ${sessionCount ?? state.fileTotal} papers` : "All sessions"}</p></CardContent></Card>
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Find question papers</CardTitle>
          <CardDescription>Branch, year and session are primary filters. Scheme, semester and subject only narrow classified papers; unclassified papers stay discoverable when those optional filters are clear.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form action="/pyqs" className="grid gap-4 md:grid-cols-3 lg:grid-cols-6">
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium" htmlFor="branch">Branch</label>
              <select id="branch" name="branch" defaultValue={state.filters.branchId ?? ""} className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm">
                {state.branches.map((b) => {
                  const count = countFor(state.counts.branches, b.id);
                  return <option key={b.id} value={b.id}>{b.code} — {b.name}{count != null ? ` (${count})` : ""}</option>;
                })}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="year">Exam Year</label>
              <input id="year" name="year" type="number" min={2000} max={2100} defaultValue={currentYear} placeholder="Any" className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="session">Exam Session</label>
              <select id="session" name="session" defaultValue={state.filters.examSession ?? ""} className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm">
                <option value="">Any</option>
                {PYQ_EXAM_SESSIONS.map((s) => {
                  const count = countFor(state.counts.sessions, s);
                  return <option key={s} value={s}>{examSessionLabel(s)}{count != null ? ` (${count})` : ""}</option>;
                })}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="scheme">Scheme</label>
              <select id="scheme" name="scheme" defaultValue={state.filters.schemeId ?? ""} className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm">
                <option value="">Any</option>
                {state.schemeOptions.map((s) => {
                  const count = countFor(state.counts.schemes, s.id);
                  return <option key={s.id} value={s.id}>{s.name}{count != null ? ` (${count})` : ""}</option>;
                })}
              </select>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium" htmlFor="semester">Semester</label>
              <select id="semester" name="semester" defaultValue={state.filters.semesterId ?? ""} className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm">
                <option value="">Any</option>
                {state.semesterOptions.map((s) => {
                  const count = countFor(state.counts.semesters, s.id);
                  return <option key={s.id} value={s.id}>Sem {s.number}{s.scheme_name ? ` · ${s.scheme_name}` : ""}{count != null ? ` (${count})` : ""}</option>;
                })}
              </select>
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium" htmlFor="subject">Subject</label>
              <select id="subject" name="subject" defaultValue={state.filters.subjectId ?? ""} className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm" disabled={state.subjectOptions.length === 0}>
                <option value="">Any</option>
                {state.subjectOptions.map((s) => {
                  const count = countFor(state.counts.subjects, s.id);
                  return <option key={s.id} value={s.id}>{s.code ? `${s.code} — ` : ""}{s.name}{count != null ? ` (${count})` : ""}</option>;
                })}
              </select>
            </div>
            <div className="space-y-2 md:col-span-2">
              <label className="text-sm font-medium" htmlFor="code">Subject code</label>
              <input id="code" name="code" defaultValue={state.filters.subjectCode ?? ""} placeholder="BCS501" className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm" />
            </div>
            <div className="flex items-end gap-2 md:col-span-2">
              <Button type="submit">Apply filters</Button>
              <Button asChild variant="outline"><Link href="/pyqs">Reset</Link></Button>
            </div>
          </form>

          <div className="space-y-3">
            {state.counts.years.length > 0 ? <div className="flex flex-wrap gap-2"><span className="text-muted-foreground py-1 text-xs font-medium">Years</span>{state.counts.years.slice(0, 10).map((c) => <CountPill key={c.value} label={c.label} count={c.count} href={hrefFrom(state, { examYear: Number(c.value), page: null, selectedPaperId: null })} active={state.filters.examYear === Number(c.value)} />)}</div> : null}
            {state.counts.sessions.length > 0 ? <div className="flex flex-wrap gap-2"><span className="text-muted-foreground py-1 text-xs font-medium">Sessions</span>{state.counts.sessions.map((c) => <CountPill key={c.value} label={c.label} count={c.count} href={hrefFrom(state, { examSession: c.value, page: null, selectedPaperId: null })} active={state.filters.examSession === c.value} />)}</div> : null}
          </div>
        </CardContent>
      </Card>

      <SelectedPaper state={state} />

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Collections</h2>
          <p className="text-muted-foreground text-sm">{state.collectionTotal} matching</p>
        </div>
        {state.collections.length === 0 ? <p className="text-muted-foreground rounded-lg border p-4 text-sm">No published PYQ collections match these filters.</p> : null}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {state.collections.map((c) => (
            <Card key={c.id} interactive>
              <CardContent className="space-y-3 p-5">
                <div className="flex items-start gap-3">
                  <span className="bg-primary-soft text-primary rounded-lg p-2"><FileQuestion aria-hidden /></span>
                  <div className="min-w-0">
                    <h3 className="font-medium">{c.title}</h3>
                    <p className="text-muted-foreground text-sm">{c.branch_code} · {pyqSessionLabel(c.exam_session)} {c.exam_year}</p>
                  </div>
                </div>
                <Badge variant="secondary">{c.file_count} question papers</Badge>
                <Button asChild variant="outline" size="sm"><Link href={hrefFrom(state, { collectionId: c.id, page: null, selectedPaperId: null })}>View papers</Link></Button>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-xl font-semibold">Question papers</h2>
          <p className="text-muted-foreground text-sm">{state.fileTotal} matching</p>
        </div>
        <EmptyState state={state} />
        <div className="grid gap-4 lg:grid-cols-2">
          {state.files.map((file) => <PaperCard key={file.id} file={file} state={state} />)}
        </div>
        {pages > 1 ? (
          <nav aria-label="PYQ pagination" className="flex flex-wrap items-center justify-center gap-2">
            <PaginationLink href={state.filters.page > 1 ? hrefFrom(state, { page: Math.max(1, state.filters.page - 1), selectedPaperId: null }) : null}>
              Previous
            </PaginationLink>
            <span className="text-muted-foreground text-sm">Page {state.filters.page} of {pages}</span>
            <PaginationLink href={state.filters.page < pages ? hrefFrom(state, { page: Math.min(pages, state.filters.page + 1), selectedPaperId: null }) : null}>
              Next
            </PaginationLink>
          </nav>
        ) : null}
      </section>
    </div>
  );
}
