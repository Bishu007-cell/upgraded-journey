-- Migration 039 (Postgres/Supabase):
-- Add email OTP verification staging for signup flow.

CREATE TABLE IF NOT EXISTS signup_email_verifications (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL,
  name VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  otp_hash VARCHAR(128) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  requested_ip VARCHAR(64) NULL,
  requested_user_agent TEXT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_signup_email_verifications_email
  ON signup_email_verifications (email);

CREATE INDEX IF NOT EXISTS idx_signup_email_verifications_expires_at
  ON signup_email_verifications (expires_at);
