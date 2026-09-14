/**
 * Phase 30 — landing page as a production entry point.
 *
 * Guards the Phase 2 cleanup (the obsolete "Phase 2 complete — authentication
 * ready" badge) against reappearing, and pins the properties that make `/` a
 * safe, fast, honest public page.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const raw = readFileSync("src/app/page.tsx", "utf8");

/**
 * Comments are stripped before assertion. Explanatory comments legitimately
 * *name* the things these tests forbid (e.g. "no `use client`"), so matching
 * raw source would fail on the documentation rather than on real code.
 */
const source = raw
  .replace(/\/\*[\s\S]*?\*\//g, " ")
  .replace(/^\s*\/\/.*$/gm, " ")
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, " ");

describe("Phase 30 — obsolete Phase 2 landing content is gone", () => {
  it("contains no development phase/status messaging", () => {
    assert.doesNotMatch(source, /Phase\s*\d+\s*complete/i);
    assert.doesNotMatch(source, /authentication ready/i);
    // The badge was the only consumer of <Badge> here; the import must go too,
    // so the removal is real rather than visually hidden.
    assert.doesNotMatch(source, /from "@\/components\/ui\/badge"/);
  });

  it("does not hide obsolete content with CSS instead of deleting it", () => {
    assert.doesNotMatch(source, /hidden[^\n]*Phase\s*\d/i);
    assert.doesNotMatch(source, /display:\s*none/i);
  });

  it("keeps the real authentication entry points intact", () => {
    assert.match(source, /href="\/auth\/signup"/);
    assert.match(source, /href="\/auth\/login"/);
  });
});

describe("Phase 30 — landing page rendering cost", () => {
  it("is a server component that ships no page-level client JavaScript", () => {
    assert.doesNotMatch(source, /"use client"/);
    assert.doesNotMatch(source, /useState|useEffect|useRef|onClick=/);
  });

  it("uses inline icons rather than image assets above the fold", () => {
    // Avoids an extra network request and the layout shift an unsized image
    // would cause at LCP.
    assert.doesNotMatch(source, /<img\b|next\/image/);
  });

  it("carries the CSP nonce on its JSON-LD script tag", () => {
    // The CSP has no 'unsafe-inline' for scripts, so an un-nonced inline
    // script would be silently blocked in production.
    assert.match(source, /nonce=\{nonce\}/);
    assert.match(source, /application\/ld\+json/);
  });
});

describe("Phase 30 — landing page content honesty", () => {
  it("makes no fabricated social-proof or partnership claim", () => {
    assert.doesNotMatch(
      source,
      /\btestimonial|\btrusted by\b|\d[\d,]*\+?\s*(students|users|colleges)\b|rated\s*\d|\bguarantee\b|partnership|endorsed/i
    );
  });

  it("makes no official-VTU results or ranking claim (Phase 29 NO-GO)", () => {
    // Ranking vocabulary is banned outright — there is no honest use of it here.
    assert.doesNotMatch(source, /rank list|university rank|class rank|your rank|percentile/i);
    // "official VTU results" may appear ONLY inside the disclaimer that we do
    // not provide them. Strip that exact phrasing, then require the claim to
    // be absent from everything that remains.
    const withoutDisclaimer = source.replace(
      /(do not|does not|never)[^.]{0,40}official VTU results/gi,
      " "
    );
    assert.doesNotMatch(withoutDisclaimer, /official VTU (result|rank)/i);
    // …and the disclaimer itself must actually be present.
    assert.match(source, /do not look up official VTU results/i);
  });

  it("states the privacy position on USNs", () => {
    assert.match(source, /never ask for a USN/i);
  });
});

describe("Phase 30 — landing page accessibility structure", () => {
  it("has exactly one h1", () => {
    assert.equal((source.match(/<h1\b/g) ?? []).length, 1);
  });

  it("gives every section an accessible name tied to a real heading", () => {
    const labelled = [...source.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
    assert.ok(labelled.length >= 3, "expected multiple labelled landmark sections");
    for (const id of labelled) {
      assert.match(source, new RegExp(`id="${id}"`), `no heading with id="${id}"`);
    }
  });

  it("marks decorative icons aria-hidden", () => {
    const icons = (source.match(/<Icon\b|<GraduationCap\b/g) ?? []).length;
    const hidden = (source.match(/aria-hidden="true"/g) ?? []).length;
    assert.ok(hidden >= icons, "every decorative icon must be aria-hidden");
  });

  it("provides the main landmark the skip link targets", () => {
    assert.match(source, /id="main"/);
  });
});
