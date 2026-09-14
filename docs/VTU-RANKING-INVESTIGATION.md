# VTU Academic Ranking & Data-Source Investigation (Phase 29)

> Investigation-only phase. **No ranking code, table, endpoint, or UI was created.**
> This document is the deliverable. Decision: **NO-GO** for VTU rank; **CONDITIONAL GO
> (deferred, prerequisites unmet)** for an opt-in anonymous ExamForge percentile.
>
> All sources were accessed on **2026-09-14**. Related: [`ACADEMIC-UTILITIES.md`](./ACADEMIC-UTILITIES.md)
> (Phase 24 results), [`MONETIZATION.md`](./MONETIZATION.md) (entitlements),
> [`ADVERTISING.md`](./ADVERTISING.md) (privacy boundary).

---

## 1. Executive conclusion

ExamForge **cannot** provide an official VTU rank, a class rank, a branch rank, or a
university rank. This is not a scheduling or effort problem — it is blocked
simultaneously at three independent layers, any one of which alone is disqualifying:

1. **Authority/permission.** The official result portal `results.vtu.ac.in` publishes
   `robots.txt` containing `User-agent: *` / `Disallow: /` — an explicit, unambiguous,
   machine-readable denial of *all* automated access to *every* path. Automated
   retrieval is therefore prohibited by the operator's own stated policy, independent
   of any technical barrier.
2. **Technical access.** Results are exposed only as a per-student lookup gated by
   **USN + CAPTCHA**. There is no official VTU API, no bulk download, and no
   machine-readable result feed. The only ways through are CAPTCHA bypass or
   credential/identifier harvesting — both explicitly prohibited by this phase's brief
   and both independently unacceptable.
3. **Data sufficiency.** Even with unlimited lawful access, ExamForge **structurally
   cannot compute a rank from what it stores.** It holds no USN, no marks, no college,
   and no cohort identifier. Its entire academic dataset is per-user, self-entered,
   unverified letter grades. A cohort of one cannot be ranked.

Layer 3 is the one worth emphasising, because it is the most commonly overlooked: even
if VTU published a fully open, permissively-licensed bulk result API tomorrow,
ExamForge still could not rank its users, because it cannot identify which cohort any
user belongs to. Fixing the access problem would not fix the ranking problem.

The only *legitimate* ranking-adjacent feature available is an **opt-in, anonymous,
aggregate ExamForge-internal percentile** computed strictly from data users voluntarily
enter about themselves. That is recorded below as **CONDITIONAL GO**, and its
prerequisites are **not currently met** — most decisively, the cohort population needed
to make a percentile statistically meaningful (or even non-identifying) does not exist.
It must not be built now.

**A NO-GO here is the correct engineering outcome, not a failure.** A fabricated or
"estimated" rank presented to a student making decisions about their degree is an
actively harmful product, and the reputational and regulatory downside of mislabelling
an estimate as a VTU rank materially exceeds the feature's upside.

---

## 2. Official VTU sources investigated

| # | Source | URL | Accessed | Finding |
|---|---|---|---|---|
| 1 | VTU results portal | `https://results.vtu.ac.in/` | 2026-09-14 | Per-student USN + CAPTCHA lookup. No API, no bulk export. |
| 2 | **Results portal `robots.txt`** | `https://results.vtu.ac.in/robots.txt` | 2026-09-14 | **`User-agent: *` / `Disallow: /` — total automated-access denial.** |
| 3 | VTU main site `robots.txt` | `https://vtu.ac.in/robots.txt` | 2026-09-14 | Only `/wp-admin/` disallowed; published PDFs not disallowed. |
| 4 | UG Rank List, 24th Convocation | `https://vtu.ac.in/wp-content/uploads/2024/07/RankList-2.pdf` | 2026-09-14 | Official rank list. Final-year UG, **top ranks per branch only**, CGPA-ordered. |
| 5 | PG Rank List, 24th Convocation Pt.2 | `https://vtu.ac.in/wp-content/uploads/2025/02/PG_Rank_List_2025_P2.pdf` | 2026-09-14 | PG equivalent; same shape/limits. |
| 6 | Gold Medallist & Rank Holder list | `https://vtu.ac.in/wp-content/uploads/2020/02/Gold-medallist-Rank-Holder-list.pdf` | 2026-09-14 | Historical; confirms the format is long-standing. |
| 7 | VTU Regulations (B.E./B.Tech.) 2022 | `https://vtu.ac.in/wp-content/uploads/2023/05/Regulations-Clr-BE-BTECH-2022-611-02052023.pdf` | (Phase 24) | Authority already encoded in the scheme registry. Defines SGPA/CGPA; **defines no per-student rank or percentile.** |

