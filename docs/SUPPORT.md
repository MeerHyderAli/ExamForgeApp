# Help, Support & Resource Requests

Phase 25 adds an authenticated, **in-app-only** Help & Support workflow. It is deliberately small: it gives a student a private way to ask for help and lets a database-authorized administrator respond in the app.

## Student experience

| Route | Purpose |
| --- | --- |
| `/support` | Help hub with FAQ and request entry points |
| `/support/contact` | General or account-help request |
| `/support/bug-report` | Bug report: what happened, expected behaviour, optional reproduction steps |
| `/support/feature-request` | Feature title, description, and why it helps |
| `/support/resource-request` | Request notes, important questions, previous-year papers, solutions, or study material |
| `/support/requests` | The signed-in student's filtered request history |
| `/support/requests/[requestId]` | Owner-only request detail and student-visible staff response |

Help & Support is linked from the account menu. It is **not** a permanent mobile bottom-navigation item and it does not redesign the dashboard.

### Accurate FAQ boundary

The hub describes only functionality that already exists in ExamForge:

- Per-user daily limits for AI answer and quiz generation (the Assistant shares the answer-generation allowance).
- Timed **Exam Mode**, Study Plan, Readiness, and private Saved Answers.
- Private manual VTU academic result records and the documented SGPA/CGPA calculator boundary.
- Resource requests and bug reports.

It explicitly does **not** promise an official VTU result lookup, a delivery date, automatic resource fulfillment, email support, or a chat channel.

### Request types and lifecycle

The database accepts this closed request-type vocabulary:

- `BUG_REPORT`
- `ACCOUNT_HELP`
- `RESOURCE_REQUEST`
- `FEATURE_REQUEST`
- `GENERAL_HELP`

New requests always start with `OPEN` and `NORMAL` priority. Only an admin can set the priority or transition a request:

```text
OPEN                → IN_PROGRESS | WAITING_FOR_STUDENT | RESOLVED | CLOSED
IN_PROGRESS         → WAITING_FOR_STUDENT | RESOLVED | CLOSED
WAITING_FOR_STUDENT → IN_PROGRESS | RESOLVED | CLOSED
RESOLVED            → IN_PROGRESS | CLOSED
CLOSED              → (terminal)
```

An administrator must add a student-visible response before changing a request to `RESOLVED` in the UI/action contract. A `WAITING_FOR_STUDENT` request currently has no reply thread; the student can submit a new contact request and reference the existing request title. This is a deliberate phase limitation, not a chat system.

## Resource-request scope

A resource request captures the submitting student's **current** scheme, branch, and semester on the server. The student may optionally choose a subject and module from the current, authorized subject tree. The request service uses the Phase 17 parse-and-resolve academic-context helper, so a well-formed UUID from another subject or semester is rejected; it is never queried as an authority.

The saved request references the selected academic rows and presents labels through the support views. Consequently, the original scope stays attached to historical requests if the student later changes their profile, subject, or module. This workflow does not auto-create, upload, publish, or link a document. Administrators use the existing Documents / Student Corner workflow separately when a resource is actually available.

## Privacy and authorization

`20260913000001_support_requests.sql` creates the private `support_requests` table and two intentionally different projections:

- `student_support_requests` contains only the request owner's safe fields. It omits `user_id` and `internal_note` entirely.
- `admin_support_requests` is restricted by the existing database-backed `public.is_admin()` mechanism and includes the internal working note and requester identity required for support review.

The base table has RLS enabled and narrow column privileges:

- Anonymous users have no table or view access.
- A student may insert only `user_id = auth.uid()` and only student-writable fields. An insert trigger also enforces initial `OPEN` / `NORMAL` state and rejects staff response, note, resolution, and closure fields.
- Students cannot update requests. Direct base-table access is restricted to the minimum `id`/`status` needed for request creation/update predicates; private content is read through the safe view.
- Only admins selected by the existing profile-role mechanism can update status, priority, student response, or internal note. The database lifecycle trigger independently rejects invalid transitions and derives resolution/closure timestamps.
- No service-role client, environment-variable bypass, or browser-authoritative identity is used.

Text is rendered by React as text; no request body, response, or note is injected as HTML.

## Admin workflow

| Route | Purpose |
| --- | --- |
| `/admin/support` | Bounded (100-row) filterable support queue plus indexed active/open/waiting/resolved counts |
| `/admin/support/[requestId]` | Request detail, student-visible response, internal note, status and priority editor |

Both routes use the established admin shell and `requireAdmin()`. Every mutation additionally calls `requireAdminActor()`; the admin layout is not accepted as an authorization boundary.

The admin queue uses a single bounded ordered query and a fixed, parallel set of indexed count queries. It does not run a per-row lookup or introduce a broad cache.

## Deliberately out of scope

This phase does **not** implement attachments, support chat, student reply threads, email delivery/notifications, AI support, automatic resource fulfillment, VTU scraping or result import, ranking, analytics/telemetry for support content, monetization, subscriptions, payments, priority entitlements, or advertisements.

## Verification

Phase 25 coverage includes:

- Migration/RLS tests for owner-only views, anonymous denial, base-column privacy, forged staff/owner fields, cross-user ID hiding, role-gated admin reads/updates, lifecycle timestamps/transitions, composite subject/module integrity, and historically pinned resource context.
- Service tests over real migrations in the mock Supabase adapter for Zod validation, normalized inputs, forged fields, academic-context resolution, cross-user reads, non-admin mutation denial, admin response/resolution, and action guard/source boundaries.
- Static UI tests for XSS escaping, request status/response/context presentation, real FAQ content, admin/student route contracts, and no permanent support mobile tab.
- Production-build HTTP smoke coverage for anonymous redirects, authenticated support routes, owner-only detail, and admin-only queue/detail/internal-note boundaries.

Browser, assistive-technology, responsive-width, live Supabase, real email, and real resource-document workflow verification require manual environment access and remain blocked in this sandbox.
