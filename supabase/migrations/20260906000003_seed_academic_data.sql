-- ============================================================================
-- ExamForge AI (VTU Prep AI) — Phase 3: academic seed data
-- ============================================================================
--
-- Seeds a deliberately SMALL starting dataset:
--   * Scheme:    2022 Scheme
--   * Branches:  CSE, ISE, AIML
--   * Semesters: 1–8 for every (scheme, branch) pair
--   * Subjects:  a handful of real 2022-scheme subjects for Sem 3
--                (shared across CSE / ISE / AIML where VTU shares them)
--   * Modules:   5 modules for each seeded subject
--
-- HOW TO EXTEND
--   Add rows to the VALUES lists below (or a new migration that follows the
--   same pattern). Everything is keyed by natural keys and uses
--   ON CONFLICT DO NOTHING, so this file is safe to re-run and new rows are
--   added without touching existing ones. Never hardcode this data in the
--   frontend — always read it from the database.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Schemes
-- ----------------------------------------------------------------------------
insert into public.schemes (name, year) values
  ('2022 Scheme', 2022)
on conflict (name) do nothing;

-- ----------------------------------------------------------------------------
-- 2. Branches
-- ----------------------------------------------------------------------------
insert into public.branches (name, code) values
  ('Computer Science and Engineering',              'CSE'),
  ('Information Science and Engineering',           'ISE'),
  ('Artificial Intelligence and Machine Learning',  'AIML')
on conflict (code) do nothing;

-- ----------------------------------------------------------------------------
-- 3. Semesters — 1..8 for every active (scheme, branch)
-- ----------------------------------------------------------------------------
insert into public.semesters (scheme_id, branch_id, number)
select s.id, b.id, n
from public.schemes s
cross join public.branches b
cross join generate_series(1, 8) as n
where s.name = '2022 Scheme'
  and b.code in ('CSE', 'ISE', 'AIML')
on conflict (scheme_id, branch_id, number) do nothing;

-- ----------------------------------------------------------------------------
-- 4. Subjects + modules
--
-- One CTE holds the subject list with the branches it applies to; the
-- second holds the module list per subject code. Both are joined onto the
-- hierarchy by natural keys, so adding a subject is a one-line change.
-- ----------------------------------------------------------------------------
with subject_seed (scheme_name, branch_codes, semester_number, subject_code, subject_name) as (
  values
    -- 2022 Scheme · Semester 3 (common to CSE / ISE / AIML)
    ('2022 Scheme', array['CSE','ISE','AIML'], 3, 'BCS301', 'Mathematics for Computer Science'),
    ('2022 Scheme', array['CSE','ISE','AIML'], 3, 'BCS302', 'Digital Design and Computer Organization'),
    ('2022 Scheme', array['CSE','ISE','AIML'], 3, 'BCS303', 'Operating Systems'),
    ('2022 Scheme', array['CSE','ISE','AIML'], 3, 'BCS304', 'Data Structures and Applications'),
    ('2022 Scheme', array['CSE','ISE','AIML'], 3, 'BPLCK105B', 'Programming in Python')
)
insert into public.subjects (scheme_id, branch_id, semester_id, code, name)
select sem.scheme_id, sem.branch_id, sem.id, ss.subject_code, ss.subject_name
from subject_seed ss
join public.schemes  sch on sch.name = ss.scheme_name
join public.branches br  on br.code = any (ss.branch_codes)
join public.semesters sem
  on sem.scheme_id = sch.id
 and sem.branch_id = br.id
 and sem.number    = ss.semester_number
on conflict (semester_id, name) do nothing;

with module_seed (subject_code, module_number, module_name) as (
  values
    -- Programming in Python
    ('BPLCK105B', 1, 'Introduction to Python'),
    ('BPLCK105B', 2, 'Python Data Types and Operators'),
    ('BPLCK105B', 3, 'Control Flow and Functions'),
    ('BPLCK105B', 4, 'Lists, Tuples and Dictionaries'),
    ('BPLCK105B', 5, 'Files and Object-Oriented Programming'),

    -- Data Structures and Applications
    ('BCS304', 1, 'Introduction to Data Structures, Arrays and Structures'),
    ('BCS304', 2, 'Stacks and Queues'),
    ('BCS304', 3, 'Linked Lists'),
    ('BCS304', 4, 'Trees'),
    ('BCS304', 5, 'Graphs, Hashing and Priority Queues'),

    -- Operating Systems
    ('BCS303', 1, 'Introduction to Operating Systems and System Structures'),
    ('BCS303', 2, 'Process Management and Multithreaded Programming'),
    ('BCS303', 3, 'Process Synchronization and Deadlocks'),
    ('BCS303', 4, 'Memory Management and Virtual Memory'),
    ('BCS303', 5, 'File System, Secondary Storage and Protection'),

    -- Digital Design and Computer Organization
    ('BCS302', 1, 'Introduction to Digital Design and Combinational Logic'),
    ('BCS302', 2, 'Sequential Logic Circuits and Flip-Flops'),
    ('BCS302', 3, 'Basic Structure of Computers and Machine Instructions'),
    ('BCS302', 4, 'Input/Output Organization'),
    ('BCS302', 5, 'Memory System and Basic Processing Unit'),

    -- Mathematics for Computer Science
    ('BCS301', 1, 'Probability Distributions'),
    ('BCS301', 2, 'Joint Probability Distribution and Markov Chains'),
    ('BCS301', 3, 'Statistical Inference I'),
    ('BCS301', 4, 'Statistical Inference II'),
    ('BCS301', 5, 'Design of Experiments and ANOVA')
)
insert into public.modules (subject_id, number, name)
select sub.id, ms.module_number, ms.module_name
from module_seed ms
join public.subjects sub on sub.code = ms.subject_code
on conflict (subject_id, number) do nothing;
