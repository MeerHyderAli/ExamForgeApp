-- ============================================================================
-- ExamForge — Phase 7: marks apply to exam mode only
-- ----------------------------------------------------------------------------
-- Learn-mode answers are not marks-calibrated, so storing a marks value for
-- them would be fabricated metadata. Make `marks` nullable and tie it to the
-- mode: exam answers MUST carry 2/5/10, learn answers MUST carry NULL.
-- Existing rows are unaffected (all existing rows are exam-style with marks).
-- ============================================================================

alter table public.generated_answers
  alter column marks drop not null;

alter table public.generated_answers
  drop constraint generated_answers_marks_valid;

alter table public.generated_answers
  add constraint generated_answers_marks_valid check (
    case mode
      when 'exam'  then marks is not null and marks in (2, 5, 10)
      when 'learn' then marks is null
      else true  -- unknown modes are rejected by generated_answers_mode_valid
    end
  );

comment on column public.generated_answers.marks is
  'Target marks for exam-mode answers (2/5/10). NULL for learn mode.';
