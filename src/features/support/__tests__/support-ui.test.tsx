/** Static UI/XSS regression checks for the Phase 25 support screens. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";

import { renderToStaticMarkup } from "react-dom/server";

import { StudentRequestList, StudentSupportRequestDetail } from "@/components/support/support-request-view";
import { SupportHub } from "@/components/support/support-hub";
import type { StudentSupportRequest } from "@/types";

const ID = "00000000-0000-4000-8000-000000000025";
const XSS = '<img src=x onerror="alert(25)"><script>alert(25)</script>';
const request: StudentSupportRequest = {
  id: ID,
  request_type: "RESOURCE_REQUEST",
  title: `Need ${XSS}`,
  description: `Description ${XSS}`,
  status: "RESOLVED",
  priority: "NORMAL",
  student_visible_response: `Response ${XSS}`,
  bug_expected_behavior: null,
  bug_reproduction_details: null,
  feature_why_useful: null,
  resource_type: "NOTES",
  requested_session: "dec",
  requested_year: 2025,
  resolved_at: "2026-09-13T10:00:00.000Z",
  closed_at: null,
  created_at: "2026-09-12T10:00:00.000Z",
  updated_at: "2026-09-13T10:00:00.000Z",
  scheme_name: "2022 Scheme",
  branch_name: "Computer Science and Engineering",
  semester_number: 3,
  subject_name: "Programming in Python",
  subject_code: "BPLCK105B",
  module_name: "Introduction to Python",
  module_number: 1,
};

describe("support UI contracts", () => {
  it("renders user-controlled request text as escaped text, never injected HTML", () => {
    const html = renderToStaticMarkup(<StudentSupportRequestDetail request={request} />);
    assert.match(html, /&lt;img src=x onerror/);
    assert.match(html, /&lt;script&gt;alert\(25\)&lt;\/script&gt;/);
    assert.doesNotMatch(html, /<script>alert\(25\)<\/script>/);
    assert.doesNotMatch(html, /<img src=x onerror=/);
  });

  it("shows private status, student-visible response, and historically captured resource scope", () => {
    const html = renderToStaticMarkup(<StudentSupportRequestDetail request={request} />);
    assert.match(html, /Update from ExamForge support/);
    assert.match(html, /Resolved/);
    assert.match(html, /Notes/);
    assert.match(html, /2022 Scheme/);
    assert.match(html, /Programming in Python/);
    assert.doesNotMatch(html, /Internal note/);

    const list = renderToStaticMarkup(<StudentRequestList requests={[request]} filtered={false} />);
    assert.match(list, new RegExp(`/support/requests/${ID}`));
    assert.match(list, /Updated/);
  });

  it("keeps the FAQ tied to real functionality and scopes resource requests honestly", () => {
    const html = renderToStaticMarkup(<SupportHub />);
    for (const phrase of ["daily AI usage limits", "Exam Mode", "Study Plan", "Readiness", "Saved Answers", "VTU results, SGPA, and CGPA", "Student Corner", "Report a bug"]) {
      assert.match(html, new RegExp(phrase));
    }
    assert.match(html, /does not automatically publish or fulfill a resource/);
    assert.doesNotMatch(html, /support chat|email delivery/i);
  });

  it("has all protected/admin routes, does not add a mobile tab, and keeps forms free of staff fields", async () => {
    const [nav, userMenu, form, actions, studentPage, adminPage] = await Promise.all([
      readFile("src/components/layout/nav-links.ts", "utf8"),
      readFile("src/components/layout/user-menu.tsx", "utf8"),
      readFile("src/components/support/support-request-form.tsx", "utf8"),
      readFile("src/features/support/actions.ts", "utf8"),
      readFile("src/app/(protected)/(app)/support/requests/[requestId]/page.tsx", "utf8"),
      readFile("src/app/(admin)/admin/support/[requestId]/page.tsx", "utf8"),
    ]);
    assert.doesNotMatch(nav, /href: "\/support"/, "support is not a permanent navigation/mobile-tab item");
    assert.match(userMenu, /href="\/support"/, "support remains discoverable from the account menu");
    assert.doesNotMatch(form, /userId:|internalNote:|priority:|status:/, "student payload builder has no staff/owner fields");
    assert.match(actions, /requireOnboardedUser\(\)/);
    assert.match(actions, /requireAdminActor\(\)/);
    assert.match(studentPage, /getStudentSupportRequest/);
    assert.match(adminPage, /requireAdmin\(\)/);
    assert.match(adminPage, /getAdminSupportRequest/);
  });
});
