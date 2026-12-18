-- Migration 046 (Postgres/Supabase):
-- Allow rejected status for woreda budget allocations.

ALTER TABLE woreda_budget_allocations
  DROP CONSTRAINT IF EXISTS ck_woreda_alloc_status;

ALTER TABLE woreda_budget_allocations
  ADD CONSTRAINT ck_woreda_alloc_status
  CHECK (status IN ('CALCULATED', 'APPROVED', 'REJECTED', 'LOCKED'));
