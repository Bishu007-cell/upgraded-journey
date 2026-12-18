-- Migration 032 (Postgres/Supabase):
-- Ensure audit_logs status fields support PARTIALLY_APPROVED.

ALTER TABLE audit_logs
  ALTER COLUMN previous_status TYPE VARCHAR(32) USING previous_status::text,
  ALTER COLUMN new_status TYPE VARCHAR(32) USING new_status::text,
  ALTER COLUMN new_status SET NOT NULL;

DO $$
DECLARE
    c RECORD;
BEGIN
    FOR c IN
        SELECT conname
        FROM pg_constraint
        WHERE conrelid = 'audit_logs'::regclass
          AND contype = 'c'
          AND (
              pg_get_constraintdef(oid) ILIKE '%previous_status%'
              OR pg_get_constraintdef(oid) ILIKE '%new_status%'
          )
    LOOP
        EXECUTE format('ALTER TABLE audit_logs DROP CONSTRAINT %I', c.conname);
    END LOOP;
END $$;

ALTER TABLE audit_logs
  ADD CONSTRAINT chk_audit_logs_previous_status
  CHECK (
    previous_status IS NULL
    OR previous_status IN ('DRAFT', 'PENDING', 'PARTIALLY_APPROVED', 'APPROVED', 'REJECTED')
  ),
  ADD CONSTRAINT chk_audit_logs_new_status
  CHECK (new_status IN ('DRAFT', 'PENDING', 'PARTIALLY_APPROVED', 'APPROVED', 'REJECTED'));
