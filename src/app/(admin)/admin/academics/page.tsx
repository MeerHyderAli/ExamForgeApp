import type { Metadata } from "next";

import { AcademicsManager } from "@/components/admin/academics/academics-manager";
import { requireAdmin } from "@/features/admin/guards";
import { listSchemes } from "@/lib/data/academic";
import { createClient } from "@/lib/supabase/server";
import type { Scheme } from "@/types";

export const metadata: Metadata = { title: "Academics · Admin" };

export default async function AdminAcademicsPage() {
  await requireAdmin();
  const db = await createClient();
  // Admin RLS grants full visibility (active + archived).
  let schemes: Scheme[] = [];
  try {
    schemes = await listSchemes(db);
  } catch {
    schemes = [];
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-page-title">Academic Catalog</h1>
        <p className="text-muted-foreground">
          Manage schemes, branches, semesters, subjects and modules. Create, edit, reorder and archive entities. Archiving
          hides an entity from students while preserving all existing records and history. Deletion is intentionally not
          offered — archive instead.
        </p>
      </header>

      <AcademicsManager initialSchemes={schemes} />
    </div>
  );
}
