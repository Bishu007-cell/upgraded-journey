-- Migration 042 (Postgres/Supabase):
-- Add template groups and link templates to groups for grouped filtering/export.

CREATE TABLE IF NOT EXISTS template_groups (
  id BIGSERIAL PRIMARY KEY,
  group_name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  zone_id BIGINT NULL REFERENCES zones(id) ON DELETE SET NULL,
  woreda_id BIGINT NULL REFERENCES woredas(id) ON DELETE SET NULL,
  department_id BIGINT NULL REFERENCES departments(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE template_groups
  DROP CONSTRAINT IF EXISTS uq_template_groups_creator_scope_name;

DROP INDEX IF EXISTS uq_template_groups_creator_scope_name;

-- Use a null-safe expression index instead of UNIQUE NULLS NOT DISTINCT,
-- which is unavailable on older PostgreSQL versions commonly provided by cPanel.
CREATE UNIQUE INDEX IF NOT EXISTS uq_template_groups_creator_scope_name
  ON template_groups (
    created_by,
    COALESCE(zone_id, -1),
    COALESCE(woreda_id, -1),
    COALESCE(department_id, -1),
    group_name
  );

ALTER TABLE form_templates
  ADD COLUMN IF NOT EXISTS group_id BIGINT NULL REFERENCES template_groups(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_template_groups_scope
  ON template_groups (zone_id, woreda_id, department_id, created_by, is_active);

CREATE INDEX IF NOT EXISTS idx_form_templates_group_id
  ON form_templates (group_id);
