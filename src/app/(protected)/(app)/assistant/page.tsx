import type { Metadata } from "next";

import { AssistantChat } from "@/components/assistant/assistant-chat";
import { AssistantHeader } from "@/components/assistant/assistant-header";
import { AssistantScope } from "@/components/assistant/assistant-scope";
import { getAssistantPageModel } from "@/features/assistant/core";
import { requireOnboardedUser } from "@/features/profile/guards";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = {
  title: "AI Learning Assistant",
};

/**
 * /assistant — Phase 20. Server page → requireOnboardedUser() → authorised
 * subject tree → Phase 17 validation of ?subject/?module → client chat panel.
 * Every turn is a server action; the browser never holds performance,
 * readiness or plan facts as inputs — only the message and validated ids.
 */
export default async function AssistantPage({ searchParams }: PageProps<"/assistant">) {
  const { user, profile } = await requireOnboardedUser();
  const academic = profile.academic;
  const db = await createClient();
  const params = await searchParams;

  const model = await getAssistantPageModel({ db, user: { id: user.id }, profile }, params);

  return (
    <div className="page-container max-w-4xl space-y-6">
      <AssistantHeader academic={academic} />
      <AssistantScope subjects={model.subjects} selection={model.selection} />
      <AssistantChat key={`${model.selection.subject?.id ?? "all"}:${model.selection.module?.id ?? "-"}`} selection={model.selection} starterPrompts={model.starterPrompts} initialUsage={model.usage} initialDraft={typeof params.q === "string" ? params.q : ""} />
    </div>
  );
}
