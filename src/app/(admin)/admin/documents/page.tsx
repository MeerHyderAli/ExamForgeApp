import type { Metadata } from "next";
import { Suspense } from "react";
import { AlertTriangle } from "lucide-react";

import { DocumentFilters } from "@/components/admin/document-filters";
import { DocumentList, DocumentListSkeleton } from "@/components/admin/document-list";
import { DocumentUploadForm } from "@/components/admin/document-upload-form";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireAdmin } from "@/features/admin/guards";
import { documentFiltersSchema, getMaxUploadBytes } from "@/features/admin/schemas";
import { listDocuments } from "@/lib/data/documents";
import { isStorageConfigured } from "@/lib/storage";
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
    status: first(raw.status),
  });
  const f = parsed.success ? parsed.data : {};
  const storageReady = isStorageConfigured();
  const filtered = Object.values(f).some(Boolean);

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">Documents</h1>
        <p className="text-muted-foreground">Upload and manage syllabus and previous-year question paper PDFs.</p>
      </header>

      {!storageReady && (
        <Alert>
          <AlertTriangle aria-hidden />
          <AlertTitle>Document storage is not configured.</AlertTitle>
          <AlertDescription>Configure Cloudflare R2 environment variables to enable document uploads.</AlertDescription>
        </Alert>
      )}

      <section id="upload" aria-label="Upload document">
        <DocumentUploadForm maxUploadBytes={getMaxUploadBytes()} storageReady={storageReady} />
      </section>

      <section aria-labelledby="documents-heading" className="space-y-4">
        <h2 id="documents-heading" className="text-lg font-semibold tracking-tight">
          Uploaded documents
        </h2>
        <DocumentFilters
          initial={{
            schemeId: f.scheme ?? "",
            branchId: f.branch ?? "",
            semesterId: f.semester ?? "",
            subjectId: f.subject ?? "",
            type: f.type ?? "",
            status: f.status ?? "",
          }}
        />
        <Suspense key={JSON.stringify(f)} fallback={<DocumentListSkeleton />}>
          <DocumentsSection
            filters={{ subjectId: f.subject, semesterId: f.semester, documentType: f.type, status: f.status }}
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
