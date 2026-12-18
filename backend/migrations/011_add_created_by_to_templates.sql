-- Migration: Add created_by to form_templates and assign existing templates to user ID 2

-- Add created_by column to form_templates
ALTER TABLE form_templates 
ADD COLUMN created_by INT AFTER description,
ADD FOREIGN KEY (created_by) REFERENCES users(id);

-- Assign all existing templates to user ID 2 (Bisrat Mengistu)
UPDATE form_templates 
SET created_by = 2 
WHERE created_by IS NULL;

-- Verify the update
SELECT 
    id,
    template_name,
    created_by,
    is_default
FROM form_templates;
