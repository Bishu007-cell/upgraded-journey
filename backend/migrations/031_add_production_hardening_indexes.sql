-- Migration 031: Production hardening indexes (non-breaking)
-- Purpose:
--   1) Speed up frequent registration search/filter operations.
--   2) Improve audit/activity timeline query performance.
-- Notes:
--   - This migration is MySQL/MariaDB-specific.
--   - Uses generated columns derived from custom_fields JSON.

START TRANSACTION;

-- JSON-derived normalized columns for common search fields.
ALTER TABLE registrations
  ADD COLUMN IF NOT EXISTS cf_full_name_norm VARCHAR(255)
    GENERATED ALWAYS AS (
      LOWER(TRIM(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(custom_fields, '$.fullName')),
        JSON_UNQUOTE(JSON_EXTRACT(custom_fields, '$.full_name')),
        ''
      )))
    ) STORED,
  ADD COLUMN IF NOT EXISTS cf_email_norm VARCHAR(255)
    GENERATED ALWAYS AS (
      LOWER(TRIM(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(custom_fields, '$.email')),
        JSON_UNQUOTE(JSON_EXTRACT(custom_fields, '$.Email')),
        ''
      )))
    ) STORED,
  ADD COLUMN IF NOT EXISTS cf_phone_norm VARCHAR(100)
    GENERATED ALWAYS AS (
      LOWER(TRIM(COALESCE(
        JSON_UNQUOTE(JSON_EXTRACT(custom_fields, '$.phoneNumber')),
        JSON_UNQUOTE(JSON_EXTRACT(custom_fields, '$.phone_number')),
        ''
      )))
    ) STORED;

-- Generated column indexes.
ALTER TABLE registrations
  ADD INDEX idx_reg_cf_full_name_norm (cf_full_name_norm),
  ADD INDEX idx_reg_cf_email_norm (cf_email_norm),
  ADD INDEX idx_reg_cf_phone_norm (cf_phone_norm);

-- Composite indexes for common listing/scope paths.
ALTER TABLE registrations
  ADD INDEX idx_reg_template_audit_created (template_id, audit_status, created_at),
  ADD INDEX idx_reg_zone_template_created (zone_id, template_id, created_at),
  ADD INDEX idx_reg_woreda_template_created (woreda_id, template_id, created_at);

-- Audit/activity timeline optimization.
ALTER TABLE audit_logs
  ADD INDEX idx_audit_logs_registration_acted_at (registration_id, acted_at);

ALTER TABLE user_activity_logs
  ADD INDEX idx_user_activity_user_created (user_id, created_at);

ALTER TABLE template_field_config
  ADD INDEX idx_tfc_template_active_filterable (template_id, is_active, is_filterable);

COMMIT;
