-- Migration 033 (Postgres/Supabase):
-- Add number_config metadata for number fields.

ALTER TABLE form_fields
  ADD COLUMN IF NOT EXISTS number_config JSONB NULL;
