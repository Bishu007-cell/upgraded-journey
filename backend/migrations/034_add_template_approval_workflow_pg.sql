-- Migration 034 (Postgres/Supabase):
-- Add template approval workflow fields.

ALTER TABLE form_templates
  ADD COLUMN IF NOT EXISTS approval_status VARCHAR(16) NOT NULL DEFAULT 'APPROVED',
  ADD COLUMN IF NOT EXISTS approval_note TEXT NULL,
  ADD COLUMN IF NOT EXISTS approved_by BIGINT NULL,
  ADD COLUMN IF NOT EXISTS approved_at TIMESTAMP NULL;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'chk_form_templates_approval_status'
    ) THEN
        ALTER TABLE form_templates
          ADD CONSTRAINT chk_form_templates_approval_status
          CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED'));
    END IF;
END $$;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_constraint
        WHERE conname = 'fk_form_templates_approved_by'
    ) THEN
        ALTER TABLE form_templates
          ADD CONSTRAINT fk_form_templates_approved_by
          FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_form_templates_approval_status
  ON form_templates (approval_status);
