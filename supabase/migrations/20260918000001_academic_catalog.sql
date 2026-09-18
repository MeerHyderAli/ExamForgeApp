-- ============================================================================
-- ExamForge — Phase 32: Academic Catalog management (Stage 1)
-- ----------------------------------------------------------------------------
-- Forward-only, additive, data-preserving extension of the EXISTING canonical
-- academic tables (schemes → branches → semesters → subjects → modules).
--
-- This migration does NOT create a second academic hierarchy and does NOT
-- create replacement tables. It only:
--
--   1. adds `is_active` to `semesters` and `modules` (default true → every
--      existing row stays visible), matching the archive-over-delete
--      convention already used by schemes / branches / subjects;
--   2. adds a nullable `credits` column to `subjects` (catalog reference
--      metadata; NOT the student-entered `academic_result_subjects.credits`);
--   3. widens the semester-number CHECK from 1..8 to 1..12 — a sensible
--      supported range so programmes that are not exactly eight semesters can
--      be modelled, WITHOUT removing validation;
--   4. tightens student SELECT on `semesters` / `modules` to active rows only
--      (they were `using (true)`), and adds admin-only SELECT so admins can
--      still manage archived rows;
--   5. adds admin-only INSERT / UPDATE RLS policies + column grants on all
--      five catalog tables so the new /admin/academics surface can manage
--      them through the API (previously only migrations / the service role
--      could write academic data). NO hard-delete path is added: academic
--      rows are archived, never deleted (student & content FKs are RESTRICT).
--   6. adds `public.reorder_subject_modules()` — an atomic, admin-gated
--      helper to renumber a subject's modules without tripping the
--      per-subject unique index during the swap.
--
-- Scheme CALCULATION rules (src/features/results/schemes.ts) are untouched:
-- this migration only manages academic STRUCTURE.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. New columns
-- ----------------------------------------------------------------------------
alter table public.semesters
  add column is_active boolean not null default true;

alter table public.modules
  add column is_active boolean not null default true;

alter table public.subjects
  add column credits integer;

comment on column public.semesters.is_active is
  'Archive flag (Phase 32). Inactive semesters are hidden from students but kept so historical references stay intact.';
comment on column public.modules.is_active is
  'Archive flag (Phase 32). Inactive modules are hidden from students but kept so historical answers/quizzes keep their references.';
comment on column public.subjects.credits is
  'Optional catalog credit metadata (Phase 32). Distinct from the student-entered academic_result_subjects.credits used for SGPA/CGPA.';

-- ----------------------------------------------------------------------------
-- 2. Validation
-- ----------------------------------------------------------------------------
-- Widen the semester range (do not remove the constraint).
alter table public.semesters drop constraint semesters_number_valid;
alter table public.semesters
  add constraint semesters_number_valid check (number between 1 and 12);

-- Catalog credits must be a sane, non-negative value when present.
alter table public.subjects
  add constraint subjects_credits_valid check (credits is null or credits between 0 and 30);

-- ----------------------------------------------------------------------------
-- 3. Indexes for admin/student active filtering
-- ----------------------------------------------------------------------------
create index semesters_active_idx on public.semesters (scheme_id, branch_id, number) where is_active;
create index modules_active_idx   on public.modules (subject_id, number) where is_active;

-- ----------------------------------------------------------------------------
-- 4. Student SELECT: active rows only (was `using (true)`)
-- ----------------------------------------------------------------------------
-- Students should never see archived semesters / modules in discovery.
-- Historical own-data reads (generated_answers, quizzes, quiz_attempts,
-- study_progress) do NOT go through these policies — they read the student
-- tables directly under their own RLS — so archiving never breaks history.
drop policy "semesters: authenticated can read" on public.semesters;
create policy "semesters: authenticated can read active"
  on public.semesters for select to authenticated
  using (is_active);

drop policy "modules: authenticated can read" on public.modules;
create policy "modules: authenticated can read active"
  on public.modules for select to authenticated
  using (is_active);

-- ----------------------------------------------------------------------------
-- 5. Admin management: read everything, insert & update (admin-only)
-- ----------------------------------------------------------------------------
-- RLS policies are OR-combined (permissive): the student policies above stay
-- in force for students; these add full visibility + write for admins only.
-- `public.is_admin()` (Phase 11A) is a SECURITY DEFINER boolean about the
-- caller — the client can never supply it.

-- 5a. Admin can SELECT inactive rows too (students still see active only).
create policy "schemes: admins can read all"
  on public.schemes for select to authenticated using (public.is_admin());
