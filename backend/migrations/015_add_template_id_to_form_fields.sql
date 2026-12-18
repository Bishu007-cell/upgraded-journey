-- Migration 015: Add template_id to form_fields for template-specific custom fields
-- This allows custom fields to be associated with specific templates

-- Add template_id column to form_fields
ALTER TABLE form_fields 
ADD COLUMN template_id INT NULL AFTER created_by,
ADD INDEX idx_template_id (template_id),
ADD FOREIGN KEY (template_id) REFERENCES form_templates(id) ON DELETE CASCADE;

-- Migrate existing custom fields to template ID 8
-- System fields will have NULL template_id (they're global)
UPDATE form_fields 
SET template_id = 8 
WHERE is_system_field = FALSE AND template_id IS NULL;

-- Add comment for clarity
ALTER TABLE form_fields 
MODIFY COLUMN template_id INT NULL COMMENT 'NULL for system fields (global), specific ID for custom fields (template-specific)';
