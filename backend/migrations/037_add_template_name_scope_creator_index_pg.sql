-- Migration 037 (Postgres/Supabase):
-- Optimize duplicate checks by creator + scope.

CREATE INDEX IF NOT EXISTS idx_form_templates_name_scope_creator
  ON form_templates (template_name, zone_id, woreda_id, created_by);
