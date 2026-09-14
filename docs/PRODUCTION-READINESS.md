# Production Readiness (Phase 30)

> Stabilization, frontend performance, SEO and production-configuration status.
> **No new product features were added.** Measurements in this document were taken
> on **2026-09-14** against a real `next start` production build in the sandbox.
>
> Honesty rule for this document: anything not actually executed is marked
> **BLOCKED** or **NOT TESTED**. No Lighthouse score, browser result, or real
> provider result is claimed anywhere, because no browser or credential was
> available.

---

## 1. Summary

| Area | Status |
|---|---|
| Obsolete Phase 2 landing content | ✅ Removed (component, text, import, guarded by tests) |
| Landing page | ✅ Rebuilt as a real product page, fully server-rendered |
| SEO (metadata, canonical, OG, JSON-LD) | ✅ Implemented for the 5 public routes |
| `sitemap.xml` / `robots.txt` | ✅ Implemented, allowlist-driven, verified over HTTP |
| Private-route indexing | ✅ Fail-closed `noindex` default; verified over HTTP |
| Security posture | ✅ Re-verified; unchanged and not weakened |
| Automated regression | ✅ 777/777 Node·SSR (39 runners) + 104/104 DB·RLS |
| Production smoke | ✅ 155/155 (was 151; +4 SEO checks) |
| Real infrastructure (Supabase/R2/Razorpay/AI) | ⛔ **BLOCKED** — no credentials in sandbox |
| Browser / Lighthouse / a11y / responsive | ⛔ **BLOCKED** — no browser or tooling in sandbox |

**Recommendation: technically ready to deploy to a staging environment.** The
remaining gates are external (credentials, a browser, and a legal/privacy review),
not code.

---

## 2. Phase 2 landing-page cleanup

The landing page rendered a `<Badge>` reading **"Phase 2 complete — authentication
ready"** — development status messaging visible to every public visitor and to
crawlers.

**Removed completely**, not hidden: the badge JSX, its text, and the now-unused
`Badge` and `Separator` imports. Authentication itself is untouched — `/auth/signup`
and `/auth/login` remain the primary CTAs.

Regression-guarded by `src/app/__tests__/landing-page.test.tsx`, which fails if
`/Phase \d+ complete/i`, `/authentication ready/i`, or a re-added `Badge` import
appears, and separately asserts the content was not merely CSS-hidden.

---

## 3. Landing page

Rebuilt as a production entry point with four sections: hero + CTA, who it is for,
six real capabilities, closing CTA.

**Performance properties** (all verified by test and by HTTP measurement):

- **Server component.** No `"use client"`, no state, no effects → **zero
  page-level client JavaScript**. Measured: `/` ships the *fewest* bytes of any
  route in the app (§7).
- **No images.** Icons are inline SVG (lucide), so there is no image request and
  no unsized-image layout shift at LCP. CLS contribution from imagery is
  structurally zero.
- **LCP text is in the initial HTML** — 8.9 KB gzipped document, TTFB 8.8 ms
  locally.

**Content honesty.** Every listed capability maps to a route that exists. No
statistics, testimonials, partnerships, guarantees, or user counts — none are real.
Tests fail the build on `testimonial`, `trusted by`, `N students`, `rated N`,
`guarantee`, `partnership`, `endorsed`.

Per the **Phase 29 NO-GO**, the page makes no ranking claim, and states plainly:
*"We never ask for a USN or password, and we do not look up official VTU results."*
A test asserts ranking vocabulary is absent and that this disclaimer is present.

**Accessibility structure:** exactly one `<h1>`; each section has
`aria-labelledby` pointing at a real heading id; decorative icons are
`aria-hidden`; `id="main"` provides the skip-link target. All asserted in tests.

---

## 4. SEO implementation

New module `src/lib/seo.ts` centralises the public/private boundary.

### 4.1 Indexing fails closed

The root layout now sets `robots: { index: false, follow: false }` as the
**default**. Public pages opt back in explicitly via `publicMetadata()`.

