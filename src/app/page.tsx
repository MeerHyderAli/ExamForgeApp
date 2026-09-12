import Link from "next/link";
import { GraduationCap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  APP_DESCRIPTION,
  APP_NAME,
  APP_TAGLINE,
} from "@/lib/constants";

/**
 * Home page.
 *
 * The full marketing landing page (hero, features, how it works) arrives in
 * a later phase; this page keeps the product identity and gives visitors a
 * direct path into authentication.
 */
export default function HomePage() {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-lg space-y-8 text-center">
        <div className="flex justify-center">
          <div className="flex size-14 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <GraduationCap className="size-7" aria-hidden="true" />
          </div>
        </div>

        <div className="space-y-3">
          <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            {APP_NAME}
          </h1>
          <p className="text-lg text-muted-foreground">{APP_TAGLINE}</p>
        </div>

        <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
          <Button asChild size="lg" className="w-full sm:w-auto">
            <Link href="/auth/signup">Start Studying Free</Link>
          </Button>
          <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
            <Link href="/auth/login">Log in</Link>
          </Button>
        </div>

        <Separator />

        <p className="text-sm leading-relaxed text-muted-foreground">
          {APP_DESCRIPTION}
        </p>

        <div className="flex justify-center">
          <Badge variant="secondary">
            Phase 2 complete — authentication ready
          </Badge>
        </div>
      </div>
    </main>
  );
}
