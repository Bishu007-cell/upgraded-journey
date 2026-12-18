-- Superadmin seed for the local PostgreSQL database.
-- The password is stored as a bcrypt hash, never as plaintext.

BEGIN;

INSERT INTO users (email, password_hash, name, role, is_active)
VALUES (
  'lema@gmail.com',
  '$2a$12$UrNgy9kVOEvTWZJ5pIjLcuDSsxTYkMFrG3GRn5UMA.zD7Gg7E3aNO',
  'Lema',
  'superadmin',
  TRUE
)
ON CONFLICT (email) DO UPDATE SET
  password_hash = EXCLUDED.password_hash,
  name = EXCLUDED.name,
  role = 'superadmin',
  is_active = TRUE,
  zone_id = NULL,
  woreda_id = NULL,
  department_id = NULL,
  created_by = NULL;

COMMIT;
