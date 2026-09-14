import Link from "next/link";
import { ArrowRight, BookOpenCheck, Bot, Calculator, ChevronDown, ClipboardList, Gauge, GraduationCap, History, Library, LineChart, ListChecks, Sparkles, Star } from "lucide-react";

import { Card } from "@/components/ui/card";

type QuickAction = {
  href: string;
  title: string;
  description: string;
  icon: typeof Sparkles;
  accent: string;
  primary: boolean;
};

const ACTIONS: readonly QuickAction[] = [
  {
    href: "/ask",
    title: "Ask AI",
    description: "Get exam-ready answers or learn concepts.",
    icon: Sparkles,
    accent: "bg-primary/10 text-primary",
    primary: true,
  },
  {
    href: "/assistant",
    title: "AI Learning Assistant",
    description: "Explain concepts and make sense of your preparation.",
    icon: Bot,
    accent: "bg-discovery-soft text-discovery",
    primary: false,
  },
  {
    href: "/quiz",
    title: "Generate Quiz",
    description: "Test your knowledge with personalized questions.",
    icon: ListChecks,
    accent: "bg-success-soft text-success-text",
    primary: true,
  },
  {
    href: "/answers",
    title: "Answers",
    description: "Browse your answer history and saved answers.",
    icon: Library,
    accent: "bg-warning-soft text-warning-text",
    primary: false,
  },
  {
    href: "/student-corner",
    title: "Student Corner",
    description: "Access PYQs, important questions and study resources.",
    icon: GraduationCap,
    accent: "bg-info-soft text-info-text",
    primary: true,
  },
  {
    href: "/important-questions",
    title: "Important Questions",
    description: "View module-wise important questions based on syllabus and previous question patterns.",
    icon: Star,
    accent: "bg-danger-soft text-danger-text",
    primary: true,
  },
  {
    href: "/results",
    title: "Results",
    description: "Save private semester grades and calculate your academic GPA.",
    icon: Calculator,
    accent: "bg-info-soft text-info-text",
    primary: false,
  },
  {
    href: "/performance",
    title: "Performance",
    description: "Track your strengths and improve weak areas.",
    icon: LineChart,
    accent: "bg-discovery-soft text-discovery",
    primary: false,
  },
  {
    href: "/study-plan",
    title: "Study Plan",
    description: "An ordered list of what to study next, built from your preparation activity.",
    icon: ClipboardList,
    accent: "bg-success-soft text-success-text",
    primary: true,
  },
  {
    href: "/exam-prep",
    title: "Exam Prep",
    description: "Pick a subject and module, then prepare step by step in one place.",
    icon: BookOpenCheck,
    accent: "bg-discovery-soft text-discovery",
    primary: false,
  },
  {
    href: "/readiness",
    title: "Exam Readiness",
    description: "See which subjects are ready for revision and what to practise first.",
    icon: Gauge,
    accent: "bg-success-soft text-success-text",
    primary: false,
  },
  {
    href: "/progress",
    title: "Progress",
    description: "What you've completed, your revision history, and where to continue.",
    icon: History,
    accent: "bg-muted text-muted-foreground",
    primary: true,
  },
];

const PRIMARY_ACTIONS = ACTIONS.filter((action) => action.primary);
const MORE_ACTIONS = ACTIONS.filter((action) => !action.primary);

function ActionGrid({ actions }: { actions: readonly QuickAction[] }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {actions.map(({ href, title, description, icon: Icon, accent }) => (
        <li key={href}>
          <Card interactive className="group relative h-full gap-3 p-5">
            <span className={`flex size-10 items-center justify-center rounded-xl ${accent}`}>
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
  );
}

/**
 * The dashboard exposes the six most frequent study actions first. Less
 * frequent destinations remain available through a native disclosure, which
 * needs no client state and is keyboard-operable by default.
 */
export function QuickActions() {
  return (
    <section aria-labelledby="quick-actions-heading" className="space-y-3">
      <h2 id="quick-actions-heading" className="text-section-title">
        Quick actions
      </h2>
      <ActionGrid actions={PRIMARY_ACTIONS} />
      <details className="group rounded-xl border bg-card/50 px-3">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 py-3 text-sm font-medium outline-none focus-visible:ring-ring/50 focus-visible:ring-[3px]">
          <span>More tools</span>
          <span className="text-muted-foreground flex items-center gap-1.5 text-xs font-normal">
            {MORE_ACTIONS.length} more
            <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </span>
        </summary>
        <div className="border-t py-3">
          <ActionGrid actions={MORE_ACTIONS} />
        </div>
      </details>
    </section>
  );
}
