"use client";

import { useId, useRef, useState, useTransition } from "react";
import { AlertCircle, Loader2, SendHorizontal } from "lucide-react";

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
}: {
  selection: AssistantSelection;
  starterPrompts: readonly string[];
  initialUsage: AiUsageStatus | null;
}) {
  const ids = { input: useId(), hint: useId(), status: useId(), log: useId() };
  const [draft, setDraft] = useState("");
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
    <Card>
      <CardContent className="space-y-5 p-4 sm:p-6">
        <section aria-labelledby={ids.log} className="space-y-4">
          <h2 id={ids.log} className="sr-only">
            Conversation
          </h2>
          {messages.length === 0 ? (
            <div className="space-y-3" data-assistant-empty>
              <p className="text-muted-foreground text-sm">Ask anything about your VTU subjects. Try one of these to start:</p>
              <ul className="flex flex-wrap gap-2" aria-label="Starter prompts">
                {starterPrompts.map((p) => (
                  <li key={p}>
                    <Button type="button" variant="secondary" size="sm" onClick={() => send(p)} disabled={pending || limitReached} data-starter-prompt>
                      {p}
                    </Button>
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
          <p id={ids.status} role="status" aria-live="polite" className="text-muted-foreground flex min-h-5 items-center gap-2 text-sm">
            {pending ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Thinking…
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

        <form onSubmit={onSubmit} className="space-y-3" aria-describedby={ids.hint}>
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
                    ? `${usage.remaining} of ${usage.limit} AI requests left today (shared with Ask AI). Ctrl/⌘+Enter to send.`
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
        </form>
        <p className="text-muted-foreground text-xs">
          The assistant explains and suggests; it never changes your quizzes, tasks, answers or profile. Numbers about your preparation come from ExamForge&apos;s own analytics, not from the model.
        </p>
      </CardContent>
    </Card>
  );
}