### 2.1 The `robots.txt` finding is the decisive one

```
$ curl https://results.vtu.ac.in/robots.txt
User-agent: *
Disallow: /
```

This is the operator's own published, machine-readable statement that no automated
agent may access any path on the result portal. Per the phase brief — *"Do not infer
permission merely because a webpage is publicly visible"* — this converts "scraping is
discouraged" into "scraping is affirmatively refused by the data owner." Human
visibility of a page confers no automated-access right.

Note the contrast with source 3: `vtu.ac.in` does **not** disallow crawling of its
published PDF directory. The university has therefore drawn a deliberate and legible
line between *published documents* (open) and the *result lookup system* (closed). Any
argument that ExamForge may automate the result portal has to explain away a
purpose-built exclusion rule, and cannot.

### 2.2 What the official rank lists actually contain

The convocation rank lists are genuine official rank data, so it is worth being precise
about why they still do not enable the feature:

- **Top ranks per branch only.** Roughly the top 10 per programme. Not a full ordering.
  A typical user is not in them and can never be positioned against them.
- **Final-year / whole-degree only.** Keyed to the graduating cohort at convocation.
  There is no 3rd-semester rank, so the in-progress students who are ExamForge's actual
  audience are out of scope by construction.
- **Directly identifying.** Each row is `USN + full name + college + CGPA`. This is the
  most sensitive possible shape of academic data.
- **Annual and retrospective.** Published per convocation, long after results.

**Consequence:** the one place VTU publishes authoritative ranks is a small, identifying,
graduation-time honours list. It cannot answer "what is my rank this semester?" for any
ordinary student. Ingesting it would mean republishing named students' USNs and CGPAs —
a privacy step ExamForge should not take, for a feature it still would not deliver.

---

## 3. Current result / SIS access model

| Property | Finding |
|---|---|
| Endpoint | `results.vtu.ac.in` (e.g. `/indexD5J6.php`), separate links per programme/semester/scheme |
| Credential | **USN only** — no password. USN (e.g. `1XX21CS001`) encodes college, admission year, branch, serial |
| CAPTCHA | **Yes**, case-sensitive image CAPTCHA, on the result form |
| Official API | **None found.** No developer programme, no documented machine access |
| Bulk download | **None.** Per-USN, one result at a time |
| Automated access | **Explicitly disallowed** (`robots.txt`, §2.1) |
| Data returned | Name, USN, subject-wise marks, SGPA/CGPA, pass/fail — a provisional grade card |
| Stability | Provisional; revaluation/makeup/supplementary revise results after publication |

### 3.1 The USN-only design is a privacy trap, not an opportunity

Because a USN alone returns a **named** grade card with no secret, anyone holding a USN
can retrieve that student's full result. USNs are sequential and structurally
predictable — the college/year/branch prefix is shared across a class and the tail is a
counter — so an entire class's results are enumerable by anyone willing to iterate.

This has two hard consequences for ExamForge:

1. **Building any USN-based lookup would make ExamForge an enumeration tool** for other
   students' private academic records, regardless of intent. The absence of a password
   is emphatically **not** consent to third-party bulk retrieval.
2. **Storing USNs would be the single highest-risk data decision available to us.** A
   USN is simultaneously a student identifier *and* the sole credential protecting their
   grade card. A breach of a USN table is functionally a breach of every associated
   grade card, forever — USNs cannot be rotated.

ExamForge already refuses to collect USNs (§5.1), and this investigation strongly
reaffirms that decision. It should be treated as a standing architectural invariant.

---

## 4. Official ranking availability — summary

| Ranking type | Officially published by VTU? | Obtainable by ExamForge? |
|---|---|---|
| University rank (final year, top-N) | **Yes** — convocation PDFs | Not usefully: top-N only, identifying, graduation-only (§2.2) |
| Per-semester university rank | **No** | No |
| College / class rank | **No** — VTU publishes none | No |
| Branch rank (beyond top-N) | **No** | No |
| Per-student percentile | **No** | No |
| Full ordered rank list of all students | **No** | No |

