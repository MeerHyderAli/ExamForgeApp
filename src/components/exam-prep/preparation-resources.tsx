import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { StudentResourceCard } from "@/components/student-corner/student-resource-card";
import { Button } from "@/components/ui/button";
import { EXAM_PREP_RESOURCES_PER_GROUP } from "@/features/exam-prep/constants";
import { studentCornerHref } from "@/features/exam-prep/links";
import type {
  ExamPrepResources,
  ExamPrepSelection,
} from "@/features/exam-prep/types";
import type { AcademicNames } from "@/features/student-corner/filters";
import type { StudentSafeDocument } from "@/types/document";

/**
 * B. Study materials — reuses the Student Corner card (View/Download go
 * through the existing presigning server action). Groups: for the
 * selection, the rest of the subject (module view only), and semester-wide
 * "general" resources, clearly labelled and never duplicated across groups.
 */
export function PreparationResources({
  resources,
  selection,
  names,
}: {
  resources: ExamPrepResources;
  selection: ExamPrepSelection;
  names: AcademicNames;
}) {
  const subjectId = selection.subject?.id ?? null;
  const moduleId = selection.module?.id ?? null;
  const allHref = studentCornerHref(subjectId, moduleId);
  const total =
    resources.scoped.length +
    resources.subjectWide.length +
    resources.general.length;
  return (
    <section
      aria-labelledby="exam-prep-resources-heading"
      data-exam-prep-section="resources"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2
            id="exam-prep-resources-heading"
            className="text-section-title"
          >
            Study materials
          </h2>
          <p className="text-muted-foreground text-sm">
            Syllabus, previous year papers and important-question sheets
            published for your semester.
            {resources.available &&
            !resources.truncated &&
            resources.pyqCount > 0
              ? ` ${resources.pyqCount} previous year ${resources.pyqCount === 1 ? "paper" : "papers"} available.`
              : ""}
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href={allHref}>
            Explore Student Corner
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
      {!resources.available ? (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          Study materials couldn&apos;t be loaded right now. The rest of the
          workspace is still available.
        </p>
      ) : total === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed p-4 text-sm">
          No resources are available for your semester yet.
        </p>
      ) : (
        <>
          <Group
            title={
              moduleId
                ? `For ${selection.module!.name}`
                : subjectId
                  ? `For ${selection.subject!.name}`
                  : "Subject resources"
            }
            docs={resources.scoped}
            names={names}
            emptyText={
              moduleId
                ? "No resources are available for this module yet."
                : subjectId
                  ? "No resources are available for this subject yet."
                  : null
            }
            moreHref={allHref}
          />
          {moduleId && resources.subjectWide.length > 0 ? (
            <Group
              title={`Elsewhere in ${selection.subject!.name}`}
              docs={resources.subjectWide}
              names={names}
              emptyText={null}
              moreHref={studentCornerHref(subjectId)}
            />
          ) : null}
          {resources.general.length > 0 ? (
            <Group
              title="General (semester-wide)"
              docs={resources.general}
              names={names}
              emptyText={null}
              moreHref={studentCornerHref()}
            />
          ) : null}
        </>
      )}
    </section>
  );
}

function Group({
  title,
  docs,
  names,
  emptyText,
  moreHref,
}: {
  title: string;
  docs: readonly StudentSafeDocument[];
  names: AcademicNames;
  emptyText: string | null;
  moreHref: string;
}) {
  if (docs.length === 0 && !emptyText) return null;
  const shown = docs.slice(0, EXAM_PREP_RESOURCES_PER_GROUP);
  return (
    <div className="space-y-2" data-resource-group={title}>
      <h3 className="text-sm font-medium">{title}</h3>
      {docs.length === 0 ? (
        <p className="text-muted-foreground bg-muted/40 rounded-xl border border-dashed p-4 text-sm">
          {emptyText}
        </p>
      ) : (
        <>
          <ul className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:thin] xl:mx-0 xl:grid xl:grid-cols-3 xl:overflow-visible xl:px-0 xl:pb-0" aria-label={`${title} resources`}>
            {shown.map((d) => (
              <li key={d.id} className="w-[min(85vw,20rem)] shrink-0 snap-start xl:w-auto">
                <StudentResourceCard doc={d} names={names} />
              </li>
            ))}
          </ul>
          {docs.length > shown.length ? (
            <p className="text-sm">
              <Link
                href={moreHref}
                className="text-primary underline-offset-4 hover:underline"
              >
                See all {docs.length} in Student Corner
              </Link>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
