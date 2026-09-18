"use client";

import { useEffect, useState, useTransition } from "react";
import { Archive, ArrowDown, ArrowUp, Check, ChevronRight, Pencil, Plus, RotateCcw, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createBranchAction,
  createModuleAction,
  createSchemeAction,
  createSemesterAction,
  createSubjectAction,
  fetchBranchesAdmin,
  fetchModulesAdmin,
  fetchSchemesAdmin,
  fetchSemestersAdmin,
  fetchSubjectsAdmin,
  reorderModulesAction,
  updateBranchAction,
  updateModuleAction,
  updateSchemeAction,
  updateSemesterAction,
  updateSubjectAction,
} from "@/features/admin/academics/actions";
import type { CatalogFieldErrors } from "@/features/admin/academics/schemas";
import { cn } from "@/lib/utils";
import type { Branch, Module, Scheme, Semester, Subject } from "@/types";

import { DeleteEntityButton } from "./delete-entity-button";

/**
 * Academic Catalog manager (Phase 32) — admin only.
 *
 * A drill-down surface: Scheme → Branch → Semester → Subject → Module. Each
 * level lists its entities (active + archived), and supports create / edit /
 * archive / restore. Modules also support reorder. Every mutation calls a
 * Phase 32 server action, which re-checks admin authorization server-side and
 * writes through the admin-only RLS policies. Selectors are controlled — no
 * free-text academic parents.
 */

type FieldErrors = CatalogFieldErrors;

function statusPill(active: boolean) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-[11px] font-medium",
        active ? "bg-success/10 text-success" : "bg-muted text-muted-foreground"
      )}
    >
      {active ? "Active" : "Archived"}
    </span>
  );
}

