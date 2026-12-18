-- Migration 045 (Postgres/Supabase):
-- Performance indexes for budgeting calculation workload.

-- Speeds approved-only scoring queries.
CREATE INDEX IF NOT EXISTS idx_reg_budget_approved_scope_time
  ON registrations (template_id, zone_id, department_id, woreda_id, created_at)
  WHERE audit_status = 'APPROVED';

-- Speeds approval-rate queries that scan all statuses.
CREATE INDEX IF NOT EXISTS idx_reg_budget_scope_time
  ON registrations (template_id, zone_id, department_id, woreda_id, created_at);

-- Speeds template discovery per group during calculation.
CREATE INDEX IF NOT EXISTS idx_form_templates_group_active
  ON form_templates (group_id, is_active);

