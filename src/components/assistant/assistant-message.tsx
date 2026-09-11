import Link from "next/link";
import { ArrowRight, Bot, Database, UserRound } from "lucide-react";

import { Markdown } from "@/components/ask/markdown";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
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
      <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full", isUser ? "bg-primary text-primary-foreground" : "bg-discovery-soft text-discovery")} aria-hidden="true">
        {isUser ? <UserRound className="size-4" /> : <Bot className="size-4" />}
      </span>
      <div className={cn("fade-in min-w-0 max-w-[88%] space-y-3 px-4 py-3 sm:max-w-[80%]", isUser ? "bg-primary text-primary-foreground rounded-2xl rounded-tr-md" : "bg-card elevation-1 rounded-2xl rounded-tl-md border")}>
        <div className="flex items-center justify-between gap-3">
          <p className={cn("text-xs font-medium", isUser ? "text-primary-foreground/80" : "text-muted-foreground")}>{isUser ? "You" : "Assistant"}</p>
          {!isUser ? <CopyButton text={message.content} label="Copy reply" /> : null}
        </div>
        {isUser ? <p className="text-[15px] leading-7 whitespace-pre-wrap">{message.content}</p> : <Markdown content={message.content} />}
        {!isUser && message.actions && message.actions.length > 0 ? (
          <div className="space-y-1.5" data-assistant-actions>
            <p className="text-muted-foreground text-xs">Suggested next steps (you choose — nothing happens automatically)</p>
            <ul className="grid gap-2 sm:grid-cols-2">
              {message.actions.map((a) => (
                <li key={a.href}>
                  <Button asChild variant="outline" className="h-auto w-full justify-between rounded-xl px-3.5 py-2.5 text-left whitespace-normal">
                    <Link href={a.href} data-action-kind={a.kind}>
                      <span className="min-w-0 text-sm font-medium">{a.label}</span>
                      <ArrowRight aria-hidden="true" className="shrink-0" />
                    </Link>
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {!isUser && message.sources && message.sources.length > 0 ? (
          <div className="space-y-1.5" data-assistant-sources>
            <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
              <Database className="size-3.5" aria-hidden="true" />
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
            <ul className="flex flex-wrap gap-1.5">
              {message.sources.map((s) => (
                <li key={s.kind}>
                  <Link href={s.href} className="bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:ring-ring/50 inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs outline-none focus-visible:ring-[3px]" data-source-kind={s.kind}>
                    {s.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </li>
  );
}
