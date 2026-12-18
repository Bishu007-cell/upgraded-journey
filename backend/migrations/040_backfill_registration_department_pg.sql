-- Migration 040 (Postgres/Supabase):
-- Backfill registrations.department_id from creator's user department assignment.

UPDATE registrations r
SET department_id = u.department_id
FROM users u
WHERE u.id = r.created_by
  AND r.department_id IS NULL
  AND u.department_id IS NOT NULL;