**VTU does not publish the per-semester, class, or branch rankings that students
actually mean when they ask for "my rank."** Every third-party product offering those
numbers is producing them from its own private dataset, not from an authoritative VTU
ranking (§6).

---

## 5. What academic data ExamForge actually holds

Verified by direct inspection of the schema and source.

### 5.1 Deliberately absent

`academic_results` (migration `20260911000001`) states in its own header comment that it
stores **no USN, no marks, no uploaded grade cards, and no derived SGPA/CGPA**. GPA is
recomputed server-side from grade facts on every read. Confirmed absent repo-wide:

- **USN** — not collected anywhere. `/results/new` tells users so: *"We do not collect a
  USN or fetch results from VTU."*
- **College / institution** — **no column, no table, no seed data anywhere in the app.**
- **Marks** — only letter grades (`O`, `A+`, … `W`).
- **Cohort / admission year / graduating batch** — absent.

This absence is actively enforced by existing tests, not merely conventional —
`results-ui.test.tsx` asserts `doesNotMatch(source, /USN|marks|password|CAPTCHA/i)`.

### 5.2 Present

| Data | Location | Notes |
|---|---|---|
| Letter grades + credits per course | `academic_result_subjects` | **Self-entered, unverified** |
| Semester number (1–8) | `academic_results.semester_number` | |
| Scheme | FK → `schemes` | Only `2022 Scheme` has an encoded rule |
| Branch | `profiles.branch_id` | **Seeded: CSE, ISE, AIML only** |
| Full name, email | `profiles` | Account identity, not academic record |

### 5.3 Why this cannot produce a rank

Three independent blockers, each sufficient on its own:

1. **No cohort key.** Class rank needs *college + branch + admission year + scheme*.
   ExamForge has branch and scheme. **College does not exist in the data model at all.**
   "Class rank" is therefore not merely unpopulated — it is *inexpressible*.
2. **Unverified self-entered data.** Grades are typed in by the student with no
   verification path (and no lawful one, per §3). Ranking self-reported data creates a
   direct incentive to inflate it, and the resulting ordering would be meaningless.
3. **No population.** Ranking requires many comparable students. The seeded academic
   universe is 3 branches × 1 scheme, and users self-select into the app. Even a
   fully-populated instance would hold a biased, non-random, tiny sample of any real
   VTU cohort.

Blocker 1 alone is fatal and is not fixable by collecting more data from users: asking
students to type their college name yields free-text that cannot be reliably normalised
into a cohort key, and asking for a USN is prohibited (§3.1).

---

## 6. Third-party competitor analysis

Studied for product comparison only. **Competitor behaviour is not permission and not
proof of correctness.**

| Service | Claims | Disclosed source | Official or estimated? |
|---|---|---|---|
| **VTU Verse** | SGPA, CGPA, backlogs, college rank | *"Ranks are calculated based on results stored in VTU Verse"* | **Estimated** — self-disclosed |
| **VTU Sync** | "Automated class and university ranking", "intelligent ranking algorithms" | Not disclosed | **Estimated** (implied; own dataset) |
| **VTU Circle** | "Class rank with leaderboard", "university rank comparison" | *"based on stored result analytics"* / *"available academic data"* | **Estimated** — own dataset |
| **VTU Connect** | "Previous sem results, class rank, university rank", "class rank list" | Not disclosed | **Estimated** (implied) |

### 6.1 The key finding

**No competitor claims an official VTU-issued rank, because none exists to claim (§4).**
Every one of them computes ranks from *their own accumulated pool of results* — the
students who happened to use that app.

VTU Verse is the most candid, stating outright that ranks *"may not reflect official VTU
rankings"* and *"are updated dynamically and may change as more students check their
results."* That second clause is the quiet admission: **the rank changes based on who
else used the app.** It is a within-app sample statistic wearing the label "college rank."

### 6.2 Why this does not license ExamForge

1. **Their datasets were accumulated by automating a portal whose `robots.txt` forbids
   it** (§2.1). ExamForge will not do this, so it cannot reach comparable coverage by
   any permitted route — the competitive "capability" is downstream of a prohibited act.
