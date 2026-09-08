"use client";

import { useEffect, useState } from "react";

import { NativeSelect } from "@/components/ask/native-select";
import { Label } from "@/components/ui/label";
import { fetchModulesForSubjectAdmin, fetchSubjectsForSemester } from "@/features/admin/actions";
import { fetchBranches, fetchSchemes, fetchSemesters } from "@/features/profile/actions";
import type { Branch, Module, Scheme, Semester, Subject } from "@/types";

/**
 * Scheme → Branch → Semester → Subject (→ Module) cascade for admin forms.
 * Reuses the Phase 4 list actions for the first three levels and admin
 * actions for subjects / modules. Downstream selections reset whenever an
 * upstream value changes. Scheme/branch/semester are always required for
 * uploads; subject and module visibility/optionality depend on the
 * document type (Phase 11A.1).
 */

export interface AcademicSelection {
  schemeId: string;
  branchId: string;
  semesterId: string;
  subjectId: string;
  moduleId: string;
}

export const EMPTY_SELECTION: AcademicSelection = { schemeId: "", branchId: "", semesterId: "", subjectId: "", moduleId: "" };

type Lists =
  | { status: "loading" }
  | { status: "ready"; schemes: Scheme[]; branches: Branch[] }
  | { status: "error"; message: string };

export function AcademicCascade({
  value,
  onChange,
  disabled,
  errors = {},
  idPrefix = "academic",
  /** Make every level optional (filters) instead of required (upload). */
  allowEmpty = false,
  /** Whether the subject level is rendered, and if so whether it may stay empty. */
  subject = "required",
  /** Whether the module level is rendered (always optional; needs a subject). */
  showModule = false,
}: {
  value: AcademicSelection;
  onChange: (next: AcademicSelection) => void;
  disabled?: boolean;
  errors?: Partial<Record<keyof AcademicSelection, string>>;
  idPrefix?: string;
  allowEmpty?: boolean;
  subject?: "required" | "optional" | "hidden";
  showModule?: boolean;
}) {
  const [lists, setLists] = useState<Lists>({ status: "loading" });
  const [semesters, setSemesters] = useState<{ key: string; items: Semester[] } | null>(null);
  const [subjects, setSubjects] = useState<{ key: string; items: Subject[] } | null>(null);
  const [modules, setModules] = useState<{ key: string; items: Module[] } | null>(null);
  const [subError, setSubError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([fetchSchemes(), fetchBranches()]).then(([s, b]) => {
      if (!alive) return;
      if (s.ok && b.ok) setLists({ status: "ready", schemes: s.items, branches: b.items });
      else setLists({ status: "error", message: (!s.ok && s.message) || (!b.ok && b.message) || "Unavailable" });
    });
    return () => {
      alive = false;
    };
  }, []);

  const pairKey = value.schemeId && value.branchId ? `${value.schemeId}:${value.branchId}` : null;
  useEffect(() => {
    if (!pairKey) return;
    let alive = true;
    const [schemeId, branchId] = pairKey.split(":") as [string, string];
    fetchSemesters({ schemeId, branchId }).then((r) => {
      if (!alive) return;
      setSemesters({ key: pairKey, items: r.ok ? r.items : [] });
      setSubError(r.ok ? null : r.message);
    });
    return () => {
      alive = false;
    };
  }, [pairKey]);

  const semKey = value.semesterId || null;
  useEffect(() => {
    if (!semKey) return;
    let alive = true;
    fetchSubjectsForSemester({ semesterId: semKey }).then((r) => {
      if (!alive) return;
      setSubjects({ key: semKey, items: r.ok ? r.items : [] });
      setSubError(r.ok ? null : r.message);
    });
    return () => {
      alive = false;
    };
  }, [semKey]);

  const subjKey = showModule && value.subjectId ? value.subjectId : null;
  useEffect(() => {
    if (!subjKey) return;
    let alive = true;
    fetchModulesForSubjectAdmin({ subjectId: subjKey }).then((r) => {
      if (!alive) return;
      setModules({ key: subjKey, items: r.ok ? r.items : [] });
      setSubError(r.ok ? null : r.message);
    });
    return () => {
      alive = false;
    };
  }, [subjKey]);

  const semesterItems = semesters?.key === pairKey ? semesters.items : [];
  const subjectItems = subjects?.key === semKey ? subjects.items : [];
  const moduleItems = modules?.key === subjKey ? modules.items : [];
  const ready = lists.status === "ready";
  const off = disabled || !ready;
  const subjectOptional = allowEmpty || subject === "optional";

  const set = (patch: Partial<AcademicSelection>) => {
    const next = { ...value, ...patch };
    if ("schemeId" in patch || "branchId" in patch) Object.assign(next, { semesterId: "", subjectId: "", moduleId: "" });
    if ("semesterId" in patch) Object.assign(next, { subjectId: "", moduleId: "" });
    if ("subjectId" in patch) next.moduleId = "";
    onChange(next);
  };

  const field = (
    key: keyof AcademicSelection,
    label: string,
    options: { value: string; label: string }[],
    placeholder: string,
    isDisabled: boolean,
    optional = allowEmpty
  ) => {
    const id = `${idPrefix}-${key}`;
    const err = errors[key];
    return (
      <div className="space-y-1.5">
        <Label htmlFor={id}>{label}</Label>
        <NativeSelect
          id={id}
          value={value[key]}
          onChange={(v) => set({ [key]: v })}
          options={options}
          placeholder={placeholder}
          disabled={isDisabled}
          allowEmpty={optional}
          aria-invalid={err ? true : undefined}
          aria-describedby={err ? `${id}-error` : undefined}
        />
        {err && (
          <p id={`${id}-error`} className="text-destructive text-sm">
            {err}
          </p>
        )}
      </div>
    );
  };

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {lists.status === "error" && (
        <p role="alert" className="text-destructive text-sm sm:col-span-2">
          {lists.message}
        </p>
      )}
      {field(
        "schemeId",
        "Scheme",
        ready ? lists.schemes.map((s) => ({ value: s.id, label: s.name })) : [],
        allowEmpty ? "All schemes" : "Select scheme",
        off
      )}
      {field(
        "branchId",
        "Branch",
        ready ? lists.branches.map((b) => ({ value: b.id, label: `${b.name} (${b.code})` })) : [],
        allowEmpty ? "All branches" : "Select branch",
        off
      )}
      {field(
        "semesterId",
        "Semester",
        semesterItems.map((s) => ({ value: s.id, label: `Semester ${s.number}` })),
        !pairKey ? "Select scheme and branch first" : allowEmpty ? "All semesters" : "Select semester",
        off || !pairKey
      )}
      {subject !== "hidden" &&
        field(
          "subjectId",
          subject === "optional" ? "Subject (optional)" : "Subject",
          subjectItems.map((s) => ({ value: s.id, label: s.code ? `${s.code} — ${s.name}` : s.name })),
          !semKey ? "Select semester first" : allowEmpty ? "All subjects" : subject === "optional" ? "Whole semester / not subject-specific" : "Select subject",
          off || !semKey,
          subjectOptional
        )}
      {showModule &&
        field(
          "moduleId",
          "Module (optional)",
          moduleItems.map((m) => ({ value: m.id, label: `Module ${m.number} — ${m.name}` })),
          !subjKey ? "Select subject first" : "Whole subject",
          off || !subjKey,
          true
        )}
      {subError && (
        <p role="alert" className="text-destructive text-sm sm:col-span-2">
          {subError}
        </p>
      )}
    </div>
  );
}
