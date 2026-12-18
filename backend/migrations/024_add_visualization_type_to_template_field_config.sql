-- Migration 024: Add visualization_type to template_field_config
-- Supported: bar, pie, progress

ALTER TABLE template_field_config
ADD COLUMN visualization_type VARCHAR(20) NOT NULL DEFAULT 'bar' AFTER statistics_mode;

UPDATE template_field_config
SET visualization_type = 'bar'
WHERE visualization_type IS NULL OR visualization_type = '';
