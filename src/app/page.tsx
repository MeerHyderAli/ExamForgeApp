import Link from "next/link";
import type { Metadata } from "next";
import { headers } from "next/headers";
import {
  BookOpenCheck,
  Calculator,
  GraduationCap,
  LineChart,
  ListChecks,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { APP_DESCRIPTION, APP_NAME, APP_TAGLINE } from "@/lib/constants";
import { publicMetadata, websiteJsonLd } from "@/lib/seo";

export const metadata: Metadata = publicMetadata({
  title: APP_NAME,
  absoluteTitle: `${APP_NAME} — ${APP_TAGLINE}`,
  description: APP_DESCRIPTION,
  path: "/",
});

/**
 * Public landing page — the primary indexable entry point.
 *
 * Fully server-rendered: no `"use client"`, no state, no effects, so it ships
 * zero page-level client JavaScript and the LCP text is in the initial HTML.
 * Icons are inline SVG (lucide) rather than images, so there is no image
 * request, no layout shift, and nothing to lazy-load above the fold.
 *
 * Copy rule: every capability listed below maps to a route that actually
 * exists. No statistics, testimonials, partnerships, guarantees, or user
 * counts — none of those are real. Per the Phase 29 NO-GO, nothing here may
 * imply official VTU results, rank lists, or university endorsement.
 */

const FEATURES = [
  {
    icon: Sparkles,
    title: "Exam-ready AI answers",
    body: "Generate answers sized to the marks (2, 5 or 10) in exam mode, or beginner-friendly explanations in learn mode — scoped to your scheme, branch, semester, subject and module.",
  },
  {
    icon: ListChecks,
    title: "Quizzes and exam simulation",
    body: "Practise with generated quizzes, or sit a timed exam simulation with server-authoritative timing and scoring.",
  },
  {
    icon: LineChart,
    title: "Performance and readiness",
    body: "See accuracy by subject and module, track progress over time, and get a derived readiness view of where to revise next.",
  },
  {
    icon: BookOpenCheck,
    title: "Study material and important questions",
    body: "Browse curated notes and question papers in Student Corner, plus important questions organised by module.",
  },
  {
    icon: Calculator,
    title: "SGPA and CGPA calculators",
    body: "Credit-weighted calculators for the documented VTU B.E./B.Tech. 2022 Scheme. No login needed, and nothing is saved unless you choose to.",
  },
  {
    icon: GraduationCap,
    title: "Your results stay private",
    body: "Semester results are entered by you and visible only to you. We never ask for a USN or password, and we do not look up official VTU results.",
  },
] as const;

export default async function HomePage() {
  // Same per-request nonce the root layout uses (minted in src/proxy.ts). The
  // CSP has no 'unsafe-inline' for scripts, so this tag must carry it.
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <>
      {/* Truthful WebSite/SoftwareApplication identity only — no ratings,
          reviews, or endorsement claims. */}
      <script
        type="application/ld+json"
        nonce={nonce}
        dangerouslySetInnerHTML={{ __html: websiteJsonLd() }}
      />

      <main id="main" className="flex flex-1 flex-col">
        {/* ---------------------------------------------------------------- */}
        {/* Hero                                                             */}
        {/* ---------------------------------------------------------------- */}
        <section className="px-6 pt-16 pb-12 sm:pt-24 sm:pb-16">
          <div className="mx-auto flex max-w-3xl flex-col items-center text-center">
            <div className="bg-primary text-primary-foreground mb-6 flex size-14 items-center justify-center rounded-xl shadow-sm">
              <GraduationCap className="size-7" aria-hidden="true" />
            </div>

            <h1 className="text-foreground text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              {APP_NAME}
            </h1>
            <p className="text-muted-foreground mt-4 text-lg text-pretty sm:text-xl">
              {APP_TAGLINE}
            </p>
            <p className="text-muted-foreground mt-4 max-w-2xl text-base leading-relaxed text-pretty">
              {APP_DESCRIPTION}
            </p>

            <div className="mt-8 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href="/auth/signup">Start studying free</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
              >
                <Link href="/auth/login">Log in</Link>
              </Button>
            </div>

            <p className="text-muted-foreground mt-4 text-sm">
              Free to start.{" "}
              <Link
                href="/plans"
                className="hover:text-foreground underline underline-offset-4"
              >
                See what Plus adds
              </Link>
              .
            </p>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Who it is for                                                    */}
        {/* ---------------------------------------------------------------- */}
        <section
          aria-labelledby="who-heading"
          className="border-border/60 border-t px-6 py-12 sm:py-16"
        >
          <div className="mx-auto max-w-3xl text-center">
            <h2
              id="who-heading"
              className="text-foreground text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              Built for VTU engineering students
            </h2>
            <p className="text-muted-foreground mt-3 text-base leading-relaxed text-pretty">
              Everything is organised the way your degree is — by scheme,
              branch, semester, subject and module — so what you study matches
              what you are actually examined on.
            </p>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Capabilities                                                     */}
        {/* ---------------------------------------------------------------- */}
        <section
          aria-labelledby="features-heading"
          className="border-border/60 border-t px-6 py-12 sm:py-16"
        >
          <div className="mx-auto max-w-5xl">
            <h2
              id="features-heading"
              className="text-foreground text-center text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              What you get
            </h2>

            <ul className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <li
                  key={title}
                  className="border-border/60 bg-card rounded-xl border p-5"
                >
                  <div className="text-primary mb-3 flex size-9 items-center justify-center rounded-lg border border-current/15 bg-current/10">
                    <Icon className="size-4.5" aria-hidden="true" />
                  </div>
                  <h3 className="text-card-foreground text-base font-semibold">
                    {title}
                  </h3>
                  <p className="text-muted-foreground mt-1.5 text-sm leading-relaxed">
                    {body}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ---------------------------------------------------------------- */}
        {/* Closing CTA                                                      */}
        {/* ---------------------------------------------------------------- */}
        <section
          aria-labelledby="cta-heading"
          className="border-border/60 border-t px-6 py-12 sm:py-16"
        >
          <div className="mx-auto max-w-2xl text-center">
            <h2
              id="cta-heading"
              className="text-foreground text-2xl font-semibold tracking-tight sm:text-3xl"
            >
              Start preparing for your next semester
            </h2>
            <p className="text-muted-foreground mt-3 text-base leading-relaxed text-pretty">
              Create an account to set your scheme, branch and semester — or try
              the GPA calculators first, no account required.
            </p>
            <div className="mt-7 flex w-full flex-col items-center justify-center gap-3 sm:w-auto sm:flex-row">
              <Button asChild size="lg" className="w-full sm:w-auto">
                <Link href="/auth/signup">Create your account</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="w-full sm:w-auto"
              >
                <Link href="/calculators/sgpa">Try the SGPA calculator</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