2. **The labelling is misleading even where technically hedged.** A UI element reading
   "Your College Rank: 12" is read by a student as *rank in college*, not *rank among
   this app's users who checked results*. A disclaimer elsewhere does not repair the
   label at the point of decision. ExamForge's terminology policy (§7) forbids this
   construction outright.
3. **Their apps hold USNs and marks; ExamForge deliberately holds neither** (§5.1).
   Matching the feature requires abandoning a privacy posture we regard as correct and
   have enforced in tests.

**Conclusion:** competitors demonstrate market demand. They do not demonstrate
feasibility-within-constraints, and their disclosed methodology confirms the numbers are
sample statistics, not university ranks.

---

## 7. Terminology policy (binding)

Should any comparison feature ever ship, these labels are mandatory and exhaustive.

| Label | Permitted only when | Currently permitted? |
|---|---|---|
| **OFFICIAL VTU RANK** | Directly sourced from an authoritative VTU publication, reproduced without recomputation | **No** |
| **ESTIMATED RANK** | Documented public methodology + disclosed dataset + stated sample size | **No** |
| **PEER PERCENTILE** | Computed from an explicitly defined, consented ExamForge dataset meeting a minimum-cohort threshold | **No** — prerequisites unmet (§10) |
| **PERSONAL PERFORMANCE** | Derived **only** from the user's own historical data | **Yes** — already shipped (Performance/Readiness) |

### 7.1 Prohibited constructions

- ❌ **"Your Rank"**, **"College Rank"**, **"University Rank"**, **"Class Rank"** —
  ambiguous; every one implies official standing. Banned unless the source is genuinely
  official.
- ❌ Any leaderboard of identifiable students.
- ❌ Presenting an ExamForge-internal statistic with VTU branding or adjacency that
  implies university endorsement.
- ❌ A rank number without its population size and methodology shown *at the same
  point in the UI* — not behind a tooltip, link, or separate page.

**Rule:** if the number is not from VTU, the label must not contain the bare word
"rank." Ambiguity here is a correctness defect, not a copy preference.

---

## 8. Data requirements per ranking type

| Ranking type | Minimum data required | ExamForge has it? | Gap |
|---|---|---|---|
| Official university rank | Authoritative VTU rank publication | ❌ | Top-N/graduation-only (§2.2) |
| College / class rank | College + branch + admission year + scheme + near-complete peer records | ❌ | **No college field exists**; no cohort key; no peer records |
| Branch rank | Branch + university-wide population + official tie-break rules | ❌ | No population; VTU publishes no tie-break rule |
| Peer percentile | Defined comparable population + inclusion rules + sufficient sample | ❌ | No consented population; no threshold defined |
| Personal performance | User's own history | ✅ | **Already delivered** |

Per the brief, gaps are stated, not filled with assumptions. No proxy for college
(IP, email domain, self-typed text) is acceptable: each is unreliable and would silently
corrupt every derived number while appearing to work.

---

## 9. Privacy analysis

### 9.1 Sensitivity

Academic performance data is sensitive personal data. Under India's **Digital Personal
Data Protection Act, 2023 (DPDP)**, processing requires a lawful basis and purpose
limitation; a substantial share of VTU undergraduates may also be **minors at
enrolment**, for whom DPDP imposes stricter duties. *(Flagged for legal review — §13.)*

### 9.2 Risk by field

| Field | Risk if stored | Status |
|---|---|---|
| **USN** | **Critical** — is itself the credential to the official grade card (§3.1); non-rotatable | ✅ Not collected |
| Marks | High | ✅ Not collected |
| Name + college + grades together | High — directly identifying academic profile | ✅ College not collected |
| Letter grades (own) | Moderate — user's own data, user-owned | ✅ RLS-scoped to owner |
| Rank / percentile among peers | Moderate–high — **re-identifying in small cohorts** | ✅ Not implemented |

### 9.3 Re-identification is the core obstacle to the "safe" alternative

Even a fully anonymous aggregate leaks identity when cohorts are small. In a 60-student
class, "you are 3rd of 7 who opted in" combined with ordinary social knowledge often
identifies specific individuals. Publishing *"top CGPA in cohort = 9.4"* discloses one
student's actual CGPA to everyone in that cohort.

This is precisely the regime ExamForge would be in at launch — **small, self-selected,
partial cohorts**. A percentile feature is therefore *most dangerous exactly when the
product is smallest*, which is the opposite of the risk curve teams usually assume. Any
future implementation must enforce a **minimum cohort threshold before computing
anything**, with suppression (not degradation) below it.