This direction matters: most routes in this app are authenticated and carry
academic data. Defaulting to indexable would mean any newly added route is
exposed to crawlers until someone remembers to block it. Defaulting to `noindex`
means a new route can only be indexed **deliberately**.

Verified over HTTP against the production build:

| Route | `<meta name="robots">` |
|---|---|
| `/`, `/plans`, `/calculators/*` | `index, follow` |
| `/dashboard`, `/results`, `/performance` | `noindex, nofollow` |

### 4.2 Public metadata

`publicMetadata()` emits title, description, **canonical URL**, Open Graph
(`type`, `siteName`, `title`, `description`, `url`, `locale: en_IN`) and
Twitter `summary`. Applied to all five public routes, each with a unique,
descriptive title and description.

`metadataBase` is set from `NEXT_PUBLIC_SITE_URL` (new env var, documented in
`.env.example`). **Production must set it** — otherwise canonicals resolve to
`http://localhost:3000`.

### 4.3 Metadata security

Metadata is crawler-visible, so it must never carry personal data. A test
serialises generated metadata and JSON-LD and fails on
`USN|SGPA|CGPA|marks|grade card|subscription|razorpay|payment`. Private pages get
**no description at all** via `noIndexMetadata()`.

### 4.4 Structured data

JSON-LD on `/` only, containing exactly two truthful nodes: `WebSite` and
`SoftwareApplication`.

Deliberately **excluded**: `aggregateRating`, `reviewCount`, `Review`, `FAQPage`,
`award`, `accreditedBy` — all would be fabricated. `offers` is also omitted: a free
tier exists, but asserting price structure is a commercial claim that should be
reviewed before publication. Tests validate the JSON parses and fail if any
prohibited node type appears.

The script carries the **CSP nonce** — without it the strict `script-src` would
silently block it in production. Verified in the served HTML.

### 4.5 sitemap.xml / robots.txt

Both generated from the hand-maintained `PUBLIC_ROUTES` allowlist rather than a
filesystem crawl, so a route is only ever indexed by human decision.

`lastModified` is intentionally omitted rather than set to `new Date()` — a build
timestamp is not a content-modification date, and emitting one would tell crawlers
these pages change on every deploy.

`robots.txt` disallows all 20 protected prefixes and references the sitemap.
**It is a crawler-cooperation signal, not a security control** — authentication,
server guards and RLS are what actually protect this data.

---

## 5. Frontend performance findings

Audited before changing anything; changes were made only where evidence supported
them.

### 5.1 Already correct — deliberately left alone

| Checked | Finding |
|---|---|
| Razorpay Checkout | Already lazy: injected on click inside `loadRazorpayCheckout()`, module-level promise prevents duplicates. **Verified: 0 references in anonymous `/plans` HTML.** |
| Advertising provider | Already entitlement-gated and lazy; smoke confirms no script/slot/placeholder with config absent. |
| Fonts | Already optimal — Geist self-hosted from `node_modules` via `geist/font`, zero network fetch, `font-src 'self'`. |
| Request-level data fetching | `requireUser()` and `loadProfile()` already wrapped in React `cache()`. |
| Client components | 85 total; audited for unnecessary `"use client"`. The only candidates (`separator`, `dropdown-menu`, `label`, `radio-group`, `user-menu`, `ad-slot-client`) are Radix primitives or provider adapters that genuinely require it. |
| Images | None in the app; icons are inline SVG. Nothing to optimise. |

**Duplicate `auth/v1/user` + `profiles` reads per request** were observed in the
mock-server log. Investigated and **not a defect**: one pair comes from the proxy
(token refresh) and one from the layout guard (authoritative check). They are
architecturally required and are already memoised *within* the render pass. Removing
either would weaken authorization for a negligible gain.

### 5.2 Changed

Only the landing page. It was a small client-free page already; the rebuild kept it
server-rendered while adding real content, so it gained content **without** gaining
client JS.

### 5.3 Deliberately not done