create policy "branches: admins can read all"
  on public.branches for select to authenticated using (public.is_admin());
create policy "semesters: admins can read all"
  on public.semesters for select to authenticated using (public.is_admin());
create policy "subjects: admins can read all"
  on public.subjects for select to authenticated using (public.is_admin());
create policy "modules: admins can read all"
  on public.modules for select to authenticated using (public.is_admin());

-- 5b. Column-scoped write grants. The API role may attempt these operations;
--     the RLS policies below restrict them to admins. `id` / `created_at` are
--     never granted (managed by defaults), so they cannot be forged/changed.
grant insert (name, year, is_active) on public.schemes to authenticated;
grant update (name, year, is_active) on public.schemes to authenticated;

grant insert (name, code, is_active) on public.branches to authenticated;
grant update (name, code, is_active) on public.branches to authenticated;

grant insert (number, scheme_id, branch_id, is_active) on public.semesters to authenticated;
grant update (number, is_active) on public.semesters to authenticated;

grant insert (name, code, credits, scheme_id, branch_id, semester_id, is_active) on public.subjects to authenticated;
grant update (name, code, credits, is_active) on public.subjects to authenticated;

grant insert (name, number, subject_id, is_active) on public.modules to authenticated;
grant update (name, number, is_active) on public.modules to authenticated;

-- 5c. Admin-only INSERT / UPDATE policies (no DELETE policy anywhere:
--     academic rows are archived, never hard-deleted).
create policy "schemes: admins can insert"
  on public.schemes for insert to authenticated with check (public.is_admin());
create policy "schemes: admins can update"
  on public.schemes for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "branches: admins can insert"
  on public.branches for insert to authenticated with check (public.is_admin());
create policy "branches: admins can update"
  on public.branches for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "semesters: admins can insert"
  on public.semesters for insert to authenticated with check (public.is_admin());
create policy "semesters: admins can update"
  on public.semesters for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "subjects: admins can insert"
  on public.subjects for insert to authenticated with check (public.is_admin());
create policy "subjects: admins can update"
  on public.subjects for update to authenticated using (public.is_admin()) with check (public.is_admin());

create policy "modules: admins can insert"
  on public.modules for insert to authenticated with check (public.is_admin());
create policy "modules: admins can update"
  on public.modules for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. Atomic module reordering
-- ----------------------------------------------------------------------------
-- `modules_subject_number_unique (subject_id, number)` makes a naive swap
-- ("set A.number = B.number") fail mid-update. This SECURITY INVOKER function
-- renumbers a subject's modules in one transaction using a temporary offset,
-- so no intermediate state violates the unique index. It runs under the
-- caller's RLS identity: the admin UPDATE policy above authorizes the writes,
-- and a non-admin caller changes nothing (RLS matches no rows).
--
-- `p_ordered_ids` must be exactly the set of module ids for `p_subject_id`
-- (active and inactive alike), in the desired order. Otherwise it raises and
-- the transaction rolls back — partial reorders are impossible.
create or replace function public.reorder_subject_modules(
  p_subject_id uuid,
  p_ordered_ids uuid[]
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_total integer;
  v_given integer := coalesce(array_length(p_ordered_ids, 1), 0);
  v_offset integer := 1000000;  -- larger than any realistic module count
  i integer;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;

  select count(*) into v_total from public.modules where subject_id = p_subject_id;

  if v_total <> v_given then
    raise exception 'reorder must list every module of the subject exactly once'
      using errcode = '22023';
  end if;

  -- Move every current number out of the target 1..n range first.
  update public.modules
     set number = number + v_offset
   where subject_id = p_subject_id;

  -- Assign the requested order. A wrong/duplicate id updates 0 rows, leaving
  -- a module stranded in the offset range → the final guard catches it.
  for i in 1 .. v_given loop
    update public.modules
       set number = i
     where id = p_ordered_ids[i]
       and subject_id = p_subject_id;
  end loop;

  if exists (
    select 1 from public.modules
    where subject_id = p_subject_id and number > v_offset
  ) then
    raise exception 'reorder ids did not match the subject''s modules'
      using errcode = '22023';
  end if;
end;
$$;

comment on function public.reorder_subject_modules(uuid, uuid[]) is
  'Phase 32: atomically renumber a subject''s modules (1..n) from an ordered id list. Admin-gated by the modules UPDATE RLS policy; non-admins change nothing.';

revoke all on function public.reorder_subject_modules(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_subject_modules(uuid, uuid[]) to authenticated;
