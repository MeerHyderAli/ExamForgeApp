import { normalizeSearchText } from "./normalize";
import type { AcademicSearchResult } from "./types";

export const SEARCH_SCORE = {
  exact: 400,
  prefix: 300,
  token: 200,
  substring: 100,
  none: 0,
} as const;

export type SearchMatchKind = keyof typeof SEARCH_SCORE;

export interface ScoredSearchMatch {
  score: number;
  kind: SearchMatchKind;
}

function tokens(value: string): string[] {
  return value.split(" ").filter(Boolean);
}

/**
 * Deterministic score over already-safe metadata fields.
 * exact > prefix > token containment > substring > no match.
 */
export function scoreSearchFields(query: string, fields: readonly (string | number | null | undefined)[]): ScoredSearchMatch {
  const q = normalizeSearchText(query);
  if (!q) return { score: SEARCH_SCORE.none, kind: "none" };
  const normalizedFields = fields.map((field) => normalizeSearchText(field == null ? "" : String(field))).filter(Boolean);
  if (normalizedFields.some((field) => field === q)) return { score: SEARCH_SCORE.exact, kind: "exact" };
  if (normalizedFields.some((field) => field.startsWith(q) || tokens(field).some((token) => token.startsWith(q)))) return { score: SEARCH_SCORE.prefix, kind: "prefix" };
  const queryTokens = tokens(q);
  if (queryTokens.length > 0 && normalizedFields.some((field) => {
    const fieldTokens = new Set(tokens(field));
    return queryTokens.every((token) => fieldTokens.has(token));
  })) return { score: SEARCH_SCORE.token, kind: "token" };
  if (normalizedFields.some((field) => field.includes(q))) return { score: SEARCH_SCORE.substring, kind: "substring" };
  return { score: SEARCH_SCORE.none, kind: "none" };
}

const TYPE_ORDER: Record<AcademicSearchResult["type"], number> = {
  subject: 0,
  note: 1,
  pyq: 2,
  "important-question": 3,
  answer: 4,
};

function createdValue(value: string | null): number {
  if (!value) return 0;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

export function sortAcademicSearchResults(results: readonly AcademicSearchResult[]): AcademicSearchResult[] {
  return [...results].sort((a, b) =>
    b.score - a.score
    || TYPE_ORDER[a.type] - TYPE_ORDER[b.type]
    || a.tieBreaker.localeCompare(b.tieBreaker)
    || createdValue(b.createdAt) - createdValue(a.createdAt)
    || a.title.localeCompare(b.title)
    || a.id.localeCompare(b.id)
  );
}
