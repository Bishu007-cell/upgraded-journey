-- Migration: Add registration shares for woreda -> zone department data visibility

CREATE TABLE IF NOT EXISTS registration_shares (
  id INT PRIMARY KEY AUTO_INCREMENT,
  registration_id INT NOT NULL,
  shared_by INT NOT NULL,
  target_zone_id INT NOT NULL,
  target_department_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_registration_share (registration_id, target_zone_id, target_department_id),
  INDEX idx_registration_shares_registration (registration_id),
  INDEX idx_registration_shares_zone (target_zone_id),
  INDEX idx_registration_shares_department (target_department_id),
  CONSTRAINT fk_registration_shares_registration FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
  CONSTRAINT fk_registration_shares_shared_by FOREIGN KEY (shared_by) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_registration_shares_zone FOREIGN KEY (target_zone_id) REFERENCES zones(id) ON DELETE CASCADE,
  CONSTRAINT fk_registration_shares_department FOREIGN KEY (target_department_id) REFERENCES departments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
