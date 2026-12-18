-- Migration 050 (Postgres): Add phone-based signup support.

ALTER TABLE users
  ALTER COLUMN email DROP NOT NULL;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS phone_number VARCHAR(32) NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_users_phone_number
  ON users (phone_number)
  WHERE phone_number IS NOT NULL;

ALTER TABLE signup_email_verifications
  ALTER COLUMN email DROP NOT NULL;

ALTER TABLE signup_email_verifications
  ADD COLUMN IF NOT EXISTS phone_number VARCHAR(32) NULL;

ALTER TABLE signup_email_verifications
  ADD COLUMN IF NOT EXISTS channel VARCHAR(10) NOT NULL DEFAULT 'email';

CREATE INDEX IF NOT EXISTS idx_signup_verifications_phone
  ON signup_email_verifications (phone_number);

ALTER TABLE signup_email_verifications
  DROP CONSTRAINT IF EXISTS ck_signup_verifications_contact;

ALTER TABLE signup_email_verifications
  ADD CONSTRAINT ck_signup_verifications_contact
  CHECK (
    (channel = 'email' AND email IS NOT NULL AND phone_number IS NULL)
    OR (channel = 'sms' AND phone_number IS NOT NULL AND email IS NULL)
  );
