-- Migration 044 (Postgres/Supabase):
-- Performance-based budgeting engine (group/template dynamic scoring).

CREATE TABLE IF NOT EXISTS fiscal_years (
  id BIGSERIAL PRIMARY KEY,
  zone_id BIGINT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  name VARCHAR(120) NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_fiscal_year_dates CHECK (end_date >= start_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_fiscal_years_scope_name
  ON fiscal_years (zone_id, department_id, name);

CREATE INDEX IF NOT EXISTS idx_fiscal_years_scope_active
  ON fiscal_years (zone_id, department_id, is_active);

CREATE TABLE IF NOT EXISTS zonal_budgets (
  id BIGSERIAL PRIMARY KEY,
  fiscal_year_id BIGINT NOT NULL REFERENCES fiscal_years(id) ON DELETE CASCADE,
  zone_id BIGINT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  total_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  locked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_zonal_budget_status CHECK (status IN ('DRAFT', 'LOCKED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_zonal_budgets_scope_fy
  ON zonal_budgets (fiscal_year_id, zone_id, department_id);

CREATE INDEX IF NOT EXISTS idx_zonal_budgets_scope_status
  ON zonal_budgets (zone_id, department_id, status);

CREATE TABLE IF NOT EXISTS group_budgets (
  id BIGSERIAL PRIMARY KEY,
  zonal_budget_id BIGINT NOT NULL REFERENCES zonal_budgets(id) ON DELETE CASCADE,
  fiscal_year_id BIGINT NOT NULL REFERENCES fiscal_years(id) ON DELETE CASCADE,
  group_id BIGINT NOT NULL REFERENCES template_groups(id) ON DELETE RESTRICT,
  zone_id BIGINT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  allocated_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  locked_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_group_budget_status CHECK (status IN ('DRAFT', 'LOCKED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_group_budgets_zonal_group
  ON group_budgets (zonal_budget_id, group_id);

CREATE INDEX IF NOT EXISTS idx_group_budgets_scope
  ON group_budgets (zone_id, department_id, fiscal_year_id, status);

CREATE TABLE IF NOT EXISTS scoring_models (
  id BIGSERIAL PRIMARY KEY,
  fiscal_year_id BIGINT NOT NULL REFERENCES fiscal_years(id) ON DELETE CASCADE,
  group_id BIGINT NOT NULL REFERENCES template_groups(id) ON DELETE RESTRICT,
  zone_id BIGINT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  version_no INT NOT NULL DEFAULT 1,
  name VARCHAR(180) NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
  created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_scoring_model_status CHECK (status IN ('DRAFT', 'ACTIVE', 'INACTIVE'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_scoring_models_scope_version
  ON scoring_models (fiscal_year_id, group_id, version_no);

CREATE UNIQUE INDEX IF NOT EXISTS uq_scoring_models_active_one
  ON scoring_models (fiscal_year_id, group_id)
  WHERE status = 'ACTIVE';

CREATE TABLE IF NOT EXISTS scoring_rules (
  id BIGSERIAL PRIMARY KEY,
  scoring_model_id BIGINT NOT NULL REFERENCES scoring_models(id) ON DELETE CASCADE,
  template_id BIGINT NULL REFERENCES form_templates(id) ON DELETE SET NULL,
  field_name VARCHAR(190) NOT NULL,
  source_type VARCHAR(20) NOT NULL DEFAULT 'CUSTOM_FIELD',
  calculation_type VARCHAR(30) NOT NULL,
  weight_percent NUMERIC(7,4) NOT NULL DEFAULT 0,
  target_value NUMERIC(20,6) NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_scoring_rule_source_type CHECK (source_type IN ('CUSTOM_FIELD', 'SYSTEM_METRIC')),
  CONSTRAINT ck_scoring_rule_calc_type CHECK (calculation_type IN ('MAX_NORMALIZED', 'MIN_NORMALIZED', 'TARGET_BASED'))
);

CREATE INDEX IF NOT EXISTS idx_scoring_rules_model_enabled
  ON scoring_rules (scoring_model_id, is_enabled);

CREATE TABLE IF NOT EXISTS woreda_performance_scores (
  id BIGSERIAL PRIMARY KEY,
  fiscal_year_id BIGINT NOT NULL REFERENCES fiscal_years(id) ON DELETE CASCADE,
  group_budget_id BIGINT NOT NULL REFERENCES group_budgets(id) ON DELETE CASCADE,
  group_id BIGINT NOT NULL REFERENCES template_groups(id) ON DELETE RESTRICT,
  zone_id BIGINT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  woreda_id BIGINT NOT NULL REFERENCES woredas(id) ON DELETE RESTRICT,
  score NUMERIC(20,8) NOT NULL DEFAULT 0,
  score_details JSONB NOT NULL DEFAULT '{}'::jsonb,
  calculation_run_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_woreda_scores_lookup
  ON woreda_performance_scores (group_budget_id, woreda_id, calculation_run_id);

CREATE TABLE IF NOT EXISTS woreda_budget_allocations (
  id BIGSERIAL PRIMARY KEY,
  fiscal_year_id BIGINT NOT NULL REFERENCES fiscal_years(id) ON DELETE CASCADE,
  group_budget_id BIGINT NOT NULL REFERENCES group_budgets(id) ON DELETE CASCADE,
  group_id BIGINT NOT NULL REFERENCES template_groups(id) ON DELETE RESTRICT,
  zone_id BIGINT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  woreda_id BIGINT NOT NULL REFERENCES woredas(id) ON DELETE RESTRICT,
  calculated_amount NUMERIC(18,2) NOT NULL DEFAULT 0,
  approved_amount NUMERIC(18,2) NULL,
  status VARCHAR(25) NOT NULL DEFAULT 'CALCULATED',
  adjustment_reason TEXT NULL,
  approved_by BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
  approved_at TIMESTAMPTZ NULL,
  calculation_run_id UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_woreda_alloc_status CHECK (status IN ('CALCULATED', 'APPROVED', 'LOCKED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_woreda_alloc_per_run
  ON woreda_budget_allocations (group_budget_id, woreda_id, calculation_run_id);

CREATE INDEX IF NOT EXISTS idx_woreda_alloc_scope
  ON woreda_budget_allocations (zone_id, department_id, group_budget_id, status);

CREATE TABLE IF NOT EXISTS calculation_logs (
  id BIGSERIAL PRIMARY KEY,
  calculation_run_id UUID NOT NULL,
  fiscal_year_id BIGINT NOT NULL REFERENCES fiscal_years(id) ON DELETE CASCADE,
  group_budget_id BIGINT NOT NULL REFERENCES group_budgets(id) ON DELETE CASCADE,
  group_id BIGINT NOT NULL REFERENCES template_groups(id) ON DELETE RESTRICT,
  zone_id BIGINT NOT NULL REFERENCES zones(id) ON DELETE RESTRICT,
  department_id BIGINT NOT NULL REFERENCES departments(id) ON DELETE RESTRICT,
  triggered_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  input_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  status VARCHAR(20) NOT NULL DEFAULT 'SUCCESS',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT ck_calc_logs_status CHECK (status IN ('SUCCESS', 'FAILED'))
);

CREATE INDEX IF NOT EXISTS idx_calc_logs_group_budget
  ON calculation_logs (group_budget_id, created_at DESC);

