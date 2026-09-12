/**
 * Text normalisation (Phase 11B). Deterministic clean-up of extractor
 * output that keeps academic structure — headings, numbering, module
 * names, paragraph breaks — while removing extraction noise.
 *
 * Page boundaries arrive as form feeds (\f). Page furniture repeated on
 * most pages (headers/footers, "Page 3 of 12") is removed; the rest is
 * joined with blank lines.
 */

const CONTROL = /[\u0000-\u0008\u000b\u000e-\u001f\u007f-\u009f\ufeff\ufffd]/g;
const PAGE_NUMBER_LINE = /^\s*(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?\s*$/i;
const BULLET = /^[\u2022\u25cf\u25aa\u25e6\u2023\u2043\u2219]\s*/;

function normaliseLine(line: string): string {
  return line
    .replace(/\t/g, " ")
    .replace(/[ \u00a0\u2000-\u200b\u202f\u205f\u3000]+/g, " ")
    .replace(BULLET, "- ")
    .replace(/^\s*(\d{1,3})\s*[.)]\s+/, "$1. ") // "1 .  Explain" → "1. Explain"
    .replace(/^\s*([a-z])\s*[.)]\s+/i, "$1) ")
    .trim();
}

/** Edge lines that appear on ≥ 60 % of pages (min 3 pages) are page furniture. */
function repeatedLines(pages: string[][]): Set<string> {
  if (pages.length < 3) return new Set();
  const counts = new Map<string, number>();
  for (const page of pages) {
    // Only the edges of a page can be headers/footers; body text repeated
    // across pages (e.g. a recurring rubric) must survive.
    const nonEmpty = page.filter(Boolean);
    const edges = nonEmpty.length <= 6 ? nonEmpty : [...nonEmpty.slice(0, 3), ...nonEmpty.slice(-3)];
    for (const l of new Set(edges.map((x) => x.toLowerCase()))) {
      if (l.length < 4 || l.length > 120) continue;
      counts.set(l, (counts.get(l) ?? 0) + 1);
    }
  }
  const threshold = Math.ceil(pages.length * 0.6);
  return new Set([...counts].filter(([, c]) => c >= threshold).map(([l]) => l));
}

export function normalizeText(raw: string): string {
  const unicode = raw.normalize("NFC").replace(CONTROL, "").replace(/\r\n?/g, "\n");
  const pages = unicode
    .split("\f")
    .map((p) => p.split("\n").map(normaliseLine))
    .filter((lines) => lines.some(Boolean));

  const furniture = repeatedLines(pages);
  const out: string[] = [];
  for (const page of pages) {
    let blank = true;
    for (const line of page) {
      if (!line) {
        if (!blank) out.push("");
        blank = true;
        continue;
      }
      if (PAGE_NUMBER_LINE.test(line) || furniture.has(line.toLowerCase())) continue;
      // Re-join words hyphenated across a line break ("equa-\ntion").
      const prev = out[out.length - 1];
      if (prev && /[a-z]-$/.test(prev) && /^[a-z]/.test(line)) {
        out[out.length - 1] = prev.slice(0, -1) + line;
        continue;
      }
      out.push(line);
      blank = false;
    }
    if (!blank) out.push("");
    blank = true;
  }
  return out
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function countWords(text: string): number {
  const m = text.match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu);
  return m ? m.length : 0;
}
