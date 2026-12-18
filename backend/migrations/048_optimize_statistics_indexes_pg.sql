-- Migration 048 (Postgres/Supabase):
-- Performance indexes for statistics page queries.
--
-- Targets:
-- 1) Registrations filtered by template/department/woreda + created_at range
-- 2) Registrations filtered by creator + created_at range
-- 3) Timeline/grouping by DATE(created_at) under scoped filters
-- 4) "Records (Active)" count (audit_status != 'REJECTED')

-- Main scoped statistics filter for template-based pages.
CREATE INDEX IF NOT EXISTS idx_reg_stats_template_scope_time
  ON registrations (template_id, department_id, woreda_id, created_at DESC);

-- Faster per-user statistics filtering.
CREATE INDEX IF NOT EXISTS idx_reg_stats_created_by_time
  ON registrations (created_by, created_at DESC);

-- Faster woreda and department scoped range scans.
CREATE INDEX IF NOT EXISTS idx_reg_stats_woreda_time
  ON registrations (woreda_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reg_stats_department_time
  ON registrations (department_id, created_at DESC);

-- Safe timeline/date-range helper index on raw timestamp.
-- (Expression indexes like DATE(created_at) can fail immutability checks depending on column type/timezone semantics.)
CREATE INDEX IF NOT EXISTS idx_reg_stats_created_at
  ON registrations (created_at DESC);

-- Helps "Records (Active)" card path.
CREATE INDEX IF NOT EXISTS idx_reg_stats_active_time
  ON registrations (created_at DESC)
  WHERE audit_status <> 'REJECTED';

-- Helps groupId -> template_id lookup for statistics queries.
CREATE INDEX IF NOT EXISTS idx_form_templates_group_id_id
  ON form_templates (group_id, id);
