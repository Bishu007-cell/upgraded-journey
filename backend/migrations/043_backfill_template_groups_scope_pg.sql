-- Migration 043 (Postgres/Supabase):
-- Backfill template_groups scope directly from group creator (created_by).
--
-- Rule:
-- - For each group, assign zone_id/department_id from users(id = created_by)
--   when creator has both zone_id and department_id.
-- - Keep existing woreda_id as-is.
-- - Skip rows that would violate uq_template_groups_creator_scope_name.

WITH creator_scope AS (
  SELECT
    tg.id AS group_id,
    tg.created_by,
    tg.group_name,
    tg.woreda_id AS current_woreda_id,
    u.zone_id AS target_zone_id,
    u.department_id AS target_department_id
  FROM template_groups tg
  INNER JOIN users u ON u.id = tg.created_by
  WHERE u.zone_id IS NOT NULL
    AND u.department_id IS NOT NULL
    AND tg.id <> 1
),
safe_updates AS (
  SELECT
    cs.group_id,
    cs.target_zone_id,
    cs.target_department_id
  FROM creator_scope cs
  INNER JOIN template_groups tg ON tg.id = cs.group_id
  WHERE (
      tg.zone_id IS DISTINCT FROM cs.target_zone_id
      OR tg.department_id IS DISTINCT FROM cs.target_department_id
    )
    AND NOT EXISTS (
      SELECT 1
      FROM template_groups tg_conflict
      WHERE tg_conflict.id <> tg.id
        AND tg_conflict.created_by = tg.created_by
        AND tg_conflict.group_name = tg.group_name
        AND tg_conflict.zone_id IS NOT DISTINCT FROM cs.target_zone_id
        AND tg_conflict.woreda_id IS NOT DISTINCT FROM tg.woreda_id
        AND tg_conflict.department_id IS NOT DISTINCT FROM cs.target_department_id
    )
)
UPDATE template_groups tg
SET
  zone_id = su.target_zone_id,
  department_id = su.target_department_id,
  updated_at = NOW()
FROM safe_updates su
WHERE tg.id = su.group_id;
