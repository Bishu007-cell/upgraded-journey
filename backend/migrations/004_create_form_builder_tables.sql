-- Migration 004: Create Form Builder Tables
-- This migration creates the infrastructure for multi-purpose form builder

-- 1. Form Templates Table
CREATE TABLE IF NOT EXISTS form_templates (
  id INT PRIMARY KEY AUTO_INCREMENT,
  template_name VARCHAR(200) NOT NULL UNIQUE,
  description TEXT,
  is_active BOOLEAN DEFAULT TRUE,
  is_default BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_is_active (is_active),
  INDEX idx_is_default (is_default)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Form Fields Table (system + custom fields)
CREATE TABLE IF NOT EXISTS form_fields (
  id INT PRIMARY KEY AUTO_INCREMENT,
  field_name VARCHAR(100) NOT NULL UNIQUE,
  field_label VARCHAR(200) NOT NULL,
  field_type ENUM('text', 'dropdown', 'number', 'email', 'date') NOT NULL,
  description TEXT,
  is_system_field BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_is_system (is_system_field)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Form Field Options Table (for dropdown fields)
CREATE TABLE IF NOT EXISTS form_field_options (
  id INT PRIMARY KEY AUTO_INCREMENT,
  form_field_id INT NOT NULL,
  option_value VARCHAR(200) NOT NULL,
  display_order INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (form_field_id) REFERENCES form_fields(id) ON DELETE CASCADE,
  UNIQUE KEY unique_field_option (form_field_id, option_value),
  INDEX idx_field_id (form_field_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Template Field Configuration Table
CREATE TABLE IF NOT EXISTS template_field_config (
  id INT PRIMARY KEY AUTO_INCREMENT,
  template_id INT NOT NULL,
  field_id INT NOT NULL,
  is_active BOOLEAN DEFAULT TRUE,
  is_required BOOLEAN DEFAULT FALSE,
  is_filterable BOOLEAN DEFAULT FALSE,
  is_statistical BOOLEAN DEFAULT TRUE,
  statistics_mode VARCHAR(10) NOT NULL DEFAULT 'avg',
  visualization_type VARCHAR(20) NOT NULL DEFAULT 'bar',
  display_order INT DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (template_id) REFERENCES form_templates(id) ON DELETE CASCADE,
  FOREIGN KEY (field_id) REFERENCES form_fields(id) ON DELETE CASCADE,
  UNIQUE KEY unique_template_field (template_id, field_id),
  INDEX idx_template_id (template_id),
  INDEX idx_is_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Registration Field Data Table (stores custom field values)
CREATE TABLE IF NOT EXISTS registration_field_data (
  id INT PRIMARY KEY AUTO_INCREMENT,
  registration_id INT NOT NULL,
  field_id INT NOT NULL,
  field_value TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (registration_id) REFERENCES registrations(id) ON DELETE CASCADE,
  FOREIGN KEY (field_id) REFERENCES form_fields(id) ON DELETE CASCADE,
  UNIQUE KEY unique_registration_field (registration_id, field_id),
  INDEX idx_registration_id (registration_id),
  INDEX idx_field_id (field_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Add template_id to registrations table
ALTER TABLE registrations 
ADD COLUMN template_id INT AFTER created_by,
ADD FOREIGN KEY (template_id) REFERENCES form_templates(id);

-- Insert default template
INSERT INTO form_templates (template_name, description, is_active, is_default) 
VALUES ('General Registration', 'Default registration form', TRUE, TRUE);

-- Insert system fields
INSERT INTO form_fields (field_name, field_label, field_type, is_system_field) VALUES
('full_name', 'Full Name', 'text', TRUE),
('email', 'Email', 'email', TRUE),
('phone_number', 'Phone Number', 'text', TRUE),
('sex', 'Sex', 'dropdown', TRUE),
('education_level', 'Education Level', 'dropdown', TRUE),
('education_place', 'Education Place', 'text', TRUE),
('sector', 'Sector', 'dropdown', TRUE),
('age', 'Age', 'number', TRUE),
('year_of_service', 'Years of Service', 'number', TRUE);

-- Link system fields to default template (all active)
INSERT INTO template_field_config (template_id, field_id, is_active, is_required, display_order)
SELECT 1, id, TRUE, 
  CASE 
    WHEN field_name IN ('full_name', 'email') THEN TRUE 
    ELSE FALSE 
  END,
  id
FROM form_fields 
WHERE is_system_field = TRUE;

-- Migrate existing form_options data to form_field_options
INSERT INTO form_field_options (form_field_id, option_value, display_order)
SELECT 
  (SELECT id FROM form_fields WHERE field_name = 'sex'),
  'male',
  1
UNION ALL
SELECT 
  (SELECT id FROM form_fields WHERE field_name = 'sex'),
  'female',
  2;

-- Migrate education levels from form_options
INSERT INTO form_field_options (form_field_id, option_value, display_order)
SELECT 
  (SELECT id FROM form_fields WHERE field_name = 'education_level'),
  option_value,
  display_order
FROM form_options
WHERE field_name = 'education_level';

-- Migrate sectors from form_options
INSERT INTO form_field_options (form_field_id, option_value, display_order)
SELECT 
  (SELECT id FROM form_fields WHERE field_name = 'sector'),
  option_value,
  display_order
FROM form_options
WHERE field_name = 'sector';

-- Update existing registrations to use default template
UPDATE registrations SET template_id = 1 WHERE template_id IS NULL;
