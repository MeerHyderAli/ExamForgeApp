import type { AIProvider } from "../types";

/**
 * Deterministic offline provider for local development and tests.
 * Produces schema-valid JSON derived from the prompt so the whole pipeline
 * (prompt → extraction → Zod → persistence) can run without any API key.
 *
 * Selected ONLY when AI_PROVIDER=mock; never used as a fallback.
 */

export const MOCK_MODEL = "mock-deterministic-v1";

export interface MockOptions {
  /** Artificial latency (ms) to make loading states visible in dev. */
  latencyMs?: number;
  /** Test hook: return raw text instead of the built-in payloads. */
  respond?: (input: { system: string; user: string }) => string;
}

export function createMockProvider(opts: MockOptions = {}): AIProvider {
  return {
    name: "mock",
    model: MOCK_MODEL,
    async complete({ messages, signal }) {
      if (opts.latencyMs) await sleep(opts.latencyMs, signal);
      if (opts.respond) return { text: opts.respond(messages), model: MOCK_MODEL };

      const field = (label: string) => new RegExp(`^${label}:\\s*(.+)$`, "m").exec(messages.user)?.[1]?.trim();
      const subject = field("Subject") ?? "the subject";
      const moduleName = field("Module") ?? "the module";

      if (/^=== STUDENT MESSAGE/m.test(messages.user)) {
        // Phase 20 assistant: echo the question and any readiness status found in the trusted context.
        const msg = (/^=== STUDENT MESSAGE[^\n]*\n([\s\S]*?)\n=== END OF STUDENT MESSAGE/m.exec(messages.user)?.[1] ?? "").trim();
        const status = /^Readiness status: (.+)$/m.exec(messages.user)?.[1]?.trim();
        const subjectLine = /^Subject: (.+)$/m.exec(messages.user)?.[1]?.trim();
        const message =
          `**Mock assistant reply** (AI_PROVIDER=mock, no external model was called).\n\n` +
          `You asked: ${msg.slice(0, 200)}\n\n` +
          (subjectLine ? `Context subject: ${subjectLine.replace(/\.$/, "")}.\n\n` : "") +
          (status ? `According to ExamForge your readiness status is **${status}**.\n\n` : "") +
          `- Point one\n- Point two`;
        const actions = subjectLine ? [{ kind: "PRACTICE_SUBJECT", moduleNumber: null }, { kind: "VIEW_READINESS", moduleNumber: null }] : [{ kind: "VIEW_PERFORMANCE", moduleNumber: null }];
        return { text: JSON.stringify({ message, actions }), model: MOCK_MODEL };
      }

      if (/^MODULE STRUCTURE/m.test(messages.user)) {
        // Phase 11C important questions: one small set per listed module.
        const numbers = [...messages.user.matchAll(/^Module (\d+): (.+)$/gm)].map((m) => ({ n: Number(m[1]), title: m[2] }));
        const modules = numbers.map(({ n, title }) => ({
          module_number: n,
          questions: [
            { question: `[Mock] Explain the key concepts of ${title} with suitable examples.`, marks: 10, priority: "very_important", confidence: 70, evidence: "Mock provider: no sources analysed." },
            { question: `[Mock] Define the main terms introduced in ${title}.`, marks: 2, priority: "frequently_asked", confidence: 60, evidence: null },
          ],
        }));
        return { text: JSON.stringify({ analysis_summary: `Mock analysis for ${subject}: the mock provider is active (AI_PROVIDER=mock); no real documents were analysed.`, modules }), model: MOCK_MODEL };
      }

      if (/NUMBER OF QUESTIONS/.test(messages.user)) {
        const count = Number(field("NUMBER OF QUESTIONS") ?? 5);
        const difficulty = field("DIFFICULTY") ?? "medium";
        const questions = Array.from({ length: count }, (_, i) => ({
          question: `[Mock ${difficulty}] Question ${i + 1} on ${moduleName} (${subject})?`,
          options: [`Option A${i + 1}`, `Option B${i + 1}`, `Option C${i + 1}`, `Option D${i + 1}`],
          correctAnswer: i % 4,
          explanation: `Option ${"ABCD"[i % 4]} is correct in this mock question; the others are distractors.`,
          topic: `${moduleName} · topic ${(i % 3) + 1}`,
        }));
        return { text: JSON.stringify({ questions }), model: MOCK_MODEL };
      }

      const marks = field("MARKS");
      const question = (/^(?:QUESTION|THE STUDENT ASKS):\s*\n(.+)$/m.exec(messages.user)?.[1] ?? "").trim();
      const base = {
        title: `Mock answer: ${question.slice(0, 80) || module}`,
        content:
          `## Overview\n\nThis is a **deterministic mock answer** for *${subject}* → *${moduleName}*.\n\n` +
          `### Question\n\n${question}\n\n### Explanation\n\n` +
          `The mock provider is active (AI_PROVIDER=mock), so no external model was called. ` +
          `Configure a real provider to receive generated content.\n\n- Point one\n- Point two\n- Point three`,
        keyPoints: ["Mock provider active", `Subject: ${subject}`, `Module: ${moduleName}`],
      };
      const payload = marks
        ? { ...base, estimatedMarksCoverage: 1 }
        : { ...base, summary: "This was a mock explanation; configure a real provider for actual content." };
      return { text: JSON.stringify(payload), model: MOCK_MODEL };
    },
  };
}

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
      },
      { once: true }
    );
  });
}
