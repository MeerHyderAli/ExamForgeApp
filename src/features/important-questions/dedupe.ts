/**
 * Deterministic duplicate detection for questions (Phase 11C). Pure and
 * dependency-free so it is unit-testable and runs identically everywhere.
 *
 *  - normalizeQuestion(): NFKC → lowercase → strip insignificant punctuation
 *    → collapse whitespace. Two questions with equal normal forms are
 *    "normalized duplicates".
 *  - similarity(): Jaccard index over word 1-grams + 2-grams (stop words
 *    removed, light stemming). ≥ NEAR_DUPLICATE_THRESHOLD is a near
 *    duplicate — enough to catch "Explain X with an example" vs
 *    "Explain X with suitable examples" without an ML dependency.
 */

export const NEAR_DUPLICATE_THRESHOLD = 0.6;

const STOP = new Set([
  "a", "an", "the", "of", "in", "on", "for", "to", "and", "or", "with", "is", "are", "be", "by", "as", "at", "its", "it",
  "that", "this", "these", "those", "any", "each", "using", "give", "also", "briefly", "brief", "suitable", "neat", "example",
  "examples", "diagram", "diagrams", "note", "short", "write", "explain", "define", "describe", "discuss", "what", "how", "why",
  "state", "list", "mention", "illustrate", "outline", "comment", "marks",
]);

const PUNCT = /[\p{P}\p{S}]+/gu;

function stem(w: string): string {
  return w.replace(/(ations?|ings?|ies|ied|es|ed|s)$/u, (m) => (w.length - m.length >= 3 ? "" : m));
}

export function normalizeQuestion(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(PUNCT, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function significantTokens(text: string): string[] {
  return normalizeQuestion(text)
    .split(" ")
    .filter((w) => w && !STOP.has(w) && w.length > 1)
    .map(stem)
    .filter(Boolean);
}

function shingles(tokens: string[]): Set<string> {
  const out = new Set<string>(tokens);
  for (let i = 0; i + 1 < tokens.length; i++) out.add(`${tokens[i]} ${tokens[i + 1]}`);
  return out;
}

/** 0..1 similarity of two questions. */
export function similarity(a: string, b: string): number {
  const ta = significantTokens(a);
  const tb = significantTokens(b);
  if (ta.length === 0 || tb.length === 0) return normalizeQuestion(a) === normalizeQuestion(b) ? 1 : 0;
  const sa = shingles(ta);
  const sb = shingles(tb);
  let inter = 0;
  for (const s of sa) if (sb.has(s)) inter++;
  const union = sa.size + sb.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function isNearDuplicate(a: string, b: string, threshold = NEAR_DUPLICATE_THRESHOLD): boolean {
  return normalizeQuestion(a) === normalizeQuestion(b) || similarity(a, b) >= threshold;
}

export interface DedupeCandidate<T> {
  item: T;
  moduleId: string;
  question: string;
}

export interface DedupeResult<T> {
  kept: T[];
  skipped: { item: T; reason: "exact" | "normalized" | "near_duplicate" | "existing"; against?: string }[];
}

/**
 * Remove duplicates inside `candidates` (across the whole subject for
 * exact/normalized matches; within the same module for near duplicates)
 * and against `existing` active questions of the same module.
 */
export function dedupeQuestions<T>(
  candidates: DedupeCandidate<T>[],
  existing: { moduleId: string; question: string }[],
  threshold = NEAR_DUPLICATE_THRESHOLD
): DedupeResult<T> {
  const kept: DedupeCandidate<T>[] = [];
  const skipped: DedupeResult<T>["skipped"] = [];
  const seenExact = new Set<string>();
  const seenNorm = new Set<string>();
  const existingByModule = new Map<string, string[]>();
  const existingNorm = new Map<string, string>();
  for (const e of existing) {
    existingByModule.set(e.moduleId, [...(existingByModule.get(e.moduleId) ?? []), e.question]);
    existingNorm.set(normalizeQuestion(e.question), e.question);
  }

  for (const c of candidates) {
    const raw = c.question.trim();
    const norm = normalizeQuestion(raw);
    if (seenExact.has(raw)) {
      skipped.push({ item: c.item, reason: "exact" });
      continue;
    }
    if (seenNorm.has(norm)) {
      skipped.push({ item: c.item, reason: "normalized" });
      continue;
    }
    // Exact/normalized matches against curated questions are subject-wide (a
    // question must not reappear under another module); near matches are
    // module-scoped because sibling modules can legitimately share phrasing.
    const existingExact = existingNorm.get(norm);
    if (existingExact !== undefined) {
      skipped.push({ item: c.item, reason: "existing", against: existingExact });
      seenNorm.add(norm);
      continue;
    }
    const near = kept.find((k) => k.moduleId === c.moduleId && similarity(k.question, raw) >= threshold);
    if (near) {
      skipped.push({ item: c.item, reason: "near_duplicate", against: near.question });
      continue;
    }
    const clash = (existingByModule.get(c.moduleId) ?? []).find((q) => isNearDuplicate(q, raw, threshold));
    if (clash) {
      skipped.push({ item: c.item, reason: "existing", against: clash });
      continue;
    }
    seenExact.add(raw);
    seenNorm.add(norm);
    kept.push(c);
  }
  return { kept: kept.map((k) => k.item), skipped };
}
