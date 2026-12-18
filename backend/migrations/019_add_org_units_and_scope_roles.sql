-- Migration: Add organization units and scoped roles
-- Description:
-- 1) Introduce zone/woreda/department entities
-- 2) Extend users with org assignment and new roles
-- 3) Add org scope columns to registrations/templates
-- 4) Add template sharing for woreda -> zone/department visibility

CREATE TABLE IF NOT EXISTS zones (
  id INT PRIMARY KEY AUTO_INCREMENT,
  name VARCHAR(200) NOT NULL UNIQUE,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS woredas (
  id INT PRIMARY KEY AUTO_INCREMENT,
  zone_id INT NOT NULL,
  name VARCHAR(200) NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY unique_woreda_per_zone (zone_id, name),
  INDEX idx_woredas_zone (zone_id),
  CONSTRAINT fk_woredas_zone FOREIGN KEY (zone_id) REFERENCES zones(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS departments (
  id INT PRIMARY KEY AUTO_INCREMENT,
  zone_id INT NOT NULL,
  name VARCHAR(200) NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY unique_department_per_zone (zone_id, name),
  INDEX idx_departments_zone (zone_id),
  CONSTRAINT fk_departments_zone FOREIGN KEY (zone_id) REFERENCES zones(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE users
  MODIFY COLUMN role ENUM('superadmin', 'admin', 'zone_admin', 'woreda_admin', 'user') DEFAULT 'user',
  ADD COLUMN zone_id INT NULL AFTER created_by,
  ADD COLUMN woreda_id INT NULL AFTER zone_id,
  ADD COLUMN department_id INT NULL AFTER woreda_id,
  ADD INDEX idx_users_zone (zone_id),
  ADD INDEX idx_users_woreda (woreda_id),
  ADD INDEX idx_users_department (department_id),
  ADD CONSTRAINT fk_users_zone FOREIGN KEY (zone_id) REFERENCES zones(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_users_woreda FOREIGN KEY (woreda_id) REFERENCES woredas(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_users_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL;

ALTER TABLE form_templates
  ADD COLUMN zone_id INT NULL AFTER created_by,
  ADD COLUMN woreda_id INT NULL AFTER zone_id,
  ADD INDEX idx_templates_zone (zone_id),
  ADD INDEX idx_templates_woreda (woreda_id),
  ADD CONSTRAINT fk_templates_zone FOREIGN KEY (zone_id) REFERENCES zones(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_templates_woreda FOREIGN KEY (woreda_id) REFERENCES woredas(id) ON DELETE SET NULL;

ALTER TABLE registrations
  ADD COLUMN zone_id INT NULL AFTER created_by,
  ADD COLUMN woreda_id INT NULL AFTER zone_id,
  ADD COLUMN department_id INT NULL AFTER woreda_id,
  ADD INDEX idx_registrations_zone (zone_id),
  ADD INDEX idx_registrations_woreda (woreda_id),
  ADD INDEX idx_registrations_department (department_id),
  ADD CONSTRAINT fk_registrations_zone FOREIGN KEY (zone_id) REFERENCES zones(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_registrations_woreda FOREIGN KEY (woreda_id) REFERENCES woredas(id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_registrations_department FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS template_shares (
  id INT PRIMARY KEY AUTO_INCREMENT,
  template_id INT NOT NULL,
  shared_by INT NOT NULL,
  target_zone_id INT NOT NULL,
  target_department_id INT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY unique_template_share (template_id, target_zone_id, target_department_id),
  INDEX idx_template_shares_template (template_id),
  INDEX idx_template_shares_zone (target_zone_id),
  INDEX idx_template_shares_department (target_department_id),
  CONSTRAINT fk_template_shares_template FOREIGN KEY (template_id) REFERENCES form_templates(id) ON DELETE CASCADE,
  CONSTRAINT fk_template_shares_shared_by FOREIGN KEY (shared_by) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_template_shares_zone FOREIGN KEY (target_zone_id) REFERENCES zones(id) ON DELETE CASCADE,
  CONSTRAINT fk_template_shares_department FOREIGN KEY (target_department_id) REFERENCES departments(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
