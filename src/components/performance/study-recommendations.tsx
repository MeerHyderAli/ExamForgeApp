import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MAX_RECOMMENDATIONS } from "@/features/performance/constants";
import { RECOMMENDATION_CTA_LABEL, recommendationHref } from "@/features/performance/links";
import type { StudyRecommendation } from "@/features/performance/types";

/** Renders the Phase 12A recommendations verbatim (title, description, CTA). */
export function StudyRecommendations({ recommendations }: { recommendations: readonly StudyRecommendation[] }) {
  const items = recommendations.slice(0, MAX_RECOMMENDATIONS);
  return (
    <section aria-labelledby="recommendations-heading" className="space-y-3">
      <h2 id="recommendations-heading" className="text-lg font-semibold tracking-tight">
        Recommended next steps
      </h2>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-sm">No recommendations right now — keep practising.</p>
      ) : (
        <ol className="grid gap-3 md:grid-cols-2">
          {items.map((rec) => (
            <li key={rec.id}>
              <StudyRecommendationCard recommendation={rec} />
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function StudyRecommendationCard({ recommendation: rec }: { recommendation: StudyRecommendation }) {
  return (
    <Card className="h-full" data-recommendation-type={rec.type}>
      <CardContent className="flex h-full flex-col gap-4 p-5">
        <div className="space-y-1">
          <h3 className="font-medium">{rec.title}</h3>
          <p className="text-muted-foreground text-sm">{rec.description}</p>
        </div>
        <Button asChild variant="outline" size="sm" className="mt-auto w-full sm:w-fit">
          <Link href={recommendationHref(rec)}>
            {RECOMMENDATION_CTA_LABEL[rec.action]}
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
