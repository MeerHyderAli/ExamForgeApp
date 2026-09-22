import type { Metadata } from "next";

import { PyqAdminManager } from "@/components/admin/pyqs/pyq-admin-manager";
import { requireAdmin } from "@/features/admin/guards";
import { listBranches, listSchemes } from "@/lib/data/academic";
import { loadAdminPyqCoverageInsight } from "@/features/pyqs/analytics-server";
import { getPyqCollectionById, listPyqCollectionsForAdmin, listPyqExtractionJobsForAdmin, listPyqFilesForAdmin, listPyqQuestionsForAdmin } from "@/lib/data/pyqs";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "PYQ Manager" };

export default async function AdminPyqsPage({ searchParams }: PageProps<"/admin/pyqs">) {
  await requireAdmin();
  const db = await createClient();
  const params = await searchParams;

  const [branches, schemes, collections, analytics] = await Promise.all([
    listBranches(db).catch(() => []),
    listSchemes(db).catch(() => []),
    listPyqCollectionsForAdmin(db).catch(() => []),
    loadAdminPyqCoverageInsight(db).catch(() => null),
  ]);

  const selectedId = typeof params.collection === "string" ? params.collection : collections[0]?.id;
  const selectedCollection = selectedId ? await getPyqCollectionById(db, selectedId).catch(() => null) : null;
  const files = selectedCollection ? await listPyqFilesForAdmin(db, selectedCollection.id).catch(() => []) : [];
  const fileIds = files.map((file) => file.id);
  const [semesters, subjects, extractionJobs, extractedQuestions] = selectedCollection
    ? await Promise.all([
        db.from("semesters").select("*").eq("branch_id", selectedCollection.branch_id).order("number").then((r) => r.data ?? []),
        db.from("subjects").select("*").eq("branch_id", selectedCollection.branch_id).order("code", { nullsFirst: false }).order("name").then((r) => r.data ?? []),
        listPyqExtractionJobsForAdmin(db, fileIds).catch(() => []),
        listPyqQuestionsForAdmin(db, fileIds).catch(() => []),
      ])
    : [[], [], [], []];

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-page-title">PYQ Manager</h1>
        <p className="text-muted-foreground">Dedicated Previous Year Question Paper collections, separate from Notes/Resources.</p>
      </header>

      <PyqAdminManager
        branches={branches}
        schemes={schemes}
        semesters={semesters}
        subjects={subjects}
        collections={collections}
        selectedCollection={selectedCollection}
        files={files}
        extractionJobs={extractionJobs}
        extractedQuestions={extractedQuestions}
        analytics={analytics}
      />
    </div>
  );
}
