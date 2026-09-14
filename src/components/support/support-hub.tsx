import Link from "next/link";
import { Bug, ChevronRight, CircleHelp, FolderPlus, Lightbulb, MessageCircleQuestion, MessagesSquare } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

const FAQS = [
  ["Why can’t I generate another AI answer or quiz?", "ExamForge applies per-user daily AI usage limits to answer and quiz generation. Wait for the limit window to reset, then try again. The in-app Assistant shares the answer-generation allowance."],
  ["How does Exam Mode work?", "Exam Mode is a timed quiz workflow. Completed exam attempts are kept separate from your manually saved academic results and are used only by the existing study and readiness features."],
  ["Where do I find my Study Plan and Readiness?", "Study Plan turns available academic material and your learning activity into revision tasks. Readiness is a derived study signal from existing practice and coverage facts; it is not an official academic result."],
  ["Can I save an AI answer?", "Use Saved Answers to keep a generated answer for later revision. Saved answers are private to your account and remain separate from quiz attempts and results."],
  ["How do VTU results, SGPA, and CGPA work here?", "Results are private, manually entered course-grade records. SGPA and CGPA calculations support the documented VTU 2022 rule boundary only. ExamForge does not look up, scrape, or claim official VTU results."],
  ["Can I request notes, papers, or study material?", "Yes. Submit a resource request for your current scheme, branch, and semester. The request records that context historically for admin review. It does not automatically publish or fulfill a resource; Student Corner remains the separate published-document workflow."],
  ["How do I report a problem?", "Use Report a bug to record what happened, what you expected, and optional steps to reproduce. Do not include passwords, one-time codes, or sensitive academic records."],
] as const;

const requestCards = [
  { href: "/support/contact", title: "Contact support", description: "Get in-app help with an account or a general ExamForge question.", icon: MessagesSquare },
  { href: "/support/bug-report", title: "Report a bug", description: "Tell us about something that did not work as expected.", icon: Bug },
  { href: "/support/feature-request", title: "Request a feature", description: "Suggest a focused improvement for the student workflow.", icon: Lightbulb },
  { href: "/support/resource-request", title: "Request a resource", description: "Ask for notes, questions, papers, solutions, or study material.", icon: FolderPlus },
] as const;

/** Help hub: accurate FAQ plus in-app entry points; it intentionally has no chat or email delivery. */
export function SupportHub() {
  return (
    <div className="space-y-8">
      <section className="grid gap-3 sm:grid-cols-2">
        {requestCards.map(({ href, title, description, icon: Icon }) => (
          <Card key={href} interactive className="group gap-0 p-0">
            <Link href={href} className="outline-none focus-visible:ring-ring/50 rounded-xl p-5 focus-visible:ring-[3px]">
              <div className="bg-primary-soft text-primary mb-4 flex size-10 items-center justify-center rounded-xl"><Icon className="size-5" aria-hidden /></div>
              <div className="flex items-start justify-between gap-3"><div><h2 className="font-semibold">{title}</h2><p className="text-muted-foreground mt-1 text-sm leading-5">{description}</p></div><ChevronRight className="text-muted-foreground group-hover:text-primary mt-0.5 size-5 shrink-0" aria-hidden /></div>
            </Link>
          </Card>
        ))}
      </section>

      <Card variant="soft">
        <CardContent className="flex flex-col gap-4 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="font-medium">Already contacted support?</p><p className="text-muted-foreground mt-1 text-sm">Check request status and any student-visible response from an administrator.</p></div>
          <Button asChild variant="outline"><Link href="/support/requests"><MessageCircleQuestion aria-hidden /> My requests</Link></Button>
        </CardContent>
      </Card>

      <section aria-labelledby="support-faq" className="space-y-4">
        <div><p className="text-primary text-xs font-semibold tracking-wide uppercase">Answers about ExamForge</p><h2 id="support-faq" className="text-section-title mt-1">Frequently asked questions</h2></div>
        <div className="grid gap-3">
          {FAQS.map(([question, answer]) => (
            <Card key={question} className="gap-2 p-5"><h3 className="font-semibold">{question}</h3><p className="text-muted-foreground text-sm leading-6">{answer}</p></Card>
          ))}
        </div>
      </section>

      <Card className="border-dashed">
        <CardHeader><div className="text-primary mb-1 flex items-center gap-2"><CircleHelp className="size-4" aria-hidden /><span className="text-xs font-semibold tracking-wide uppercase">Privacy reminder</span></div><CardTitle>Keep sensitive information out of support requests</CardTitle><CardDescription>Support is in-app only. Do not include passwords, authentication codes, USNs, marks, grade cards, or other sensitive academic records.</CardDescription></CardHeader>
      </Card>
    </div>
  );
}
