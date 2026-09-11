import Link from "next/link";
import { ArrowRight, BookOpenCheck, Bot, ClipboardList, Gauge, GraduationCap, Library, LineChart, ListChecks, Sparkles, Star, History } from "lucide-react";

import { Card } from "@/components/ui/card";

const ACTIONS = [
  {
    href: "/ask",
    title: "Ask AI",
    description: "Get exam-ready answers or learn concepts.",
    icon: Sparkles,
    accent: "bg-primary/10 text-primary",
  },
  {
    href: "/assistant",
    title: "AI Learning Assistant",
    description: "Explain concepts and make sense of your preparation.",
    icon: Bot,
    accent: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
  {
    href: "/quiz",
    title: "Generate Quiz",
    description: "Test your knowledge with personalized questions.",
    icon: ListChecks,
    accent: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
  {
    href: "/answers",
    title: "Answers",
    description: "Browse your answer history and saved answers.",
    icon: Library,
    accent: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  },
  {
    href: "/student-corner",
    title: "Student Corner",
    description: "Access PYQs, important questions and study resources.",
    icon: GraduationCap,
    accent: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  {
    href: "/important-questions",
    title: "Important Questions",
    description: "View module-wise important questions based on syllabus and previous question patterns.",
    icon: Star,
    accent: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
  {
    href: "/performance",
    title: "Performance",
    description: "Track your strengths and improve weak areas.",
    icon: LineChart,
    accent: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  },
  {
    href: "/study-plan",
    title: "Study Plan",
    description: "An ordered list of what to study next, built from your results.",
    icon: ClipboardList,
    accent: "bg-teal-500/10 text-teal-600 dark:text-teal-400",
  },
  {
    href: "/exam-prep",
    title: "Exam Prep",
    description: "Pick a subject and module, then prepare step by step in one place.",
    icon: BookOpenCheck,
    accent: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
  },
  {
    href: "/readiness",
    title: "Exam Readiness",
    description: "See which subjects are ready for revision and what to practise first.",
    icon: Gauge,
    accent: "bg-lime-500/10 text-lime-700 dark:text-lime-400",
  },
  {
    href: "/progress",
    title: "Progress",
    description: "What you've completed, your revision history, and where to continue.",
    icon: History,
    accent: "bg-slate-500/10 text-slate-600 dark:text-slate-400",
  },
] as const;

export function QuickActions() {
  return (
    <section aria-labelledby="quick-actions-heading" className="space-y-3">
      <h2 id="quick-actions-heading" className="text-lg font-semibold tracking-tight">
        Quick actions
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {ACTIONS.map(({ href, title, description, icon: Icon, accent }) => (
          <li key={href}>
            <Card className="group focus-within:ring-ring/50 relative h-full gap-3 p-5 transition-shadow hover:shadow-md focus-within:ring-[3px]">
              <span className={`flex size-10 items-center justify-center rounded-lg ${accent}`}>
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <div className="space-y-1">
                <h3 className="font-medium">
                  <Link href={href} className="outline-none after:absolute after:inset-0">
                    {title}
                  </Link>
                </h3>
                <p className="text-muted-foreground text-sm">{description}</p>
              </div>
              <ArrowRight
                className="text-muted-foreground absolute top-5 right-5 size-4 transition-transform group-hover:translate-x-0.5"
                aria-hidden="true"
              />
            </Card>
          </li>
        ))}
      </ul>
    </section>
  );
}
