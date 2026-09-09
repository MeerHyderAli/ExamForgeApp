-- ============================================================================
-- Phase 11D — Admin document deletion
-- ============================================================================
-- Forward-only. Re-enables hard deletion of document_sources for admins
-- (Phase 11A.1 removed the earlier unrestricted grant/policy).
--
-- What a delete touches (all verified against the live schema):
--   * document_extractions.document_id  → ON DELETE CASCADE  (removed)
--   * important_questions.source_document_id → ON DELETE SET NULL
--       (curated questions are never destroyed by removing a source file)
--   * important_question_generations   → no FK (history untouched)
--   * student_documents view            → row disappears (view over the table)
-- The R2 object is removed by the application after the row is gone.
--
-- Nothing existing is altered: one grant, one policy.
-- ============================================================================

grant delete on public.document_sources to authenticated;

create policy "document_sources: admins can delete"
  on public.document_sources for delete to authenticated
  using (public.is_admin());
