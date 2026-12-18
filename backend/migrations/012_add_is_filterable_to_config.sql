-- Migration 012: Add is_filterable to Template Field Config
-- This allows users to toggle which fields should appear as filters in the dashboard

ALTER TABLE template_field_config 
ADD COLUMN is_filterable BOOLEAN DEFAULT FALSE AFTER is_required;

-- Mark key system fields as filterable by default for the default template
UPDATE template_field_config 
SET is_filterable = TRUE 
WHERE template_id = 1 
AND field_id IN (
  SELECT id FROM form_fields 
  WHERE field_name IN ('sex', 'education_level', 'sector')
);
