import type { AssistantActionKind } from "@/lib/ai";
import type { AiUsageStatus } from "@/lib/ai";

import type { AssistantErrorCode } from "./errors";

/** Validated selection shown to the student and used to scope the context. */
export interface AssistantSubjectOption {
  readonly id: string;
  readonly name: string;
  readonly code: string | null;
  readonly modules: readonly { readonly id: string; readonly name: string; readonly number: number }[];
}

export interface AssistantSelection {
  readonly subject: AssistantSubjectOption | null;
  readonly module: AssistantSubjectOption["modules"][number] | null;
}

/** One app action the assistant recommends. `href` is always server-built (Phase 17). */
export interface AssistantAction {
  readonly kind: AssistantActionKind;
  readonly label: string;
  readonly href: string;
}

/** Which trusted ExamForge systems contributed facts to a reply (never model-claimed). */
export type AssistantSourceKind = "performance" | "readiness" | "study_plan" | "important_questions" | "resources";

export interface AssistantSource {
  readonly kind: AssistantSourceKind;
  readonly label: string;
  readonly href: string;
}

export interface AssistantReply {
  readonly message: string;
  readonly actions: readonly AssistantAction[];
  readonly sources: readonly AssistantSource[];
  readonly createdAt: string;
}

export type AssistantResult =
  | { ok: true; reply: AssistantReply; usage: AiUsageStatus }
  | { ok: false; code: AssistantErrorCode; message: string; usage?: AiUsageStatus };

/** Server-rendered initial state of /assistant. */
export interface AssistantPageModel {
  readonly subjects: readonly AssistantSubjectOption[];
  readonly selection: AssistantSelection;
  readonly starterPrompts: readonly string[];
  readonly usage: AiUsageStatus | null;
}
