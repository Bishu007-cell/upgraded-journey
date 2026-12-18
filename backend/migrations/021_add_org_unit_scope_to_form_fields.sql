-- Migration 021: Add org unit scope to form_fields
-- Purpose: allow each custom field to be explicitly assigned to a hierarchy unit.

ALTER TABLE form_fields
  ADD COLUMN zone_id INT NULL AFTER template_id,
  ADD COLUMN woreda_id INT NULL AFTER zone_id,
  ADD COLUMN department_id INT NULL AFTER woreda_id,
  ADD INDEX idx_form_fields_zone (zone_id),
  ADD INDEX idx_form_fields_woreda (woreda_id),
  ADD INDEX idx_form_fields_department (department_id),
  ADD CONSTRAINT fk_form_fields_zone FOREIGN KEY (zone_id) REFERENCES zones(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_form_fields_woreda FOREIGN KEY (woreda_id) REFERENCES woredas(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_form_fields_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL;