Per §33 of the brief: no Redis, no CDN redesign, no database rewrite, no speculative
memoization, no prefetch disabling, no state-management library. None had evidence
behind them.

---

## 6. Measured baseline (production build, sandbox)

Real measurements against `next start`. **These are transfer/size measurements, not
Lighthouse scores** — no browser was available.

| Metric | Value |
|---|---|
| Landing HTML (gzip) | **8.9 KB** |
| Landing HTML (raw) | 40.7 KB |
| Landing JS (gzip, 11 chunks) | **186 KB** |
| Landing total transfer | **~195 KB** |
| Landing TTFB (local) | 8.8 ms |
| `/calculators/sgpa` JS (gzip) | 277 KB (12 chunks) |
| `/auth/login` JS (gzip) | 190 KB (12 chunks) |
| Total static JS emitted | 2.14 MB raw / 65 files |
| Compression | gzip confirmed active |
| Routes | 51, all dynamic (ƒ) |

**Reading these numbers honestly:** 186 KB gzipped is the React 19 + Next 16 App
Router framework baseline, not application bloat — the landing page contributes no
page-level client code and is the *lightest* route in the app. The calculator's
+91 KB is its interactive form, which is justified by the feature.

All 51 routes are dynamic because nonce-based CSP requires a per-request nonce; a
static shell cannot carry one. This is a deliberate, documented security-over-static
trade-off from Phase 23, not an oversight.

---

## 7. Security status (re-verified, unchanged)

No security control was weakened for performance. Re-confirmed in this phase:

- **CSP** — per-request nonce, `strict-dynamic`, no `unsafe-inline`/`unsafe-eval`
  in `script-src` in production. Present on pages, redirects and authenticated
  routes. New JSON-LD correctly nonced.
- **Headers** — HSTS, `X-Content-Type-Options`, `X-Frame-Options: DENY`,
  `Referrer-Policy`, `Permissions-Policy`; no `X-Powered-By`.
- **Secrets** — grepped `/`, `/plans`, `/calculators/sgpa`: no service-role key,
  provider key, or Razorpay secret. Storage keys absent from student HTML.
- **CSRF** — foreign-origin server-action POST rejected.
- **Authorization** — RLS/guard behaviour untouched; 104/104 DB·RLS checks pass.
- **`/api/ai/test`** — audited; returns **404 in production** and 401 without a
  session. Correctly fenced dev-only tooling.

---

## 8. Validation status — explicit

### ✅ VERIFIED (actually executed)

- Automated regression: **777/777** Node·SSR across **39** runners; **104/104**
  DB·RLS.
- Typecheck, lint, production build, `npm audit --audit-level=high` (0 vulns).
- Production-build HTTP smoke: **155/155** (4 new SEO checks).
- Served-HTML checks: robots/sitemap contents, canonical, OG/Twitter tags, JSON-LD
  nonce, public-vs-private robots directives, Razorpay absent from `/plans`,
  no secret leakage.
- Transfer-size baseline (§6).

### ⛔ BLOCKED — no tooling in sandbox

No browser, Lighthouse, Playwright, Puppeteer or Chromium is installed.

- Lighthouse / Core Web Vitals (LCP, CLS, INP) — **BLOCKED**
- Keyboard navigation, focus order, screen-reader, colour contrast — **BLOCKED**
- Responsive testing at 320/360/390/414/768/1024/1280 px — **BLOCKED**
- Light/dark visual verification, back/forward/refresh behaviour — **BLOCKED**

Structural a11y (heading hierarchy, landmark labelling, `aria-hidden` on
decorative icons, skip-link target) **is** asserted in tests — but **SSR assertions
are not browser verification** and are not claimed as such.

### ⛔ BLOCKED — no credentials in sandbox

Confirmed unset: `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`,
`R2_ACCOUNT_ID`, `RAZORPAY_KEY_ID`, AI provider keys.

