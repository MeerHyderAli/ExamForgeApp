import Link from "next/link";

import { Button } from "@/components/ui/button";

export default function DocumentNotFound() {
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Document not found</h1>
      <p className="text-muted-foreground text-sm">It may have been removed or the link is incorrect.</p>
      <Button asChild variant="outline"><Link href="/admin/documents">Back to documents</Link></Button>
    </div>
  );
}