function Panel({ title, subtitle, children, action }: { title: string; subtitle?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="bg-card rounded-xl border p-4">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {subtitle ? <p className="text-muted-foreground text-sm">{subtitle}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function FieldError({ msg }: { msg?: string }) {
  return msg ? <p className="text-danger mt-1 text-xs">{msg}</p> : null;
}

export function AcademicsManager({ initialSchemes }: { initialSchemes: Scheme[] }) {
  const [schemes, setSchemes] = useState<Scheme[]>(initialSchemes);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [modules, setModules] = useState<Module[]>([]);

  const [schemeId, setSchemeId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [semesterId, setSemesterId] = useState("");
  const [subjectId, setSubjectId] = useState("");

  const [loadError, setLoadError] = useState<string | null>(null);

  // Load branches once. setState happens asynchronously inside .then(), so this
  // is a genuine external-sync effect (no synchronous cascading renders).
  useEffect(() => {
    let live = true;
    fetchBranchesAdmin().then((r) => {
      if (!live) return;
      if (r.ok) setBranches(r.items);
      else setLoadError(r.message);
    });
    return () => {
      live = false;
    };
  }, []);

  // --- Cascade loaders (invoked from selection handlers, not effects) ---
  const loadSemesters = async (sc: string, br: string) => {
    if (!sc || !br) {
      setSemesters([]);
      return;
    }
    const r = await fetchSemestersAdmin({ schemeId: sc, branchId: br });
    if (r.ok) setSemesters(r.items);
    else setLoadError(r.message);
  };
  const loadSubjects = async (sem: string) => {
    if (!sem) {
      setSubjects([]);
      return;
    }
    const r = await fetchSubjectsAdmin({ semesterId: sem });
    if (r.ok) setSubjects(r.items);
    else setLoadError(r.message);
  };
  const loadModules = async (subj: string) => {
    if (!subj) {
      setModules([]);
      return;
    }
    const r = await fetchModulesAdmin({ subjectId: subj });
    if (r.ok) setModules(r.items);
    else setLoadError(r.message);
  };

  // --- Selection handlers: reset descendants, then load the next level ---
  const selectScheme = (id: string) => {
    setSchemeId(id);
    setSemesterId("");
    setSubjectId("");
    setSubjects([]);
    setModules([]);
    void loadSemesters(id, branchId);
  };
  const selectBranch = (id: string) => {
    setBranchId(id);
    setSemesterId("");
    setSubjectId("");
    setSubjects([]);
    setModules([]);
    void loadSemesters(schemeId, id);
  };
  const selectSemester = (id: string) => {
    setSemesterId(id);
    setSubjectId("");
    setModules([]);
    void loadSubjects(id);
  };
  const selectSubject = (id: string) => {
    setSubjectId(id);
    void loadModules(id);
  };

  const refreshSchemes = () => fetchSchemesAdmin().then((r) => r.ok && setSchemes(r.items));
  const refreshBranches = () => fetchBranchesAdmin().then((r) => r.ok && setBranches(r.items));
  const refreshSemesters = () => loadSemesters(schemeId, branchId);
  const refreshSubjects = () => loadSubjects(semesterId);
  const refreshModules = () => loadModules(subjectId);

  const scheme = schemes.find((s) => s.id === schemeId) ?? null;
  const branch = branches.find((b) => b.id === branchId) ?? null;
  const semester = semesters.find((s) => s.id === semesterId) ?? null;
  const subject = subjects.find((s) => s.id === subjectId) ?? null;

  return (
    <div className="space-y-6">
      {loadError ? <p className="text-danger text-sm">{loadError}</p> : null}

      {/* Breadcrumb of the current drill path */}
      <nav aria-label="Academic path" className="text-muted-foreground flex flex-wrap items-center gap-1 text-sm">
        <span className="text-foreground font-medium">Catalog</span>
        {scheme && <Crumb label={scheme.name} />}
        {branch && <Crumb label={branch.code} />}
        {semester && <Crumb label={`Sem ${semester.number}`} />}
        {subject && <Crumb label={subject.code ?? subject.name} />}
      </nav>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Schemes */}
        <SchemesPanel schemes={schemes} selectedId={schemeId} onSelect={selectScheme} onChanged={refreshSchemes} />

        {/* Branches */}
        <BranchesPanel branches={branches} selectedId={branchId} onSelect={selectBranch} onChanged={refreshBranches} />
      </div>

      {/* Semesters */}
      {schemeId && branchId ? (
        <SemestersPanel
          schemeId={schemeId}
          branchId={branchId}
          semesters={semesters}
          selectedId={semesterId}
          onSelect={selectSemester}
          onChanged={refreshSemesters}
        />
      ) : (
        <Panel title="Semesters" subtitle="Select a scheme and a branch above to manage semesters." >
          <p className="text-muted-foreground text-sm">No scheme/branch selected.</p>
        </Panel>
      )}

      {/* Subjects */}
      {semesterId && scheme && branch && semester ? (
        <SubjectsPanel
          schemeId={schemeId}
          branchId={branchId}
          semesterId={semesterId}
          subjects={subjects}
          selectedId={subjectId}
          onSelect={selectSubject}
          onChanged={refreshSubjects}
        />
      ) : (
        <Panel title="Subjects" subtitle="Select a semester to manage its subjects.">
          <p className="text-muted-foreground text-sm">No semester selected.</p>
        </Panel>
      )}

      {/* Modules */}
      {subjectId && subject ? (
        <ModulesPanel subjectId={subjectId} modules={modules} onChanged={refreshModules} />
      ) : (
        <Panel title="Modules" subtitle="Select a subject to manage and reorder its modules.">
          <p className="text-muted-foreground text-sm">No subject selected.</p>
        </Panel>
      )}
    </div>
  );
}

function Crumb({ label }: { label: string }) {
  return (
    <span className="flex items-center gap-1">
      <ChevronRight className="size-3.5" aria-hidden />
      <span>{label}</span>
    </span>
  );
}

// ---------------------------------------------------------------------------
// Generic row with select / edit / archive affordances
// ---------------------------------------------------------------------------
function EntityRow({
  active,
  selected,
  onSelect,
  children,
  actions,
}: {
  active: boolean;
  selected?: boolean;
  onSelect?: () => void;
  children: React.ReactNode;
  actions: React.ReactNode;
}) {
  return (
    <li className={cn("flex items-center justify-between gap-2 rounded-lg border px-3 py-2", selected && "border-primary bg-primary/5", !active && "opacity-70")}>
      <button
        type="button"
        onClick={onSelect}
        disabled={!onSelect}
        className={cn("flex min-w-0 flex-1 items-center gap-2 text-left", onSelect && "cursor-pointer")}
      >
        {children}
      </button>
      <div className="flex shrink-0 items-center gap-1">{actions}</div>
    </li>
  );
}

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" aria-label={label} title={label} onClick={onClick} disabled={disabled}>
      {children}
    </Button>
  );
}

// ---------------------------------------------------------------------------
// Schemes
// ---------------------------------------------------------------------------
function SchemesPanel({ schemes, selectedId, onSelect, onChanged }: { schemes: Scheme[]; selectedId: string; onSelect: (id: string) => void; onChanged: () => void }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <Panel
      title="Schemes"
      subtitle="VTU academic schemes."
      action={
        <Button type="button" size="sm" variant="outline" onClick={() => setCreating((v) => !v)}>
          <Plus className="size-4" /> New
        </Button>
      }
    >
      {creating && (
        <SchemeForm
          onCancel={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            onChanged();
          }}
        />
      )}
      <ul className="mt-3 space-y-2">
        {schemes.length === 0 && <p className="text-muted-foreground text-sm">No schemes yet.</p>}
        {schemes.map((s) =>
          editing === s.id ? (
            <li key={s.id}>
              <SchemeForm scheme={s} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />
            </li>
          ) : (
            <EntityRow
              key={s.id}
              active={s.is_active}
              selected={selectedId === s.id}
              onSelect={() => onSelect(s.id)}
              actions={
                <>
                  {statusPill(s.is_active)}
                  <IconBtn label="Edit scheme" onClick={() => setEditing(s.id)}><Pencil className="size-4" /></IconBtn>
                  <ArchiveToggle active={s.is_active} onToggle={(next) => updateSchemeAction({ id: s.id, name: s.name, year: s.year, isActive: next }).then(onChanged)} />
                  <DeleteEntityButton kind="scheme" id={s.id} label={s.name} onDeleted={onChanged} />
                </>
              }
            >
              <span className="truncate font-medium">{s.name}</span>
              {s.year ? <span className="text-muted-foreground text-xs">{s.year}</span> : null}
            </EntityRow>
          )
        )}
      </ul>
    </Panel>
  );
}

