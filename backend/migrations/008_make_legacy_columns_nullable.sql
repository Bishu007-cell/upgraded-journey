-- Migration: Make legacy columns nullable for custom_fields transition
-- Description: Allows old dedicated columns to be NULL since data now lives in custom_fields JSON

ALTER TABLE registrations 
  MODIFY COLUMN education_place VARCHAR(255) NULL,
  MODIFY COLUMN age INT NULL,
  MODIFY COLUMN year_of_service INT NULL;
