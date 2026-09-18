"use client";

import { useId, useRef, useState, useTransition } from "react";
import { AlertCircle, Bot, Loader2, SendHorizontal, Sparkles } from "lucide-react";

import { UpgradeCta } from "@/components/entitlements/upgrade-cta";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { askAssistantAction, type AssistantResult } from "@/features/assistant/actions";
import { ASSISTANT_HISTORY_MAX, ASSISTANT_MESSAGE_MAX } from "@/features/assistant/constants";
import { messageProblem } from "@/features/assistant/schemas";
import type { AssistantSelection } from "@/features/assistant/types";
import type { AiUsageStatus } from "@/lib/ai";
import { isUnlimited } from "@/types";

import { AssistantMessage, type ChatMessage } from "./assistant-message";

/**
 * Conversation panel. State is client-held for the session only (no
 * persistence in this phase); each turn sends the message plus a bounded
 * tail of prior turns and the validated subject/module ids from the URL —
 * never performance/readiness/plan facts, those are loaded server-side.
 * Focus stays in the textarea after a reply; the new turn is announced
 * through a polite live region instead of stealing focus.
 */
export function AssistantChat({
  selection,
  starterPrompts,
  initialUsage,
  initialDraft = "",
}: {
  selection: AssistantSelection;
  starterPrompts: readonly string[];
  initialUsage: AiUsageStatus | null;
  /** Prefilled from `?q=` (dashboard widget). Never sent automatically. */
  initialDraft?: string;
}) {
  const ids = { input: useId(), hint: useId(), status: useId(), log: useId() };
  const [draft, setDraft] = useState(initialDraft.slice(0, ASSISTANT_MESSAGE_MAX));
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [usage, setUsage] = useState<AiUsageStatus | null>(initialUsage);
  const [error, setError] = useState<{ message: string; retry: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const seq = useRef(0);

  const limitReached = usage !== null && !usage.allowed;
  const problem = messageProblem(draft);
  const canSend = !problem && !pending && !limitReached;

  const send = (text: string) => {
    const content = text.trim();
    if (!content || messageProblem(content) || inFlight.current || limitReached) return;
    inFlight.current = true;
    setError(null);
    const history = messages.slice(-ASSISTANT_HISTORY_MAX).map((m) => ({ role: m.role, content: m.content }));
    const userMsg: ChatMessage = { id: `u${++seq.current}`, role: "user", content };
    setMessages((prev) => [...prev, userMsg]);
    setDraft("");
    startTransition(async () => {
      let r: AssistantResult;
      try {
        r = await askAssistantAction({ message: content, history, subjectId: selection.subject?.id ?? null, moduleId: selection.module?.id ?? null });
      } catch {
        r = { ok: false, code: "unavailable", message: "Something went wrong on our side. Please try again." };
      }
      inFlight.current = false;
      if (r.usage) setUsage(r.usage);
      if (r.ok) {
        setMessages((prev) => [...prev, { id: `a${++seq.current}`, role: "assistant", content: r.reply.message, actions: r.reply.actions, sources: r.reply.sources }]);
      } else {
        // Keep the student's text so they can retry without retyping.
        setMessages((prev) => prev.filter((m) => m.id !== userMsg.id));
        setDraft(content);
        setError({ message: r.message, retry: content });
      }
    });
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    send(draft);
  };

  return (
    <Card className="overflow-hidden py-0" data-assistant-chat>
      <CardContent className="flex flex-col p-0">
        <section aria-labelledby={ids.log} className="min-h-[40vh] space-y-4 p-4 sm:p-6">
          <h2 id={ids.log} className="sr-only">
            Conversation
          </h2>
          {messages.length === 0 ? (
            <div className="flex flex-col items-center py-6 text-center" data-assistant-empty>
              <span className="bg-discovery-soft text-discovery mb-4 flex size-14 items-center justify-center rounded-2xl">
                <Bot className="size-7" aria-hidden="true" />
              </span>
              <p className="font-semibold">How can I help you study today?</p>
              <p className="text-muted-foreground mt-1 max-w-md text-sm">Ask anything about your VTU subjects — concepts, your progress, or what to revise next.</p>
              <ul className="mt-5 grid w-full max-w-2xl gap-2 sm:grid-cols-3" aria-label="Starter prompts">
                {starterPrompts.map((p) => (
                  <li key={p}>
                    <button type="button" onClick={() => send(p)} disabled={pending || limitReached} data-starter-prompt className="bg-card hover:bg-accent hover:border-ring/40 focus-visible:ring-ring/50 h-full w-full rounded-xl border px-3.5 py-3 text-left text-sm transition-colors outline-none focus-visible:ring-[3px] disabled:opacity-50">
                      <Sparkles className="text-discovery mb-1.5 size-4" aria-hidden="true" />
                      {p}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ul className="space-y-4" aria-live="polite" aria-relevant="additions" aria-busy={pending}>
              {messages.map((m) => (
                <AssistantMessage key={m.id} message={m} />
              ))}
            </ul>
          )}
          <p id={ids.status} role="status" aria-live="polite" className="text-muted-foreground flex min-h-6 items-center gap-2 text-sm">
            {pending ? (
              <>
                <span className="bg-discovery-soft text-discovery flex size-8 items-center justify-center rounded-full" aria-hidden="true">
                  <Bot className="size-4" />
                </span>
                <span className="bg-card inline-flex items-center gap-1 rounded-2xl rounded-tl-md border px-3 py-2" aria-hidden="true" data-typing-indicator>
                  <span className="bg-muted-foreground size-1.5 rounded-full [animation:ef-typing_1.2s_ease-in-out_infinite]" />
                  <span className="bg-muted-foreground size-1.5 rounded-full [animation:ef-typing_1.2s_ease-in-out_0.2s_infinite]" />
                  <span className="bg-muted-foreground size-1.5 rounded-full [animation:ef-typing_1.2s_ease-in-out_0.4s_infinite]" />
                </span>
                <span className="sr-only">Thinking…</span>
              </>
            ) : null}
          </p>
          {error ? (
            <Alert variant="destructive" role="alert">
              <AlertCircle aria-hidden />
              <AlertTitle>Couldn&apos;t get a reply</AlertTitle>
              <AlertDescription className="flex flex-wrap items-center gap-3">
                <span>{error.message}</span>
                {!limitReached ? (
                  <Button type="button" size="sm" variant="outline" onClick={() => send(error.retry)} disabled={pending}>
                    Retry
                  </Button>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}
        </section>

        <form onSubmit={onSubmit} className="bg-muted/40 space-y-3 border-t p-4 sm:p-5" aria-describedby={ids.hint}>
          <div className="space-y-2">
            <Label htmlFor={ids.input}>Your message</Label>
            <Textarea
              id={ids.input}
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  send(draft);
                }
              }}
              rows={3}
              maxLength={ASSISTANT_MESSAGE_MAX + 200}
              placeholder={selection.subject ? `Ask about ${selection.subject.name}…` : "Ask about a concept, your preparation, or what to study next…"}
              disabled={limitReached}
              aria-describedby={ids.hint}
            />
            <p id={ids.hint} className="text-muted-foreground flex flex-wrap justify-between gap-2 text-xs">
              <span>
                {limitReached
                  ? "You've reached today's AI limit. Please try again tomorrow."
                  : usage
                    ? isUnlimited(usage.limit)
                      ? "Unlimited AI requests on your current plan (shared with Ask AI). Ctrl/⌘+Enter to send."
                      : `${usage.remaining} of ${usage.limit} AI requests left today (shared with Ask AI). Ctrl/⌘+Enter to send.`
                    : "Ctrl/⌘+Enter to send."}
              </span>
              <span aria-live="off">
                {draft.trim().length}/{ASSISTANT_MESSAGE_MAX}
              </span>
            </p>
          </div>
          <div className="flex justify-end">
            <Button type="submit" disabled={!canSend} aria-disabled={!canSend}>
              {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <SendHorizontal aria-hidden="true" />}
              Send
            </Button>
          </div>
          {limitReached ? (
            <UpgradeCta
              compact
              title="Need more AI Assistant requests today?"
              description="Plus removes the daily limit shared by the AI Assistant and Ask AI."
            />
          ) : null}
        </form>
        <p className="text-muted-foreground border-t px-4 py-3 text-xs sm:px-5">
          The assistant explains and suggests; it never changes your quizzes, tasks, answers or profile. Numbers about your preparation come from ExamForge&apos;s own analytics, not from the model.
        </p>
      </CardContent>
    </Card>
  );
}
