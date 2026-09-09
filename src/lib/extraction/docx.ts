import mammoth from "mammoth";

import { ExtractionError, type ExtractedText } from "./types";

/**
 * DOCX text via `mammoth` (BSD-2, typed, pure JS, no native deps). We use
 * the supported `convertToHtml` API and flatten the semantic HTML ourselves,
 * because raw-text mode loses structure that matters academically:
 * headings stay on their own line, list items are numbered / dashed, table
 * cells are joined with " | " per row, paragraphs are blank-line separated.
 * Word styling (fonts, colours) is intentionally discarded.
 */
export async function extractDocxText(bytes: Uint8Array): Promise<ExtractedText> {
  let html: string;
  try {
    const result = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
    html = result.value;
  } catch (cause) {
    throw new ExtractionError("invalid_document", "The DOCX file could not be read.", cause);
  }
  return { text: htmlToText(html), pageCount: null };
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Minimal, dependency-free flattening of mammoth's tidy HTML subset. */
export function htmlToText(html: string): string {
  let out = "";
  const listStack: { ordered: boolean; n: number }[] = [];
  let cellDepth = 0;
  const re = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/gi;
  let m: RegExpExecArray | null;
  const nl = (count = 1) => {
    const trailing = out.length - out.replace(/\n+$/, "").length;
    if (trailing < count) out += "\n".repeat(count - trailing);
  };
  while ((m = re.exec(html))) {
    if (m[4] !== undefined) {
      out += decodeEntities(m[4]).replace(/\s+/g, " ");
      continue;
    }
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase();
    switch (tag) {
      case "p":
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        if (cellDepth > 0) {
          if (closing && !/[\s|]$/.test(out)) out += " ";
        } else nl(2);
        break;
      case "br":
        out += "\n";
        break;
      case "ol":
      case "ul":
        if (!closing) listStack.push({ ordered: tag === "ol", n: 0 });
        else listStack.pop();
        nl(closing && listStack.length === 0 ? 2 : 1);
        break;
      case "li": {
        if (closing) {
          nl(1);
          break;
        }
        nl(1);
        const list = listStack[listStack.length - 1];
        const indent = "  ".repeat(Math.max(0, listStack.length - 1));
        if (list?.ordered) out += `${indent}${++list.n}. `;
        else out += `${indent}- `;
        break;
      }
      case "table":
        nl(2);
        break;
      case "tr":
        if (closing) {
          out = out.replace(/ \| $/, "");
          nl(1);
        }
        break;
      case "td":
      case "th":
        if (closing) {
          cellDepth--;
          out = out.replace(/ +$/, "") + " | ";
        } else cellDepth++;
        break;
      default:
        break; // inline tags (strong/em/a/sup/sub/img…) contribute nothing themselves
    }
  }
  return out
    .split("\n")
    .map((l) => l.replace(/\s+$/, "").replace(/^ +(?=\S)/, (s) => s))
    .join("\n")
    .trim();
}
