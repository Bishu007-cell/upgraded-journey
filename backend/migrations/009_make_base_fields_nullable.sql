-- Migration: Make base fields nullable for dynamic templates
-- Description: Allows full_name, email, and phone_number to be optional based on template configuration

ALTER TABLE registrations 
  MODIFY COLUMN full_name VARCHAR(255) NULL,
  MODIFY COLUMN email VARCHAR(255) NULL,
  MODIFY COLUMN phone_number VARCHAR(50) NULL;
