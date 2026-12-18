-- Migration 028: Dynamic form-based audit frequency and approval cycles

CREATE TABLE IF NOT EXISTS form_types (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  description TEXT NULL,
  required_approvals_per_month INT NOT NULL DEFAULT 1,
  review_frequency VARCHAR(20) NOT NULL DEFAULT 'MONTHLY',
  multi_stage BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_form_types_frequency (review_frequency)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE form_templates
  ADD COLUMN form_type_id INT NULL AFTER required_approvals_per_period,
  ADD INDEX idx_form_templates_form_type_id (form_type_id),
  ADD CONSTRAINT fk_form_templates_form_type_id FOREIGN KEY (form_type_id) REFERENCES form_types(id) ON DELETE SET NULL;

ALTER TABLE registrations
  MODIFY COLUMN audit_status ENUM('DRAFT', 'PENDING', 'PARTIALLY_APPROVED', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
  ADD COLUMN form_type_id INT NULL AFTER template_id,
  ADD COLUMN approval_progress INT NOT NULL DEFAULT 0 AFTER form_type_id,
  ADD COLUMN approval_cycle_month DATE NULL AFTER approval_progress,
  ADD COLUMN audit_stage INT NOT NULL DEFAULT 1 AFTER approval_cycle_month,
  ADD INDEX idx_reg_form_type_cycle (form_type_id, approval_cycle_month),
  ADD CONSTRAINT fk_registrations_form_type_id FOREIGN KEY (form_type_id) REFERENCES form_types(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS approval_cycles (
  id INT PRIMARY KEY AUTO_INCREMENT,
  woreda_id INT NOT NULL,
  form_type_id INT NOT NULL,
  cycle_month DATE NOT NULL,
  approval_count INT NOT NULL DEFAULT 0,
  required_approvals INT NOT NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'IN_PROGRESS',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uniq_cycle (woreda_id, form_type_id, cycle_month),
  INDEX idx_approval_cycles_status (status),
  FOREIGN KEY (woreda_id) REFERENCES woredas(id) ON DELETE CASCADE,
  FOREIGN KEY (form_type_id) REFERENCES form_types(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
