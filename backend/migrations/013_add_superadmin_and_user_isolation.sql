-- Migration 013: Add Superadmin Role & User Isolation
-- Description: Extends user roles, adds user status tracking, isolates custom fields per user, and creates activity logging

-- 1. Extend User Roles to include superadmin
ALTER TABLE users MODIFY COLUMN role ENUM('superadmin', 'admin', 'user') DEFAULT 'user';

-- 2. Add user status and metadata
ALTER TABLE users 
ADD COLUMN is_active BOOLEAN DEFAULT TRUE AFTER role,
ADD COLUMN last_login TIMESTAMP NULL AFTER is_active,
ADD COLUMN created_by INT NULL AFTER last_login,
ADD FOREIGN KEY (created_by) REFERENCES users(id);

-- 3. Create first superadmin (promote user ID 1 if exists, or set manually)
UPDATE users SET role = 'superadmin' WHERE id = 1;

-- 4. Add created_by to form_fields for custom field ownership
ALTER TABLE form_fields 
ADD COLUMN created_by INT NULL AFTER is_system_field,
ADD FOREIGN KEY (created_by) REFERENCES users(id);

-- 5. System fields have NULL created_by (shared), custom fields belong to users
UPDATE form_fields SET created_by = NULL WHERE is_system_field = TRUE;

-- 6. Create user activity logs table
CREATE TABLE IF NOT EXISTS user_activity_logs (
  id INT PRIMARY KEY AUTO_INCREMENT,
  user_id INT NOT NULL,
  action VARCHAR(100) NOT NULL,
  resource_type VARCHAR(50),
  resource_id INT,
  ip_address VARCHAR(45),
  user_agent TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_user_id (user_id),
  INDEX idx_action (action),
  INDEX idx_created_at (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Verify the migration
SELECT 
    id,
    email,
    name,
    role,
    is_active,
    created_by
FROM users
ORDER BY id;

SELECT 
    id,
    field_name,
    field_label,
    is_system_field,
    created_by
FROM form_fields
ORDER BY is_system_field DESC, id;
