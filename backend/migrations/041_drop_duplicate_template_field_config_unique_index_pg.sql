-- Migration 041 (Postgres/Supabase):
-- Remove duplicate unique key on template_field_config(template_id, field_id).
-- Keep the canonical key:
--   template_field_config_template_id_field_id_key
-- If uq_template_field_config_template_field exists as a constraint, drop constraint.
-- If it exists as a standalone index, drop index.

ALTER TABLE public.template_field_config
  DROP CONSTRAINT IF EXISTS uq_template_field_config_template_field;

DROP INDEX IF EXISTS public.uq_template_field_config_template_field;
