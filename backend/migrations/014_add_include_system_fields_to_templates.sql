-- Migration 014: Add include_system_fields to form_templates
-- This allows templates to optionally exclude system fields

-- Add include_system_fields column
ALTER TABLE form_templates 
ADD COLUMN include_system_fields BOOLEAN DEFAULT TRUE AFTER is_default;

-- Update existing templates to include system fields (backward compatibility)
UPDATE form_templates 
SET include_system_fields = TRUE 
WHERE include_system_fields IS NULL;

-- Add index for performance
CREATE INDEX idx_include_system_fields ON form_templates(include_system_fields);
