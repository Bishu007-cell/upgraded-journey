-- Migration 036 (Postgres/Supabase):
-- Allow duplicate template names globally; enforce uniqueness in scope at app level.

ALTER TABLE form_templates DROP CONSTRAINT IF EXISTS form_templates_template_name_key;
DROP INDEX IF EXISTS template_name;
DROP INDEX IF EXISTS form_templates_template_name_key;

CREATE INDEX IF NOT EXISTS idx_form_templates_name_scope
  ON form_templates (template_name, zone_id, woreda_id);
