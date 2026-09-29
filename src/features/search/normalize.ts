export const SEARCH_QUERY_MIN_LENGTH = 2;
export const SEARCH_QUERY_MAX_LENGTH = 100;

export type NormalizedQueryResult =
  | { ok: true; raw: string; normalized: string }
  | { ok: false; raw: string; normalized: string; reason: "empty" | "too_short" | "too_long" };

/**
 * Deterministic text normalization for Phase 40 search.
 *
 * This is metadata/text matching only. It deliberately does not implement
 * fuzzy matching, semantic similarity, stemming, embeddings, or AI ranking.
 */
export function normalizeSearchText(input: string | null | undefined): string {
  return (input ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/[!"#$%&'()*+,./:;<=>?@[\\\]^_`{|}~\-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeSearchQuery(input: string | string[] | null | undefined): NormalizedQueryResult {
  const raw = (Array.isArray(input) ? input[0] : input) ?? "";
  const trimmed = raw.trim();
  const normalized = normalizeSearchText(trimmed);
  if (!normalized) return { ok: false, raw: trimmed, normalized, reason: "empty" };
  if (normalized.length < SEARCH_QUERY_MIN_LENGTH) return { ok: false, raw: trimmed, normalized, reason: "too_short" };
  if (normalized.length > SEARCH_QUERY_MAX_LENGTH) return { ok: false, raw: trimmed, normalized, reason: "too_long" };
  return { ok: true, raw: trimmed, normalized };
}

/** Escape LIKE wildcards for any future PostgREST `ilike` narrowing. */
export function escapeLikeLiteral(term: string): string {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`);
}
