import Link from "next/link";
import { ArrowRight, Bot, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { STARTER_PROMPTS } from "@/features/assistant/constants";

/**
 * "Ask anything" entry to the AI Learning Assistant. Plain GET form so the
 * prompt lands in /assistant (no client JS, no provider call from here).
 */
export function AssistantWidget() {
  return (
    <Card className="h-full" data-assistant-widget>
      <CardContent className="flex h-full flex-col gap-4">
        <div className="flex items-start gap-3">
          <span className="bg-discovery-soft text-discovery flex size-10 shrink-0 items-center justify-center rounded-xl">
            <Bot className="size-5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-card-title font-semibold">AI Learning Assistant</h2>
            <p className="text-muted-foreground text-sm">Explain a concept, or make sense of your preparation.</p>
          </div>
        </div>
        <form action="/assistant" method="get" className="flex gap-2">
          <label htmlFor="dash-assistant-q" className="sr-only">
            Ask the assistant
          </label>
          <input id="dash-assistant-q" name="q" placeholder="Ask anything about your subjects…" className="border-input bg-card placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/40 h-10 min-w-0 flex-1 rounded-lg border px-3.5 text-sm outline-none focus-visible:ring-[3px] dark:bg-input/20" />
          <Button type="submit" aria-label="Ask">
            <ArrowRight aria-hidden="true" />
          </Button>
        </form>
        <ul className="flex flex-wrap gap-2" aria-label="Suggested prompts">
          {STARTER_PROMPTS.none.map((p) => (
            <li key={p}>
              <Button asChild variant="secondary" size="sm">
                <Link href={`/assistant?q=${encodeURIComponent(p)}`}>
                  <Sparkles aria-hidden="true" />
                  {p}
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
