-- Migration 023: Add statistics_mode to template_field_config
-- Allowed values: avg, sum, both

ALTER TABLE template_field_config
ADD COLUMN statistics_mode VARCHAR(10) NOT NULL DEFAULT 'avg' AFTER is_statistical;

UPDATE template_field_config
SET statistics_mode = 'avg'
WHERE statistics_mode IS NULL OR statistics_mode = '';
