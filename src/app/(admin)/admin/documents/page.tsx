import type { Metadata } from "next";
import { Suspense } from "react";

import { DocumentFilters } from "@/components/admin/document-filters";
import { DocumentList, DocumentListSkeleton } from "@/components/admin/document-list";
import { DocumentUploadForm } from "@/components/admin/document-upload-form";
import { StorageNotice } from "@/components/admin/storage-notice";
import { requireAdmin } from "@/features/admin/guards";
import { documentFiltersSchema, getMaxUploadBytes, IMAGE_MAX_BYTES } from "@/features/admin/schemas";
import { listDocuments } from "@/lib/data/documents";
import { getStorageStatus } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Documents · Admin" };

export default async function AdminDocumentsPage({ searchParams }: PageProps<"/admin/documents">) {
  await requireAdmin();
  const raw = await searchParams;
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
  const parsed = documentFiltersSchema.safeParse({
    scheme: first(raw.scheme),
    branch: first(raw.branch),
    semester: first(raw.semester),
    subject: first(raw.subject),
    type: first(raw.type),
    publication: first(raw.publication),
    processing: first(raw.processing),
  });
  const f = parsed.success ? parsed.data : {};
  const deletedTitle = first(raw.deleted);
  const storageCleanupFailed = first(raw.storage) === "failed";
  const storageStatus = getStorageStatus();
  const storageReady = storageStatus.state === "ready";
  const filtered = Object.values(f).some(Boolean);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-page-title">Documents</h1>
        <p className="text-muted-foreground">Upload and manage semester syllabi, previous-year question papers and important-questions material.</p>
      </header>

      <StorageNotice status={storageStatus} />

      {deletedTitle && (
        <p role="status" className={`rounded-lg border p-3 text-sm ${storageCleanupFailed ? "border-warning/40 bg-warning-soft" : "border-success/40 bg-success-soft"}`}>
          Deleted “{deletedTitle.slice(0, 120)}”.
          {storageCleanupFailed && " Its stored file could not be removed and will be cleaned up separately."}
        </p>
      )}

      <section id="upload" aria-label="Upload document">
        <DocumentUploadForm pdfMaxBytes={getMaxUploadBytes()} imageMaxBytes={IMAGE_MAX_BYTES} storageReady={storageReady} />
      </section>

      <section aria-labelledby="documents-heading" className="space-y-4">
        <h2 id="documents-heading" className="text-section-title">
          Uploaded documents
        </h2>
        <DocumentFilters
          initial={{
            schemeId: f.scheme ?? "",
            branchId: f.branch ?? "",
            semesterId: f.semester ?? "",
            subjectId: f.subject ?? "",
            moduleId: "",
            type: f.type ?? "",
            publication: f.publication ?? "",
            processing: f.processing ?? "",
          }}
        />
        <Suspense key={JSON.stringify(f)} fallback={<DocumentListSkeleton />}>
          <DocumentsSection
            filters={{
              schemeId: f.scheme,
              branchId: f.branch,
              semesterId: f.semester,
              subjectId: f.subject,
              documentType: f.type,
              publicationStatus: f.publication,
              processingStatus: f.processing,
            }}
            filtered={filtered}
            storageReady={storageReady}
          />
        </Suspense>
      </section>
    </div>
  );
}

async function DocumentsSection({
  filters,
  filtered,
  storageReady,
}: {
  filters: Parameters<typeof listDocuments>[1];
  filtered: boolean;
  storageReady: boolean;
}) {
  const supabase = await createClient();
  const documents = await listDocuments(supabase, filters);
  return <DocumentList documents={documents} filtered={filtered} storageReady={storageReady} />;
}
