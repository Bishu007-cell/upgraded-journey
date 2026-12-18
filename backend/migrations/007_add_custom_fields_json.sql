-- Migration to add JSON column for dynamic custom fields
-- This allows templates to have unlimited custom fields

-- Step 1: Add custom_fields JSON column
ALTER TABLE registrations ADD COLUMN custom_fields JSON NULL;

-- Step 2: Migrate existing data to JSON format
UPDATE registrations SET custom_fields = JSON_OBJECT(
    'sex', COALESCE(sex, ''),
    'age', COALESCE(age, 0),
    'education_level', COALESCE(education_level, ''),
    'education_place', COALESCE(education_place, ''),
    'sector', COALESCE(sector, ''),
    'year_of_service', COALESCE(year_of_service, 0)
) WHERE custom_fields IS NULL;

-- Note: We're keeping the old columns for now for backward compatibility
-- They can be dropped later after verifying everything works:
-- ALTER TABLE registrations DROP COLUMN sex, DROP COLUMN age, 
-- DROP COLUMN education_level, DROP COLUMN education_place, 
-- DROP COLUMN sector, DROP COLUMN year_of_service;
