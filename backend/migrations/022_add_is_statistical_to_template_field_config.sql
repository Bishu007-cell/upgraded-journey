-- Migration 022: Add is_statistical to template_field_config
-- Controls whether a field should be calculated/displayed on statistics page

ALTER TABLE template_field_config
ADD COLUMN is_statistical BOOLEAN DEFAULT TRUE AFTER is_filterable;

-- Backfill existing rows to preserve current behavior
UPDATE template_field_config
SET is_statistical = TRUE
WHERE is_statistical IS NULL;
