import Link from "next/link";
import { ArrowRight, Bot, UserRound } from "lucide-react";

import { Markdown } from "@/components/ask/markdown";
import { Button } from "@/components/ui/button";
import type { AssistantAction, AssistantSource } from "@/features/assistant/types";
import { cn } from "@/lib/utils";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions?: readonly AssistantAction[];
  sources?: readonly AssistantSource[];
}

/**
 * One conversation turn. Assistant Markdown goes through the same safe
 * renderer as Ask (no raw HTML, no remote images, http(s) links only); user
 * text is rendered as plain text. Role is conveyed by label + icon, not colour.
 */
export function AssistantMessage({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <li
      className={cn("flex gap-3", isUser && "flex-row-reverse")}
      data-role={message.role}
      aria-label={isUser ? "You said" : "Assistant said"}
    >
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", isUser ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")} aria-hidden="true">
        {isUser ? <UserRound className="size-4" /> : <Bot className="size-4" />}
      </span>
      <div className={cn("min-w-0 max-w-[85%] space-y-3 rounded-2xl border px-4 py-3", isUser ? "bg-primary/5" : "bg-card")}>
        <p className="text-muted-foreground text-xs font-medium">{isUser ? "You" : "Assistant"}</p>
        {isUser ? <p className="text-[15px] leading-7 whitespace-pre-wrap">{message.content}</p> : <Markdown content={message.content} />}
        {!isUser && message.actions && message.actions.length > 0 ? (
          <div className="space-y-1.5" data-assistant-actions>
            <p className="text-muted-foreground text-xs">Suggested next steps (you choose — nothing happens automatically)</p>
            <ul className="flex flex-wrap gap-2">
              {message.actions.map((a) => (
                <li key={a.href}>
                  <Button asChild size="sm" variant="outline">
                    <Link href={a.href} data-action-kind={a.kind}>
                      {a.label}
                      <ArrowRight aria-hidden="true" />
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {!isUser && message.sources && message.sources.length > 0 ? (
          <p className="text-muted-foreground text-xs" data-assistant-sources>
            Based on your ExamForge data from{" "}
            {message.sources.map((s, i) => (
              <span key={s.kind}>
                {i > 0 ? (i === message.sources!.length - 1 ? " and " : ", ") : ""}
                <Link href={s.href} className="text-primary underline underline-offset-4">
                  {s.label}
                </Link>
              </span>
            ))}
            .
          </p>
        ) : null}
      </div>
    </li>
  );
}
