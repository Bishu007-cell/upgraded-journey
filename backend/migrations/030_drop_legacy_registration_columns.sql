-- Migration 030: Drop legacy registration columns after custom_fields cutover
-- Preconditions:
--   1) Migration 029 has been executed successfully.
--   2) Application code no longer reads/writes these columns.
--   3) Regression checks are passing.

START TRANSACTION;

ALTER TABLE registrations
  DROP COLUMN IF EXISTS full_name,
  DROP COLUMN IF EXISTS email,
  DROP COLUMN IF EXISTS phone_number,
  DROP COLUMN IF EXISTS sex,
  DROP COLUMN IF EXISTS education_level,
  DROP COLUMN IF EXISTS education_place,
  DROP COLUMN IF EXISTS age,
  DROP COLUMN IF EXISTS year_of_service,
  DROP COLUMN IF EXISTS sector;

COMMIT;