| Domain | Status |
|---|---|
| Supabase — real project, migrations, live RLS, auth | **BLOCKED** (mock-backed only) |
| R2 — upload, private object, signed URL expiry, premium gating | **BLOCKED** |
| Razorpay Test — plans, Checkout, payment, cancellation, webhook, duplicate webhook, renewal | **BLOCKED** |
| AI — real provider request, quota, timeout, error handling | **BLOCKED** (mock provider only) |
| Ads — provider account, CMP consent, Free-shows/Plus-hides, deployed CSP | **BLOCKED** |

---

## 9. Deployment checklist

**Before first deploy**

- [ ] Set `NEXT_PUBLIC_SITE_URL` to the real origin — **required**, or canonicals
      and the sitemap point at `localhost`
- [ ] Set Supabase URL + anon key; keep service-role server-only
- [ ] Apply all migrations (`supabase/migrations/`, 8 files) and verify RLS
- [ ] Configure R2 bucket; confirm objects are **private**
- [ ] Configure AI provider key (server-only)
- [ ] Razorpay **Test Mode** only; secrets server-only; webhook endpoint + secret
- [ ] Leave advertising disabled until a provider account and CMP are approved
- [ ] HTTPS + domain; confirm HSTS
- [ ] Confirm `/api/ai/test` returns **404** in production

**After deploy**

- [ ] Fetch `/robots.txt` and `/sitemap.xml` — confirm the real origin appears
- [ ] Confirm `/dashboard` and `/results` serve `noindex, nofollow`
- [ ] Inspect CSP in a browser; confirm no console violations
- [ ] Submit sitemap to Search Console
- [ ] Run Lighthouse and record the first real baseline
- [ ] Full browser QA pass (§8 BLOCKED list)
- [ ] Razorpay Test Mode end-to-end incl. webhook + duplicate delivery
- [ ] Verify backups/PITR and error reporting

---

## 10. Observability

No monitoring platform is installed and none was added (per §29 — do not introduce
one unless already supported).

Current: `/api/health` liveness probe (200, `no-store`, body `{"ok":true}`, leaks
nothing); server-side `console.error` with sanitised messages; typed AI error
classes; route-level error boundaries that never surface stack traces.

**Recommended before production** (documented, not implemented): error reporting
(e.g. Sentry) with PII scrubbing for **authentication, database, R2, AI, payments,
webhooks, application errors**; uptime monitoring on `/api/health`; alerting on
webhook signature failures and AI quota exhaustion.

Any tool must be configured to **never** capture academic data, USNs, marks, AI
conversation content, or payment identifiers.

---

## 11. Remaining blockers

| # | Blocker | Type | Owner |
|---|---|---|---|
| 1 | Real Supabase project + migrations + live RLS | Infrastructure | Deployment |
| 2 | R2 bucket, signed URLs, premium gating | Infrastructure | Deployment |
| 3 | Razorpay Test Mode end-to-end + webhook | Infrastructure | Deployment |
| 4 | Real AI provider request/quota/timeout | Infrastructure | Deployment |
| 5 | Browser QA: a11y, responsive, light/dark | Manual | QA |
| 6 | Lighthouse / Core Web Vitals baseline | Manual | QA |
| 7 | Ad provider account + reviewed CMP | External | Product/Legal |
| 8 | Privacy policy + terms pages | Legal | Product/Legal |
| 9 | DPDP review (incl. minors) | Legal | Legal |
| 10 | Error reporting + uptime monitoring | Ops | Ops |

None are code defects. All are external dependencies or manual verification.

---

## 12. Known limitations

- All 51 routes are dynamic (nonce CSP) — no static/ISR caching. Deliberate.
- No CDN/edge caching strategy; private data must never be cached globally.
- Student Corner pagination/server-side search remains a pre-existing backlog item.
- No `opengraph-image` — social previews use text only. Cosmetic.
- Product name is **"VTU Prep AI"** per `docs/SPEC.md` §3, while the repository is
  `ExamForgeApp`. **Not changed in this phase**: renaming is a product decision, not
  a stabilization task, and would be spec drift. Flagged for product confirmation.