### 9.4 Existing posture is correct and should be preserved

ExamForge's data minimisation is already strong and is enforced by tests, not just
convention: no USN, no marks, no college, results RLS-scoped to the owner, and support
surfaces that actively warn users against pasting USNs/marks. Phase 29 **strengthens**
this posture and introduces no new data collection.

---

## 10. Consent model (for the deferred alternative only)

If an anonymous peer percentile is ever approved, this is the minimum model — **not
approved, not implemented**:

```
User enters their own result (existing Phase 24 flow, unchanged)
        ↓
Explicit, granular, default-OFF opt-in — separate from ToS acceptance
        ↓
Contribution to an anonymous aggregate only; no identity stored in the aggregate
        ↓
Aggregate released only if cohort size ≥ threshold (else suppressed entirely)
        ↓
Opt-out + delete at any time, removing prior contribution
```

Non-negotiable requirements:

| Requirement | Rule |
|---|---|
| Opt-in | Explicit, granular, **default OFF**. Bundling into ToS is not consent. |
| Minimum cohort | Hard threshold (**suggest k ≥ 30**) *before any computation*; below it, suppress — never show a degraded number |
| Suppression | Also suppress when one member's removal would materially shift the aggregate |
| Opt-out | Immediate, retroactive, removes prior contributions |
| Retention | Time-bounded; aggregates recomputed, never frozen with stale members |
| Identity | **Never** store identity inside the aggregate; contributions pseudonymous at minimum |
| Labelling | "ExamForge peer percentile" — **never** "VTU rank" (§7) |
| Minors | Requires legal review before any launch (§9.1) |

---

## 11. Scheme compatibility

ExamForge's scheme registry (`src/features/results/schemes.ts`) encodes exactly one
authoritative rule set: **VTU B.E./B.Tech. 2022**, cited to clauses 22OB 6.1–6.7.
`getAcademicSchemeRule()` returns `null` for anything else, so unknown schemes cannot
silently inherit 2022 rules — a deliberate safety property.

**Cross-scheme comparison is invalid without an explicit, authority-backed rule.** VTU
has operated 2018, 2021, and 2022 CBCS regulations concurrently, and grade→point
mappings, credit structures, and course loads differ between them. A CGPA of 8.5 under
2018 is **not** the same measurement as 8.5 under 2022; ranking them together produces a
number with no defensible meaning.

Any future cohort **must** be scheme-partitioned. Note this compounds §9.3: partitioning
by scheme *further shrinks* each cohort, making the minimum-threshold requirement harder
to satisfy, not easier.

---

## 12. Data freshness

| Factor | Finding | Implication |
|---|---|---|
| Publication | Phased by programme/semester/region over days–weeks | No single consistent snapshot exists |
| Revaluation (RV) | Revises results ~20–25 days post-application | Any rank computed pre-RV is provisionally wrong |
| Makeup / supplementary / backlog | Continuous throughout the year | Cohorts never fully "settle" |
| Convocation rank lists | Annual, retrospective | Stable but historical (§2.2) |

**A ranking is a snapshot of a moving population.** Because revaluation and supplementary
results continuously alter both the user's own figures and their peers', any stored rank
begins decaying immediately. Displaying a stale rank as current would be its own
correctness defect — and this holds *even if every other blocker were solved*.

---

## 13. Legal / privacy questions requiring external review

Open questions; **not** resolved by this investigation and **not** resolvable by
engineering:

1. DPDP 2023 lawful basis for processing academic performance data for comparison.
2. Obligations where users are **minors** (common in the UG intake).
3. Whether opt-in aggregates require a documented DPIA.
4. Whether reproducing published convocation rank data (names + USNs) is permissible.
5. Data-retention limits for consented academic contributions.
6. Whether any ranking claim triggers advertising/consumer-protection duties around
   accuracy of representations.

---

## 14. Legitimate alternatives evaluated

