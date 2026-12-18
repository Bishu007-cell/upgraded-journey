-- Migration to change ENUM columns to VARCHAR for dynamic form support
-- This allows custom values from form builder instead of hardcoded ENUMs

-- Change education_level from ENUM to VARCHAR
ALTER TABLE registrations 
MODIFY COLUMN education_level VARCHAR(100) NULL;

-- Change sex from ENUM to VARCHAR for flexibility
ALTER TABLE registrations 
MODIFY COLUMN sex VARCHAR(50) NULL;

-- Note: sector is already VARCHAR(100), no change needed
