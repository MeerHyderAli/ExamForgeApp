import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

const LINKS = [
  { href: "/answers?saved=true", title: "Saved answers", detail: "Re-read the answers you bookmarked.", cta: "Review" },
  { href: "/important-questions", title: "Important questions", detail: "Likely exam questions for your semester.", cta: "Practice" },
  { href: "/quiz?mode=exam", title: "Exam practice", detail: "A timed exam on one module.", cta: "Start" },
] as const;

export function RevisionLinks() {
  return (
    <section aria-labelledby="revision-heading" className="space-y-3">
      <h2 id="revision-heading" className="text-lg font-semibold tracking-tight">
        Revision
      </h2>
      <ul className="grid gap-3 sm:grid-cols-3">
        {LINKS.map((l) => (
          <li key={l.href}>
            <Card className="h-full">
              <CardContent className="flex h-full flex-col gap-3 p-4">
                <div className="space-y-1">
                  <h3 className="font-medium">{l.title}</h3>
                  <p className="text-muted-foreground text-sm">{l.detail}</p>
                </div>
                <Button asChild variant="outline" size="sm" className="mt-auto self-start">
                  <Link href={l.href}>
                    {l.cta}
                    <ArrowRight aria-hidden />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
