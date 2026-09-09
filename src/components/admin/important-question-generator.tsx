"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { generateImportantQuestionsAction, loadGenerationSourcesAction } from "@/features/important-questions/actions";
import type { GenerationSources, SourceDocumentOption } from "@/features/important-questions/core";
import { GENERATION_STATUS_LABELS } from "@/types";

import { AcademicCascade, EMPTY_SELECTION, type AcademicSelection } from "./academic-cascade";

/**
 * Three-step AI generation wizard (Phase 11C):
 *   1. choose scope  2. choose AI-ready source documents  3. generate.
 * The result is always saved as DRAFT; the admin is sent to the review page.
 */
export function ImportantQuestionGenerator({ aiConfigured }: { aiConfigured: boolean }) {
  const router = useRouter();
  const [sel, setSel] = useState<AcademicSelection>(EMPTY_SELECTION);
  const [sources, setSources] = useState<GenerationSources | null>(null);
  const [syllabusIds, setSyllabusIds] = useState<Set<string>>(new Set());
  const [pyqIds, setPyqIds] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ id: string; message: string } | null>(null);
  const [loading, startLoading] = useTransition();
  const [generating, startGenerating] = useTransition();

  const scopeReady = !!(sel.schemeId && sel.branchId && sel.semesterId && sel.subjectId);

  const load = () => {
    setError(null);
    setDuplicate(null);
    setSources(null);
    startLoading(async () => {
      const r = await loadGenerationSourcesAction({ schemeId: sel.schemeId, branchId: sel.branchId, semesterId: sel.semesterId, subjectId: sel.subjectId });
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setSources(r.sources);
      // Pre-select everything that is ready; admins can untick.
      setSyllabusIds(new Set(r.sources.syllabus.filter((d) => d.ready).map((d) => d.id)));
      setPyqIds(new Set(r.sources.pyqs.filter((d) => d.ready).map((d) => d.id)));
    });
  };

  const generate = (force: boolean) => {
    setError(null);
    setDuplicate(null);
    startGenerating(async () => {
      const r = await generateImportantQuestionsAction({
        schemeId: sel.schemeId,
        branchId: sel.branchId,
        semesterId: sel.semesterId,
        subjectId: sel.subjectId,
        syllabusDocumentIds: [...syllabusIds],
        pyqDocumentIds: [...pyqIds],
        force,
      });
      if (r.ok) {
        router.push(`/admin/important-questions/generate/${r.outcome.generationId}`);
        return;
      }
      if (r.code === "identical_generation_exists" && "existingGenerationId" in r) {
        setDuplicate({ id: r.existingGenerationId, message: r.message });
        return;
      }
      setError(r.fieldErrors ? Object.values(r.fieldErrors)[0] ?? r.message : r.message);
    });
  };

  const busy = loading || generating;
  const canGenerate = aiConfigured && !!sources && !sources.activeGeneration && syllabusIds.size > 0 && pyqIds.size > 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Step 1 · Subject</CardTitle>
          <CardDescription>Choose the subject to analyse. Syllabus documents are semester-wide; question papers are subject-specific.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <AcademicCascade value={sel} onChange={(v) => { setSel(v); setSources(null); }} idPrefix="iq-gen" subject="required" disabled={busy} />
          <Button type="button" onClick={load} disabled={!scopeReady || busy}>
            {loading && <Loader2 className="animate-spin" aria-hidden />}
            {loading ? "Loading documents…" : "Load documents"}
          </Button>
        </CardContent>
      </Card>

      {sources && (
        <Card>
          <CardHeader>
            <CardTitle>Step 2 · Source documents</CardTitle>
            <CardDescription>
              {sources.subject.code ? `${sources.subject.code} · ` : ""}
              {sources.subject.name} · {sources.modules.length} module{sources.modules.length === 1 ? "" : "s"}. Only documents that are published, enabled for AI and successfully processed can be used.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            {sources.activeGeneration && (
              <p role="status" className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
                A generation for this subject is currently {GENERATION_STATUS_LABELS[sources.activeGeneration.status].toLowerCase()}. Wait for it to finish before starting another.
              </p>
            )}
            {sources.modules.length === 0 && (
              <p role="alert" className="text-destructive text-sm">
                This subject has no modules defined, so questions cannot be grouped. Add modules first.
              </p>
            )}
            <DocumentPicker title="Syllabus" empty="No published syllabus document found for this semester." docs={sources.syllabus} selected={syllabusIds} onChange={setSyllabusIds} disabled={busy} />
            <DocumentPicker title="Previous-year question papers" empty="No published question papers found for this subject." docs={sources.pyqs} selected={pyqIds} onChange={setPyqIds} disabled={busy} />
            {sources.recentGenerations.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Recent generations</h3>
                <ul className="divide-y rounded-lg border text-sm">
                  {sources.recentGenerations.map((g) => (
                    <li key={g.id} className="flex flex-wrap items-center justify-between gap-2 p-2">
                      <span>
                        {new Date(g.created_at).toLocaleString("en-IN")} · {GENERATION_STATUS_LABELS[g.status]}
                        {g.status === "completed" && ` · ${g.question_count} question${g.question_count === 1 ? "" : "s"}`}
                      </span>
                      {g.status === "completed" && (
                        <Link href={`/admin/important-questions/generate/${g.id}`} className="underline underline-offset-4">
                          Review
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {sources && (
        <Card>
          <CardHeader>
            <CardTitle>Step 3 · Generate</CardTitle>
            <CardDescription>Generated questions are saved as drafts for your review. Nothing is shown to students until you publish.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!aiConfigured && (
              <p role="alert" className="text-destructive text-sm">
                AI generation isn&apos;t configured yet. Add a provider key to enable it.
              </p>
            )}
            {generating && (
              <p role="status" className="text-muted-foreground flex items-center gap-2 text-sm">
                <Loader2 className="size-4 animate-spin" aria-hidden />
                Analyzing syllabus and previous-year question patterns... This can take up to a minute.
              </p>
            )}
            {duplicate && (
              <div role="status" className="space-y-3 rounded-lg border p-3 text-sm">
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden />
                  {duplicate.message}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/admin/important-questions/generate/${duplicate.id}`}>View existing</Link>
                  </Button>
                  <Button size="sm" onClick={() => generate(true)} disabled={busy}>
                    Generate again
                  </Button>
                </div>
              </div>
            )}
            {error && (
              <p role="alert" className="text-destructive text-sm">
                {error}
              </p>
            )}
            <Button type="button" onClick={() => generate(false)} disabled={!canGenerate || busy}>
              {generating ? <Loader2 className="animate-spin" aria-hidden /> : <Sparkles aria-hidden />}
              {generating ? "Generating…" : "Generate important questions"}
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function DocumentPicker({
  title,
  empty,
  docs,
  selected,
  onChange,
  disabled,
}: {
  title: string;
  empty: string;
  docs: SourceDocumentOption[];
  selected: Set<string>;
  onChange: (next: Set<string>) => void;
  disabled: boolean;
}) {
  const toggle = (id: string) => {
    const n = new Set(selected);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    onChange(n);
  };
  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-medium">
        {title} <span className="text-muted-foreground font-normal">({selected.size} selected)</span>
      </legend>
      {docs.length === 0 ? (
        <p className="text-muted-foreground text-sm">{empty}</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {docs.map((d) => (
            <li key={d.id}>
              <label className={`flex items-start gap-3 p-3 text-sm ${d.ready ? "cursor-pointer" : "opacity-70"}`}>
                <input type="checkbox" className="mt-0.5 size-4" checked={selected.has(d.id)} onChange={() => toggle(d.id)} disabled={!d.ready} />
                <span className="min-w-0 flex-1">
                  <span className="block font-medium">{d.title}</span>
                  <span className="text-muted-foreground block text-xs">
                    {[d.semesterWide ? "Semester-wide" : null, d.detail, d.characterCount !== null ? `${Intl.NumberFormat("en-IN").format(d.characterCount)} characters` : null, d.qualityScore !== null ? `quality ${d.qualityScore}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                  {!d.ready && <span className="text-destructive block text-xs">{d.notReadyReason ?? "Not ready for AI analysis"}</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </fieldset>
  );
}
