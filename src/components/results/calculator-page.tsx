import Link from "next/link";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

import { CalculatorNav } from "./gpa-calculators";

/** Public shell: calculators have no account/session/data dependency. */
export function CalculatorPage({ active, title, description, children }: { active: "sgpa" | "cgpa" | "cgpa-target"; title: string; description: string; children: React.ReactNode }) {
  return (
    <main id="main" className="page-container mx-auto max-w-3xl space-y-6">
      <div className="flex justify-between gap-3"><Button asChild variant="ghost" size="sm"><Link href="/">ExamForge</Link></Button><Button asChild variant="outline" size="sm"><Link href="/auth/login?next=/results">Log in to save results</Link></Button></div>
      <PageHeader eyebrow="Academic utilities" title={title} description={description} />
      <CalculatorNav active={active} />
      {children}
    </main>
  );
}
