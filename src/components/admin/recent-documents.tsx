import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/lib/format";
import { DOCUMENT_TYPE_SHORT_LABELS, type DocumentSourceWithScope } from "@/types";

import { scopeLabel } from "./document-list";
import { PublicationStatusBadge } from "./document-status-badge";

export function RecentDocuments({ documents }: { documents: DocumentSourceWithScope[] | null }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle id="recent-documents-heading" className="text-base">
          Recent uploads
        </CardTitle>
        <CardDescription>The five most recently uploaded source documents.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {documents === null ? (
          <p role="status" className="text-muted-foreground text-sm">
            Recent uploads are currently unavailable.
          </p>
        ) : documents.length === 0 ? (
          <p className="text-muted-foreground text-sm">No documents uploaded yet.</p>
        ) : (
          <ul aria-labelledby="recent-documents-heading" className="divide-y">
            {documents.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium" title={d.title}>
                    {d.title}
                  </p>
                  <p className="text-muted-foreground truncate text-xs">
                    {scopeLabel(d)} · {DOCUMENT_TYPE_SHORT_LABELS[d.document_type]} · {formatDate(d.created_at)}
                  </p>
                </div>
                <PublicationStatusBadge status={d.publication_status} />
              </li>
            ))}
          </ul>
        )}
        <Button asChild variant="outline" size="sm">
          <Link href="/admin/documents">Manage Documents</Link>
        </Button>
      </CardContent>
    </Card>
  );
}

export function RecentDocumentsSkeleton() {
  return (
    <Card aria-busy="true">
      <CardHeader>
        <CardTitle className="text-base">Recent uploads</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y" aria-label="Loading">
          {Array.from({ length: 3 }).map((_, i) => (
            <li key={i} className="space-y-2 py-3 first:pt-0 last:pb-0">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3 w-1/2" />
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
