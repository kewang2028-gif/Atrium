-- =============================================================================
-- 20261217000100 Statement review statuses
--
-- Uploaded statements now move through: pending (uploaded) -> processing
-- (extracting) -> processed (extracted, in review) -> approved (committed to
-- the ledger or a draft budget) or discarded. 'failed' marks an extraction
-- that did not complete. New enum values cannot be used in the transaction
-- that adds them, so they get their own migration.
-- =============================================================================

alter type public.statement_status add value if not exists 'approved';
alter type public.statement_status add value if not exists 'discarded';
