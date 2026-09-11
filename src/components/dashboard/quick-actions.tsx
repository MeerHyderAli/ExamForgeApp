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
    accent: "bg-discovery-soft text-discovery",
  },
  {
    href: "/quiz",
    title: "Generate Quiz",
    description: "Test your knowledge with personalized questions.",
    icon: ListChecks,
    accent: "bg-success-soft text-success-text",
  },
  {
    href: "/answers",
    title: "Answers",
    description: "Browse your answer history and saved answers.",
    icon: Library,
    accent: "bg-warning-soft text-warning-text",
  },
  {
    href: "/student-corner",
    title: "Student Corner",
    description: "Access PYQs, important questions and study resources.",
    icon: GraduationCap,
    accent: "bg-info-soft text-info-text",
  },
  {
    href: "/important-questions",
    title: "Important Questions",
    description: "View module-wise important questions based on syllabus and previous question patterns.",
    icon: Star,
    accent: "bg-danger-soft text-danger-text",
  },
  {
    href: "/performance",
    title: "Performance",
    description: "Track your strengths and improve weak areas.",
    icon: LineChart,
    accent: "bg-discovery-soft text-discovery",
  },
  {
    href: "/study-plan",
    title: "Study Plan",
    description: "An ordered list of what to study next, built from your results.",
    icon: ClipboardList,
    accent: "bg-success-soft text-success-text",
  },
  {
    href: "/exam-prep",
    title: "Exam Prep",
    description: "Pick a subject and module, then prepare step by step in one place.",
    icon: BookOpenCheck,
    accent: "bg-discovery-soft text-discovery",
  },
  {
    href: "/readiness",
    title: "Exam Readiness",
    description: "See which subjects are ready for revision and what to practise first.",
    icon: Gauge,
    accent: "bg-success-soft text-success-text",
  },
  {
    href: "/progress",
    title: "Progress",
    description: "What you've completed, your revision history, and where to continue.",
    icon: History,
    accent: "bg-muted text-muted-foreground",
  },
] as const;

export function QuickActions() {
  return (
    <section aria-labelledby="quick-actions-heading" className="space-y-3">
      <h2 id="quick-actions-heading" className="text-section-title">
        Quick actions
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ACTIONS.map(({ href, title, description, icon: Icon, accent }) => (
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
    </section>
  );
}