| # | Option | Permission | Privacy | Completeness | Verdict |
|---|---|---|---|---|---|
| A | **User-entered data** (current) | ✅ Consented | ✅ Owner-scoped | ⚠️ Unverified, per-user | ✅ **Already in use** — sound for personal analytics, insufficient for ranking (§5.3) |
| B | Official downloadable dataset | ✅ Published | ❌ Names + USNs | ❌ Top-N, graduation-only | ❌ Rejected |
| C | Official API | — | — | — | ❌ **Does not exist** |
| D | Institution-provided dataset | ⚠️ Needs agreement | ⚠️ Needs DPA | ✅ Would be authoritative | ⏸️ Only credible path to *real* class rank; requires college partnership |
| E | Opt-in anonymous ExamForge aggregate | ✅ With consent | ⚠️ Re-identification risk (§9.3) | ❌ No population today | ⏸️ **CONDITIONAL — deferred** |
| F | ~~Scraping the result portal~~ | ❌ **Prohibited** (§2.1) | ❌ | — | ❌ **Excluded — not implemented, not planned** |

Option D is the only route to a genuine class rank: a college supplying its own students'
results under a data-processing agreement has both the authority and the complete cohort.
It is a business-development and legal undertaking, not an engineering task.

---

## 15. Feasibility summary

**Technical:** Computing a percentile over a consented dataset is trivial arithmetic. The
difficulty is *never* the maths — it is authority, cohort identification, population, and
re-identification safety. Writing ranking code today would mean writing a query that
returns a confident number over a cohort of one.

**Product:** Demand is real (§6). But an unreliable rank is worse than no rank: students
make consequential decisions on these numbers, and a wrong or misread one causes direct
harm. ExamForge's credible differentiator is being the app that gives *honest* academic
analytics from data users control — undermined, not advanced, by shipping a guess.

---

## 16. Decision

### 🔴 NO-GO — VTU rank (official, class, college, branch, university, or "estimated")

Reasons, each independently sufficient:

1. `results.vtu.ac.in/robots.txt` = `Disallow: /` — automated access explicitly refused
   by the data owner (§2.1).
2. No official API or bulk source exists; access is USN + CAPTCHA only (§3).
3. VTU publishes no per-semester, class, or branch rankings at all (§4).
4. ExamForge holds **no college, no USN, no marks, no cohort key** — class rank is
   *inexpressible*, not merely unpopulated (§5.3).
5. Data is self-entered and unverifiable; ranking it would reward inflation (§5.3).
6. Any "estimated rank" would be a small-sample statistic mislabelled as standing (§7).

### 🟡 CONDITIONAL GO — opt-in anonymous ExamForge peer percentile (**deferred; do not build**)

Permissible *in principle* under §7's `PEER PERCENTILE` label. **All prerequisites are
currently unmet:**

- [ ] Legal review incl. DPDP + minors (§13)
- [ ] Privacy review / DPIA covering re-identification (§9.3)
- [ ] Explicit product approval of terminology (§7)
- [ ] Consent model designed, built, tested (§10)
- [ ] Minimum-cohort threshold defined and enforced (suggest k ≥ 30)
- [ ] Scheme-partitioning rule (§11)
- [ ] **A consented population that actually exists** — the binding constraint

These are genuine prerequisites, not paperwork to backfill. Building the feature first
and reviewing later would invert the control.

### ✅ Already delivered and sufficient today

`PERSONAL PERFORMANCE` — Performance, Readiness, and Progress already give each student
honest, private, self-referential analytics with no peer data and no privacy exposure.
For the actual user need ("am I doing well?"), this is the correct answer available now.

---

## 17. Recommended next action

1. **Accept NO-GO.** Do not schedule ranking implementation.
2. **Proceed to Phase 12 (Deployment)** — the highest-value unblocked work.
3. Treat "no USN, no marks, no college" as a **standing architectural invariant**, with
   existing tests as its guard (§5.1).
4. If ranking is revisited, pursue **Option D (institutional partnership)** — the only
   route to authoritative class rank — as a BD/legal track, not an engineering task.
5. Revisit Option E only once a real consented population exists *and* §16's checklist
   is complete.

---

## 18. Verification — what this phase did NOT create

Confirmed absent from the codebase:

- ❌ No rank table, column, or migration
- ❌ No ranking API, endpoint, or server action
- ❌ No scraping or portal-automation code
- ❌ No CAPTCHA handling of any kind
- ❌ No credential/USN collection
- ❌ No leaderboard or peer-comparison UI
- ❌ No changes to Phase 24 results, ownership, or RLS
- ❌ No new dependency

**Phase 29 changed documentation only.**
