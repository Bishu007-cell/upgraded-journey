-- Migration 029: Backfill legacy registration columns into custom_fields JSON
-- Purpose:
--   Move legacy dedicated column values into custom_fields (camelCase keys)
--   so the app can run custom_fields-first safely.
--
-- Notes:
--   - Idempotent: only writes when the target JSON key is missing.
--   - Non-destructive: does not overwrite existing custom_fields values.
--   - Keeps legacy columns intact for rollback/safe transition window.

START TRANSACTION;

-- full_name -> custom_fields.fullName
UPDATE registrations
SET custom_fields = JSON_SET(COALESCE(custom_fields, JSON_OBJECT()), '$.fullName', full_name)
WHERE full_name IS NOT NULL
  AND JSON_EXTRACT(COALESCE(custom_fields, JSON_OBJECT()), '$.fullName') IS NULL;

-- email -> custom_fields.email
UPDATE registrations
SET custom_fields = JSON_SET(COALESCE(custom_fields, JSON_OBJECT()), '$.email', email)
WHERE email IS NOT NULL
  AND JSON_EXTRACT(COALESCE(custom_fields, JSON_OBJECT()), '$.email') IS NULL;

-- phone_number -> custom_fields.phoneNumber
UPDATE registrations
SET custom_fields = JSON_SET(COALESCE(custom_fields, JSON_OBJECT()), '$.phoneNumber', phone_number)
WHERE phone_number IS NOT NULL
  AND JSON_EXTRACT(COALESCE(custom_fields, JSON_OBJECT()), '$.phoneNumber') IS NULL;

-- sex -> custom_fields.sex
UPDATE registrations
SET custom_fields = JSON_SET(COALESCE(custom_fields, JSON_OBJECT()), '$.sex', sex)
WHERE sex IS NOT NULL
  AND JSON_EXTRACT(COALESCE(custom_fields, JSON_OBJECT()), '$.sex') IS NULL;

-- education_level -> custom_fields.educationLevel
UPDATE registrations
SET custom_fields = JSON_SET(COALESCE(custom_fields, JSON_OBJECT()), '$.educationLevel', education_level)
WHERE education_level IS NOT NULL
  AND JSON_EXTRACT(COALESCE(custom_fields, JSON_OBJECT()), '$.educationLevel') IS NULL;

-- education_place -> custom_fields.educationPlace
UPDATE registrations
SET custom_fields = JSON_SET(COALESCE(custom_fields, JSON_OBJECT()), '$.educationPlace', education_place)
WHERE education_place IS NOT NULL
  AND JSON_EXTRACT(COALESCE(custom_fields, JSON_OBJECT()), '$.educationPlace') IS NULL;

-- age -> custom_fields.age
UPDATE registrations
SET custom_fields = JSON_SET(COALESCE(custom_fields, JSON_OBJECT()), '$.age', age)
WHERE age IS NOT NULL
  AND JSON_EXTRACT(COALESCE(custom_fields, JSON_OBJECT()), '$.age') IS NULL;

-- year_of_service -> custom_fields.yearOfService
UPDATE registrations
SET custom_fields = JSON_SET(COALESCE(custom_fields, JSON_OBJECT()), '$.yearOfService', year_of_service)
WHERE year_of_service IS NOT NULL
  AND JSON_EXTRACT(COALESCE(custom_fields, JSON_OBJECT()), '$.yearOfService') IS NULL;

-- sector -> custom_fields.sector
UPDATE registrations
SET custom_fields = JSON_SET(COALESCE(custom_fields, JSON_OBJECT()), '$.sector', sector)
WHERE sector IS NOT NULL
  AND JSON_EXTRACT(COALESCE(custom_fields, JSON_OBJECT()), '$.sector') IS NULL;

COMMIT;

