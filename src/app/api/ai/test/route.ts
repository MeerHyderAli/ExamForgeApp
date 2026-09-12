import "server-only";

import { NextResponse } from "next/server";

import { createClient } from "@/lib/supabase/server";
import {
  AIError,
  AIInputError,
  aiHealthCheck,
  checkAiUsage,
  describeAiConfig,
  generateAnswer,
  generateQuiz,
  toUserMessage,
} from "@/lib/ai";

/**
 * Developer-only AI smoke test.
 *
 *   GET  /api/ai/test            → config summary (no keys) + health check
 *   POST /api/ai/test            → run a real generation through the chain
 *        body: { "kind": "answer" | "quiz", "mode"?: "exam"|"learn",
 *                "marks"?: 2|5|10, "difficulty"?: "easy"|"medium"|"hard",
 *                "questionCount"?: number, "question"?: string,
 *                "subject"?: string, "module"?: string }
 *
 * Guards: 404 in production, 401 without a Supabase session. Responses
 * never include API keys or raw provider payloads — only the validated
 * result and execution metadata. Does NOT record usage (it is a test).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function guard() {
  if (process.env.NODE_ENV === "production") {
    return { response: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  return { user, supabase };
}

export async function GET() {
  const g = await guard();
  if ("response" in g) return g.response;
  try {
    const config = describeAiConfig();
    const health = aiHealthCheck();
    const usage = {
      answer: await checkAiUsage(g.supabase, g.user.id, "answer"),
      quiz: await checkAiUsage(g.supabase, g.user.id, "quiz"),
    };
    return NextResponse.json({ ok: true, config, health, usage });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(req: Request) {
  const g = await guard();
  if ("response" in g) return g.response;

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const context = {
    subject: typeof body.subject === "string" ? body.subject : "Python Programming",
    module: typeof body.module === "string" ? body.module : "Module 1: Python Basics",
  };

  try {
    if (body.kind === "quiz") {
      const { data, meta } = await generateQuiz({
        difficulty: (body.difficulty as "easy" | "medium" | "hard") ?? "medium",
        questionCount: typeof body.questionCount === "number" ? body.questionCount : 5,
        context,
      });
      return NextResponse.json({ ok: true, meta, questions: data.questions });
    }
    const { data, meta } = await generateAnswer({
      question: typeof body.question === "string" ? body.question : "Explain list comprehensions in Python with an example.",
      marks: (body.marks as 2 | 5 | 10) ?? 5,
      mode: (body.mode as "exam" | "learn") ?? "exam",
      context,
    });
    return NextResponse.json({ ok: true, meta, answer: data });
  } catch (err) {
    return errorResponse(err);
  }
}

function errorResponse(err: unknown) {
  if (err instanceof AIInputError) {
    return NextResponse.json({ ok: false, kind: "input", issues: err.issues }, { status: 400 });
  }
  if (err instanceof AIError) {
    // Developer diagnostics: kind/provider/status only — never keys or raw bodies.
    return NextResponse.json(
      {
        ok: false,
        kind: err.kind,
        provider: err.provider,
        status: err.status,
        detail: err.detail,
        message: err.message,
        userMessage: toUserMessage(err),
      },
      { status: err.kind === "configuration" ? 500 : 503 }
    );
  }
  console.error("[ai:test] unexpected error", err);
  return NextResponse.json({ ok: false, kind: "unknown", userMessage: toUserMessage(err) }, { status: 500 });
}
