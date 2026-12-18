-- Migration 016: Add ON DELETE CASCADE to registrations template_id
-- This allows templates to be deleted along with their registrations

-- Find the old constraint name and drop it
ALTER TABLE registrations DROP FOREIGN KEY registrations_ibfk_2;

-- Re-add the constraint with CASCADE
ALTER TABLE registrations 
ADD CONSTRAINT registrations_ibfk_2 
FOREIGN KEY (template_id) REFERENCES form_templates(id) ON DELETE CASCADE;
