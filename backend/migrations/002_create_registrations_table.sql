-- Migration: Create registrations table
-- Description: Stores registration form data

CREATE TABLE IF NOT EXISTS registrations (
  id INT PRIMARY KEY AUTO_INCREMENT,
  full_name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone_number VARCHAR(50) NOT NULL,
  sex ENUM('male', 'female') NOT NULL,
  education_level ENUM('degree', 'masters', 'phd') NOT NULL,
  education_place VARCHAR(255) NOT NULL,
  age INT NOT NULL CHECK (age >= 18 AND age <= 100),
  year_of_service INT NOT NULL CHECK (year_of_service >= 1 AND year_of_service <= 40),
  created_by INT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_email (email),
  INDEX idx_created_by (created_by),
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
