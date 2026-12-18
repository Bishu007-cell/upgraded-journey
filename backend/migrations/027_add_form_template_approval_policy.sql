-- Migration 027: Add form template approval policy settings

ALTER TABLE form_templates
  ADD COLUMN approval_frequency VARCHAR(20) NOT NULL DEFAULT 'ONCE' AFTER include_system_fields,
  ADD COLUMN required_approvals_per_period INT NOT NULL DEFAULT 1 AFTER approval_frequency,
  ADD INDEX idx_form_templates_approval_frequency (approval_frequency);
