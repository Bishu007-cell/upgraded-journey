-- Migration 025: Add zone audit workflow for registrations

ALTER TABLE registrations
  ADD COLUMN audit_status ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING' AFTER department_id,
  ADD COLUMN audited_by INT NULL AFTER audit_status,
  ADD COLUMN audited_at TIMESTAMP NULL AFTER audited_by,
  ADD COLUMN audit_reason TEXT NULL AFTER audited_at,
  ADD INDEX idx_reg_zone_audit_status_created (zone_id, audit_status, created_at),
  ADD INDEX idx_reg_audited_by_at (audited_by, audited_at),
  ADD CONSTRAINT fk_registrations_audited_by FOREIGN KEY (audited_by) REFERENCES users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS audit_logs (
  id INT PRIMARY KEY AUTO_INCREMENT,
  registration_id INT NOT NULL,
  action VARCHAR(32) NOT NULL,
  previous_status ENUM('PENDING', 'APPROVED', 'REJECTED') NULL,
  new_status ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL,
  reason TEXT NULL,
  acted_by INT NOT NULL,
  acted_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
  FOREIGN KEY (acted_by) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_audit_logs_registration (registration_id),
  INDEX idx_audit_logs_new_status (new_status),
  INDEX idx_audit_logs_acted_by (acted_by),
  INDEX idx_audit_logs_acted_at (acted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
