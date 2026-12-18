-- Create form_options table for configurable dropdown options
CREATE TABLE IF NOT EXISTS form_options (
  id INT PRIMARY KEY AUTO_INCREMENT,
  field_name VARCHAR(50) NOT NULL,
  option_value VARCHAR(100) NOT NULL,
  display_order INT DEFAULT 0,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY unique_field_option (field_name, option_value),
  INDEX idx_field_name (field_name),
  INDEX idx_is_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Insert default education levels
INSERT INTO form_options (field_name, option_value, display_order) VALUES
('education_level', 'Degree', 1),
('education_level', 'Masters', 2),
('education_level', 'PhD', 3);

-- Insert default sectors
INSERT INTO form_options (field_name, option_value, display_order) VALUES
('sector', 'Technology', 1),
('sector', 'Healthcare', 2),
('sector', 'Education', 3),
('sector', 'Finance', 4),
('sector', 'Manufacturing', 5),
('sector', 'Agriculture', 6),
('sector', 'Construction', 7),
('sector', 'Retail', 8),
('sector', 'Transportation', 9),
('sector', 'Other', 10);

-- Add sector column to registrations table
ALTER TABLE registrations 
ADD COLUMN sector VARCHAR(100) AFTER education_place;
