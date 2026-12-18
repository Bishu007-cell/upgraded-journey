-- Migration 035 (Postgres/Supabase):
-- Add submission schedule controls to form_types.
-- submission_days: JSON array of weekday codes, e.g. ["MON","WED"]
-- submission_months: JSON array of month numbers, e.g. [1,6,12]

ALTER TABLE form_types
  ADD COLUMN IF NOT EXISTS submission_days JSONB NULL,
  ADD COLUMN IF NOT EXISTS submission_months JSONB NULL;
