import { countWords } from "./normalize";

/**
 * Deterministic extraction-usability score, 0–100 (Phase 11B). It answers
 * "is this text usable / did native extraction actually work?" — NOT
 * "is it academically accurate". Explainable signals only; no AI.
 */
export interface QualityReport {
  score: number;
  characters: number;
  words: number;
  /** Share of letters among non-space characters. */
  alphaRatio: number;
  /** Share of printable characters. */
  printableRatio: number;
  /** Share of words that look like real words (2–30 letters/digits). */
  meaningfulWordRatio: number;
  /** Longest run of one repeated symbol, relative to length. */
  repetitionRatio: number;
  reasons: string[];
}

const PRINTABLE = /[\p{L}\p{N}\p{P}\p{S}\s]/u;
const REPLACEMENT_LIKE = /[\ufffd\u25a1\u25a0\u2610\u2751\ufffc]/g; // �, □, ■, ☐, ❑, object replacement

export function scoreTextQuality(text: string, opts: { minCharacters: number }): QualityReport {
  const reasons: string[] = [];
  const t = text.trim();
  const characters = t.length;
  const words = countWords(t);
  if (characters === 0) return { score: 0, characters, words, alphaRatio: 0, printableRatio: 0, meaningfulWordRatio: 0, repetitionRatio: 1, reasons: ["empty"] };

  const nonSpace = t.replace(/\s/g, "");
  const letters = (nonSpace.match(/\p{L}/gu) ?? []).length;
  const alphaRatio = nonSpace.length ? letters / nonSpace.length : 0;
  let printable = 0;
  for (const ch of t) if (PRINTABLE.test(ch)) printable++;
  const garbageMarks = (t.match(REPLACEMENT_LIKE) ?? []).length;
  const printableRatio = Math.max(0, (printable - garbageMarks) / Math.max(1, [...t].length));

  const tokens = t.split(/\s+/);
  const meaningful = tokens.filter((w) => /^[\p{L}\p{N}][\p{L}\p{N}'’.,;:()\-]{0,29}$/u.test(w) && /\p{L}|\p{N}/u.test(w)).length;
  const meaningfulWordRatio = tokens.length ? meaningful / tokens.length : 0;

  let longestRun = 1;
  let run = 1;
  for (let i = 1; i < nonSpace.length; i++) {
    run = nonSpace[i] === nonSpace[i - 1] ? run + 1 : 1;
    if (run > longestRun) longestRun = run;
  }
  const repetitionRatio = nonSpace.length ? longestRun / nonSpace.length : 1;

  // Weighted, then hard penalties.
  let score = 100 * (0.35 * alphaRatio + 0.25 * printableRatio + 0.3 * meaningfulWordRatio + 0.1 * (1 - repetitionRatio));
  if (characters < opts.minCharacters) {
    score *= Math.max(0.1, characters / opts.minCharacters);
    reasons.push("too_short");
  }
  if (words < 20) {
    score *= Math.max(0.2, words / 20);
    reasons.push("few_words");
  }
  if (alphaRatio < 0.4) reasons.push("low_alpha_ratio");
  if (printableRatio < 0.9) reasons.push("unprintable_characters");
  if (meaningfulWordRatio < 0.5) reasons.push("garbage_tokens");
  if (repetitionRatio > 0.2) reasons.push("repeated_symbols");
  if (garbageMarks / Math.max(1, nonSpace.length) > 0.05) {
    score *= 0.3;
    reasons.push("replacement_glyphs");
  }
  const sq = Math.round(Math.min(100, Math.max(0, score)));
  return { score: sq, characters, words, alphaRatio, printableRatio, meaningfulWordRatio, repetitionRatio, reasons };
}

export function isUsableText(report: QualityReport, minScore: number): boolean {
  return report.score >= minScore;
}