function SchemeForm({ scheme, onCancel, onSaved }: { scheme?: Scheme; onCancel: () => void; onSaved: () => void }) {
  const [name, setName] = useState(scheme?.name ?? "");
  const [year, setYear] = useState(scheme?.year != null ? String(scheme.year) : "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, start] = useTransition();

  const submit = () => {
    setErrors({});
    start(async () => {
      const res = scheme
        ? await updateSchemeAction({ id: scheme.id, name, year })
        : await createSchemeAction({ name, year });
      if (res.ok) onSaved();
      else setErrors(res.fieldErrors ?? { form: res.message ?? "Failed to save." });
    });
  };

  return (
    <div className="bg-muted/40 space-y-3 rounded-lg border p-3">
      <div>
        <Label htmlFor="scheme-name">Name</Label>
        <Input id="scheme-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. 2022 Scheme" />
        <FieldError msg={errors.name} />
      </div>
      <div>
        <Label htmlFor="scheme-year">Year (optional)</Label>
        <Input id="scheme-year" value={year} onChange={(e) => setYear(e.target.value)} placeholder="e.g. 2022" inputMode="numeric" />
        <FieldError msg={errors.year} />
      </div>
      <FormButtons onCancel={onCancel} onSubmit={submit} pending={pending} formError={errors.form} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Branches
// ---------------------------------------------------------------------------
function BranchesPanel({ branches, selectedId, onSelect, onChanged }: { branches: Branch[]; selectedId: string; onSelect: (id: string) => void; onChanged: () => void }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <Panel
      title="Branches"
      subtitle="Engineering branches (global across schemes)."
      action={
        <Button type="button" size="sm" variant="outline" onClick={() => setCreating((v) => !v)}>
          <Plus className="size-4" /> New
        </Button>
      }
    >
      {creating && <BranchForm onCancel={() => setCreating(false)} onSaved={() => { setCreating(false); onChanged(); }} />}
      <ul className="mt-3 space-y-2">
        {branches.length === 0 && <p className="text-muted-foreground text-sm">No branches yet.</p>}
        {branches.map((b) =>
          editing === b.id ? (
            <li key={b.id}>
              <BranchForm branch={b} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />
            </li>
          ) : (
            <EntityRow
              key={b.id}
              active={b.is_active}
              selected={selectedId === b.id}
              onSelect={() => onSelect(b.id)}
              actions={
                <>
                  {statusPill(b.is_active)}
                  <IconBtn label="Edit branch" onClick={() => setEditing(b.id)}><Pencil className="size-4" /></IconBtn>
                  <ArchiveToggle active={b.is_active} onToggle={(next) => updateBranchAction({ id: b.id, name: b.name, code: b.code, isActive: next }).then(onChanged)} />
                  <DeleteEntityButton kind="branch" id={b.id} label={b.name} onDeleted={onChanged} />
                </>
              }
            >
              <span className="bg-muted rounded px-1.5 py-0.5 text-xs font-semibold">{b.code}</span>
              <span className="truncate">{b.name}</span>
            </EntityRow>
          )
        )}
      </ul>
    </Panel>
  );
}

function BranchForm({ branch, onCancel, onSaved }: { branch?: Branch; onCancel: () => void; onSaved: () => void }) {
  const [name, setName] = useState(branch?.name ?? "");
  const [code, setCode] = useState(branch?.code ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, start] = useTransition();

  const submit = () => {
    setErrors({});
    start(async () => {
      const res = branch ? await updateBranchAction({ id: branch.id, name, code }) : await createBranchAction({ name, code });
      if (res.ok) onSaved();
      else setErrors(res.fieldErrors ?? { form: res.message ?? "Failed to save." });
    });
  };

  return (
    <div className="bg-muted/40 space-y-3 rounded-lg border p-3">
      <div>
        <Label htmlFor="branch-name">Name</Label>
        <Input id="branch-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Computer Science and Engineering" />
        <FieldError msg={errors.name} />
      </div>
      <div>
        <Label htmlFor="branch-code">Code</Label>
        <Input id="branch-code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. CSE" />
        <FieldError msg={errors.code} />
      </div>
      <FormButtons onCancel={onCancel} onSubmit={submit} pending={pending} formError={errors.form} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Semesters
// ---------------------------------------------------------------------------
function SemestersPanel({
  schemeId,
  branchId,
  semesters,
  selectedId,
  onSelect,
  onChanged,
}: {
  schemeId: string;
  branchId: string;
  semesters: Semester[];
  selectedId: string;
  onSelect: (id: string) => void;
  onChanged: () => void;
}) {
  const [creating, setCreating] = useState(false);
  const [number, setNumber] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, start] = useTransition();

  const submit = () => {
    setErrors({});
    start(async () => {
      const res = await createSemesterAction({ schemeId, branchId, number });
      if (res.ok) {
        setNumber("");
        setCreating(false);
        onChanged();
      } else setErrors(res.fieldErrors ?? { form: res.message ?? "Failed to save." });
    });
  };

  return (
    <Panel
      title="Semesters"
      subtitle="Semesters for the selected scheme and branch."
      action={
        <Button type="button" size="sm" variant="outline" onClick={() => setCreating((v) => !v)}>
          <Plus className="size-4" /> New
        </Button>
      }
    >
      {creating && (
        <div className="bg-muted/40 mb-3 space-y-3 rounded-lg border p-3">
          <div>
            <Label htmlFor="sem-number">Semester number (1–12)</Label>
            <Input id="sem-number" value={number} onChange={(e) => setNumber(e.target.value)} inputMode="numeric" placeholder="e.g. 3" />
            <FieldError msg={errors.number} />
          </div>
          <FormButtons onCancel={() => setCreating(false)} onSubmit={submit} pending={pending} formError={errors.form} />
        </div>
      )}
      <ul className="flex flex-wrap gap-2">
        {semesters.length === 0 && <p className="text-muted-foreground text-sm">No semesters yet.</p>}
        {semesters.map((s) => (
          <li key={s.id}>
            <div className={cn("flex items-center gap-1 rounded-lg border px-2 py-1", selectedId === s.id && "border-primary bg-primary/5", !s.is_active && "opacity-60")}>
              <button type="button" onClick={() => onSelect(s.id)} className="cursor-pointer px-1 text-sm font-medium">
                Sem {s.number}
              </button>
              <ArchiveToggle active={s.is_active} onToggle={(next) => updateSemesterAction({ id: s.id, number: s.number, isActive: next }).then(onChanged)} />
              <DeleteEntityButton kind="semester" id={s.id} label={`Semester ${s.number}`} onDeleted={onChanged} />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------
function SubjectsPanel({
  schemeId,
  branchId,
  semesterId,
  subjects,
  selectedId,
  onSelect,
  onChanged,
}: {
  schemeId: string;
  branchId: string;
  semesterId: string;
  subjects: Subject[];
  selectedId: string;
  onSelect: (id: string) => void;
  onChanged: () => void;
}) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <Panel
      title="Subjects"
      subtitle="Subjects in the selected semester."
      action={
        <Button type="button" size="sm" variant="outline" onClick={() => setCreating((v) => !v)}>
          <Plus className="size-4" /> New
        </Button>
      }
    >
      {creating && (
        <SubjectForm
          scope={{ schemeId, branchId, semesterId }}
          onCancel={() => setCreating(false)}
          onSaved={() => { setCreating(false); onChanged(); }}
        />
      )}
      <ul className="mt-3 space-y-2">
        {subjects.length === 0 && <p className="text-muted-foreground text-sm">No subjects yet.</p>}
        {subjects.map((s) =>
          editing === s.id ? (
            <li key={s.id}>
              <SubjectForm subject={s} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />
            </li>
          ) : (
            <EntityRow
              key={s.id}
              active={s.is_active}
              selected={selectedId === s.id}
              onSelect={() => onSelect(s.id)}
              actions={
                <>
                  {statusPill(s.is_active)}
                  <IconBtn label="Edit subject" onClick={() => setEditing(s.id)}><Pencil className="size-4" /></IconBtn>
                  <ArchiveToggle
                    active={s.is_active}
                    onToggle={(next) => updateSubjectAction({ id: s.id, name: s.name, code: s.code, credits: s.credits, isActive: next }).then(onChanged)}
                  />
                  <DeleteEntityButton kind="subject" id={s.id} label={s.name} onDeleted={onChanged} />
                </>
              }
            >
              {s.code ? <span className="bg-muted rounded px-1.5 py-0.5 text-xs font-semibold">{s.code}</span> : null}
              <span className="truncate">{s.name}</span>
              {s.credits != null ? <span className="text-muted-foreground text-xs">{s.credits} cr</span> : null}
            </EntityRow>
          )
        )}
      </ul>
    </Panel>
  );
}

function SubjectForm({
  subject,
  scope,
  onCancel,
  onSaved,
}: {
  subject?: Subject;
  scope?: { schemeId: string; branchId: string; semesterId: string };
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(subject?.name ?? "");
  const [code, setCode] = useState(subject?.code ?? "");
  const [credits, setCredits] = useState(subject?.credits != null ? String(subject.credits) : "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, start] = useTransition();

  const submit = () => {
    setErrors({});
    start(async () => {
      const res = subject
        ? await updateSubjectAction({ id: subject.id, name, code, credits })
        : await createSubjectAction({ ...scope!, name, code, credits });
      if (res.ok) onSaved();
      else setErrors(res.fieldErrors ?? { form: res.message ?? "Failed to save." });
    });
  };

  return (
    <div className="bg-muted/40 space-y-3 rounded-lg border p-3">
      <div>
        <Label htmlFor="subject-name">Name</Label>
        <Input id="subject-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Operating Systems" />
        <FieldError msg={errors.name} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label htmlFor="subject-code">Code (optional)</Label>
          <Input id="subject-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. BCS303" />
          <FieldError msg={errors.code} />
        </div>
        <div>
          <Label htmlFor="subject-credits">Credits (optional)</Label>
          <Input id="subject-credits" value={credits} onChange={(e) => setCredits(e.target.value)} inputMode="numeric" placeholder="e.g. 4" />
          <FieldError msg={errors.credits} />
        </div>
      </div>
      <FormButtons onCancel={onCancel} onSubmit={submit} pending={pending} formError={errors.form} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Modules (with reorder)
// ---------------------------------------------------------------------------
function ModulesPanel({ subjectId, modules, onChanged }: { subjectId: string; modules: Module[]; onChanged: () => void }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [order, setOrder] = useState<Module[]>(modules);
  const [reorderError, setReorderError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const startReorder = () => {
    setOrder(modules);
    setReordering(true);
  };

  const move = (idx: number, dir: -1 | 1) => {
    const next = [...order];
    const j = idx + dir;
    if (j < 0 || j >= next.length) return;
    [next[idx], next[j]] = [next[j], next[idx]];
    setOrder(next);
  };

  const saveOrder = () => {
    setReorderError(null);
    start(async () => {
      const res = await reorderModulesAction({ subjectId, orderedIds: order.map((m) => m.id) });
      if (res.ok) {
        setReordering(false);
        onChanged();
      } else setReorderError(res.message ?? "Failed to reorder.");
    });
  };

  const list = reordering ? order : modules;

  return (
    <Panel
      title="Modules"
      subtitle="Numbered units within the subject."
      action={
        <div className="flex gap-2">
          {modules.length > 1 &&
            (reordering ? (
              <>
                <Button type="button" size="sm" variant="ghost" onClick={() => { setReordering(false); setOrder(modules); }} disabled={pending}>
                  Cancel
                </Button>
                <Button type="button" size="sm" onClick={saveOrder} disabled={pending}>
                  {pending ? "Saving…" : "Save order"}
                </Button>
              </>
            ) : (
              <Button type="button" size="sm" variant="outline" onClick={startReorder}>
                Reorder
              </Button>
            ))}
          {!reordering && (
            <Button type="button" size="sm" variant="outline" onClick={() => setCreating((v) => !v)}>
              <Plus className="size-4" /> New
            </Button>
          )}
        </div>
      }
    >
      {reorderError ? <p className="text-danger mb-2 text-sm">{reorderError}</p> : null}
      {creating && !reordering && (
        <ModuleForm
          subjectId={subjectId}
          nextNumber={(modules.reduce((max, m) => Math.max(max, m.number), 0) || 0) + 1}
          onCancel={() => setCreating(false)}
          onSaved={() => { setCreating(false); onChanged(); }}
        />
      )}
      <ul className="mt-3 space-y-2">
        {list.length === 0 && <p className="text-muted-foreground text-sm">No modules yet.</p>}
        {list.map((m, idx) =>
          editing === m.id && !reordering ? (
            <li key={m.id}>
              <ModuleForm module={m} subjectId={subjectId} onCancel={() => setEditing(null)} onSaved={() => { setEditing(null); onChanged(); }} />
            </li>
          ) : (
            <EntityRow
              key={m.id}
              active={m.is_active}
              actions={
                reordering ? (
                  <>
                    <IconBtn label="Move up" onClick={() => move(idx, -1)} disabled={idx === 0}><ArrowUp className="size-4" /></IconBtn>
                    <IconBtn label="Move down" onClick={() => move(idx, 1)} disabled={idx === list.length - 1}><ArrowDown className="size-4" /></IconBtn>
                  </>
                ) : (
                  <>
                    {statusPill(m.is_active)}
                    <IconBtn label="Edit module" onClick={() => setEditing(m.id)}><Pencil className="size-4" /></IconBtn>
                    <ArchiveToggle active={m.is_active} onToggle={(next) => updateModuleAction({ id: m.id, name: m.name, number: m.number, isActive: next }).then(onChanged)} />
                    <DeleteEntityButton kind="module" id={m.id} label={m.name} onDeleted={onChanged} />
                  </>
                )
              }
            >
              <span className="bg-muted rounded px-1.5 py-0.5 text-xs font-semibold">{m.number}</span>
              <span className="truncate">{m.name}</span>
            </EntityRow>
          )
        )}
      </ul>
    </Panel>
  );
}

function ModuleForm({ module, subjectId, nextNumber, onCancel, onSaved }: { module?: Module; subjectId: string; nextNumber?: number; onCancel: () => void; onSaved: () => void }) {
  const [name, setName] = useState(module?.name ?? "");
  const [number, setNumber] = useState(module?.number != null ? String(module.number) : nextNumber != null ? String(nextNumber) : "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [pending, start] = useTransition();

  const submit = () => {
    setErrors({});
    start(async () => {
      const res = module ? await updateModuleAction({ id: module.id, name, number }) : await createModuleAction({ subjectId, name, number });
      if (res.ok) onSaved();
      else setErrors(res.fieldErrors ?? { form: res.message ?? "Failed to save." });
    });
  };

  return (
    <div className="bg-muted/40 space-y-3 rounded-lg border p-3">
      <div className="grid grid-cols-[5rem_1fr] gap-3">
        <div>
          <Label htmlFor="module-number">No.</Label>
          <Input id="module-number" value={number} onChange={(e) => setNumber(e.target.value)} inputMode="numeric" />
          <FieldError msg={errors.number} />
        </div>
        <div>
          <Label htmlFor="module-name">Title</Label>
          <Input id="module-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Introduction to Python" />
          <FieldError msg={errors.name} />
        </div>
      </div>
      <FormButtons onCancel={onCancel} onSubmit={submit} pending={pending} formError={errors.form} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shared bits
// ---------------------------------------------------------------------------
function ArchiveToggle({ active, onToggle }: { active: boolean; onToggle: (next: boolean) => void }) {
  const [pending, start] = useTransition();
  return (
    <IconBtn
      label={active ? "Archive" : "Restore"}
      disabled={pending}
      onClick={() => start(() => Promise.resolve(onToggle(!active)))}
    >
      {active ? <Archive className="size-4" /> : <RotateCcw className="size-4" />}
    </IconBtn>
  );
}

function FormButtons({ onCancel, onSubmit, pending, formError }: { onCancel: () => void; onSubmit: () => void; pending: boolean; formError?: string }) {
  return (
    <div className="space-y-2">
      {formError ? <p className="text-danger text-sm">{formError}</p> : null}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel} disabled={pending}>
          <X className="size-4" /> Cancel
        </Button>
        <Button type="button" size="sm" onClick={onSubmit} disabled={pending}>
          <Check className="size-4" /> {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
