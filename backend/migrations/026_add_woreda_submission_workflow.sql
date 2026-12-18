-- Migration 026: Add woreda submission workflow fields and statuses

ALTER TABLE registrations
  MODIFY COLUMN audit_status ENUM('DRAFT', 'PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  ADD COLUMN parent_submission_id INT NULL AFTER audit_reason,
  ADD COLUMN version_no INT NOT NULL DEFAULT 1 AFTER parent_submission_id,
  ADD INDEX idx_reg_woreda_audit_created (woreda_id, audit_status, created_at),
  ADD INDEX idx_reg_parent_submission (parent_submission_id),
  ADD CONSTRAINT fk_registrations_parent_submission FOREIGN KEY (parent_submission_id) REFERENCES registrations(id) ON DELETE SET NULL;
