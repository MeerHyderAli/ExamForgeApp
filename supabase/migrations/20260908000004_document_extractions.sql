-- ============================================================================
-- ExamForge — Phase 11B: document processing & extraction storage
-- ----------------------------------------------------------------------------
-- Forward-only. Nothing is dropped; existing rows keep their data.
--
--  1. DOCX joins the accepted upload formats (mime CHECK widened).
--  2. processing_status gains 'skipped' (analysis_enabled = false → the
--     document is intentionally never processed). Rows that 11A.1 marked
--     'ready' purely because analysis was disabled are re-labelled
--     'skipped'; documents with real extractions do not exist yet, so no
--     'ready' row is misclassified.
--  3. Admins may now update processing_status / error_message (the
--     processing core's optimistic claim `UPDATE … WHERE processing_status
--     IN (…)` is the concurrency guard).
--  4. public.document_extractions — ONE current extraction per document
--     (document_id UNIQUE; reprocessing overwrites). Internal/admin-only:
--     no grant to anon, RLS admin-only for authenticated, no DELETE at all.
--     Extracted text is never exposed through student_documents.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. DOCX uploads
-- ----------------------------------------------------------------------------
alter table public.document_sources drop constraint document_sources_mime_valid;
alter table public.document_sources
  add constraint document_sources_mime_valid
    check (mime_type in (
      'application/pdf',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'image/jpeg',
      'image/png'
    ));

-- ----------------------------------------------------------------------------
-- 2. processing_status: + 'skipped'
-- ----------------------------------------------------------------------------
alter table public.document_sources drop constraint document_sources_processing_status_valid;
alter table public.document_sources
  add constraint document_sources_processing_status_valid
    check (processing_status in ('pending', 'processing', 'ready', 'failed', 'skipped'));

update public.document_sources
   set processing_status = 'skipped'
 where analysis_enabled = false
   and processing_status = 'ready';

-- 'ready' rows with analysis enabled were only ever produced by the 11A→11A.1
-- status mapping ("processed" legacy rows); no extraction exists for them, so
-- they must be processed by the new pipeline: back to 'pending'.
update public.document_sources
   set processing_status = 'pending'
 where analysis_enabled = true
   and processing_status = 'ready';

comment on column public.document_sources.processing_status is
  'Extraction lifecycle (independent of publication_status): pending → processing → ready | failed; skipped = analysis_enabled is false, never processed. ready means a completed extraction row exists in document_extractions.';

-- ----------------------------------------------------------------------------
-- 3. Admin may drive the processing lifecycle
-- ----------------------------------------------------------------------------
grant update (processing_status, error_message) on public.document_sources to authenticated;
-- (the "admins can update" policy from 11A.1 already gates WHO may update)

-- ----------------------------------------------------------------------------
-- 4. document_extractions
-- ----------------------------------------------------------------------------
create table public.document_extractions (
  id                  uuid primary key default gen_random_uuid(),
  document_id         uuid not null unique references public.document_sources (id) on delete cascade,
  extraction_status   text not null default 'pending',
  extraction_method   text,
  extracted_text      text,
  page_count          integer,
  character_count     integer not null default 0,
  word_count          integer not null default 0,
  language            text,
  text_quality_score  integer,
  ocr_pages           integer,
  -- sha256 of the source bytes at processing time: lets a later phase detect
  -- that a replaced file made this extraction stale.
  source_sha256       text,
  error_code          text,
  error_message       text,
  processed_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),

  constraint document_extractions_status_valid
    check (extraction_status in ('pending', 'processing', 'completed', 'failed')),
  constraint document_extractions_method_valid
    check (extraction_method is null or extraction_method in ('pdf_native', 'docx_native', 'ocr', 'manual')),
  constraint document_extractions_quality_range
    check (text_quality_score is null or (text_quality_score between 0 and 100)),
  constraint document_extractions_counts_nonnegative
    check (character_count >= 0 and word_count >= 0 and (page_count is null or page_count >= 0) and (ocr_pages is null or ocr_pages >= 0)),
  constraint document_extractions_completed_has_text
    check (extraction_status <> 'completed' or (extracted_text is not null and extraction_method is not null and processed_at is not null)),
  constraint document_extractions_error_only_when_failed
    check (extraction_status = 'failed' or (error_code is null and error_message is null)),
  constraint document_extractions_sha256_format
    check (source_sha256 is null or source_sha256 ~ '^[0-9a-f]{64}$')
);

comment on table public.document_extractions is
  'Phase 11B: normalized text extracted from a document_sources file (one current row per document; reprocessing overwrites). Internal/admin-only — students never see it. Feeds Phase 11C academic analysis.';
comment on column public.document_extractions.extraction_method is
  'How the text was obtained: pdf_native | docx_native | ocr | manual. Distinct from document_sources.document_type.';
comment on column public.document_extractions.text_quality_score is
  '0–100 deterministic usability score of the extracted text (not academic accuracy).';

create trigger document_extractions_set_updated_at
  before update on public.document_extractions
  for each row execute function public.set_updated_at();

-- Phase 11C query pattern: "AI-ready documents" = completed extractions.
create index document_extractions_status_idx on public.document_extractions (extraction_status);

-- RLS: admin-only; no delete for anyone through the API.
alter table public.document_extractions enable row level security;
revoke all on public.document_extractions from anon, authenticated, service_role, public;
grant select, insert, update on public.document_extractions to authenticated;

create policy "document_extractions: admins can read"
  on public.document_extractions for select to authenticated
  using (public.is_admin());
create policy "document_extractions: admins can insert"
  on public.document_extractions for insert to authenticated
  with check (public.is_admin());
create policy "document_extractions: admins can update"
  on public.document_extractions for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
