-- Migration 047 (Postgres/Supabase):
-- Fast set-based bulk approve/reject for zone audit.

CREATE OR REPLACE FUNCTION fn_zone_audit_bulk_approve(
    p_ids_json jsonb,
    p_actor_id bigint,
    p_zone_id bigint,
    p_department_id bigint,
    p_allow_any_zone boolean DEFAULT false
)
RETURNS TABLE(approved_count int, skipped_count int)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    WITH ids AS (
        SELECT DISTINCT (value)::bigint AS id
        FROM jsonb_array_elements_text(COALESCE(p_ids_json, '[]'::jsonb))
        WHERE value ~ '^[0-9]+$'
    ),
    scoped AS (
        SELECT
            r.id,
            r.audit_status AS previous_status,
            r.woreda_id,
            r.audit_stage,
            COALESCE(r.form_type_id, ft.form_type_id) AS effective_form_type_id,
            COALESCE(fty.review_frequency, ft.approval_frequency, 'MONTHLY') AS resolved_frequency,
            COALESCE(
                r.approval_cycle_month,
                CASE
                    WHEN COALESCE(fty.review_frequency, ft.approval_frequency, 'MONTHLY') = 'YEARLY'
                        THEN DATE_TRUNC('year', NOW())::date
                    ELSE DATE_TRUNC('month', NOW())::date
                END
            ) AS cycle_month,
            GREATEST(
                1,
                COALESCE(fty.required_approvals_per_month, ft.required_approvals_per_period, 1)
            )::int AS required_approvals,
            COALESCE(fty.multi_stage, false) AS multi_stage
        FROM registrations r
        INNER JOIN ids i ON i.id = r.id
        LEFT JOIN form_templates ft ON ft.id = r.template_id
        LEFT JOIN form_types fty ON fty.id = COALESCE(r.form_type_id, ft.form_type_id)
        WHERE r.audit_status IN ('PENDING', 'PARTIALLY_APPROVED')
          AND (p_allow_any_zone OR r.zone_id = p_zone_id)
          AND (p_department_id IS NULL OR r.department_id = p_department_id)
    ),
    grouped AS (
        SELECT
            woreda_id,
            effective_form_type_id,
            cycle_month,
            MAX(required_approvals)::int AS required_approvals,
            COUNT(*)::int AS cnt
        FROM scoped
        WHERE effective_form_type_id IS NOT NULL
        GROUP BY woreda_id, effective_form_type_id, cycle_month
    ),
    upsert_cycles AS (
        INSERT INTO approval_cycles (woreda_id, form_type_id, cycle_month, approval_count, required_approvals, status)
        SELECT
            g.woreda_id,
            g.effective_form_type_id,
            g.cycle_month,
            g.cnt,
            g.required_approvals,
            CASE WHEN g.cnt >= g.required_approvals THEN 'COMPLETED' ELSE 'IN_PROGRESS' END
        FROM grouped g
        ON CONFLICT (woreda_id, form_type_id, cycle_month)
        DO UPDATE
        SET approval_count = approval_cycles.approval_count + EXCLUDED.approval_count,
            required_approvals = GREATEST(approval_cycles.required_approvals, EXCLUDED.required_approvals),
            status = CASE
                WHEN (approval_cycles.approval_count + EXCLUDED.approval_count) >= GREATEST(approval_cycles.required_approvals, EXCLUDED.required_approvals)
                    THEN 'COMPLETED'
                ELSE 'IN_PROGRESS'
            END,
            updated_at = NOW()
        RETURNING woreda_id, form_type_id, cycle_month, approval_count
    ),
    cycle_bounds AS (
        SELECT
            g.woreda_id,
            g.effective_form_type_id,
            g.cycle_month,
            g.required_approvals,
            u.approval_count AS final_count,
            g.cnt,
            (u.approval_count - g.cnt) AS start_before_batch
        FROM grouped g
        INNER JOIN upsert_cycles u
            ON u.woreda_id = g.woreda_id
           AND u.form_type_id = g.effective_form_type_id
           AND u.cycle_month = g.cycle_month
    ),
    per_row AS (
        SELECT
            s.*,
            ROW_NUMBER() OVER (PARTITION BY s.woreda_id, s.effective_form_type_id, s.cycle_month ORDER BY s.id) AS rn
        FROM scoped s
    ),
    resolved AS (
        SELECT
            p.id,
            p.previous_status,
            p.effective_form_type_id,
            p.cycle_month,
            (cb.start_before_batch + p.rn)::int AS cycle_count,
            cb.required_approvals,
            p.multi_stage,
            p.audit_stage
        FROM per_row p
        LEFT JOIN cycle_bounds cb
            ON cb.woreda_id = p.woreda_id
           AND cb.effective_form_type_id = p.effective_form_type_id
           AND cb.cycle_month = p.cycle_month
    ),
    updated AS (
        UPDATE registrations r
        SET audit_status = CASE WHEN rs.cycle_count >= rs.required_approvals THEN 'APPROVED' ELSE 'PARTIALLY_APPROVED' END,
            audited_by = p_actor_id,
            audited_at = NOW(),
            audit_reason = NULL,
            approval_progress = COALESCE(rs.cycle_count, r.approval_progress),
            approval_cycle_month = COALESCE(rs.cycle_month, r.approval_cycle_month),
            audit_stage = CASE WHEN COALESCE(rs.multi_stage, false) THEN COALESCE(rs.audit_stage, r.audit_stage) + 1 ELSE COALESCE(rs.audit_stage, r.audit_stage) END,
            form_type_id = COALESCE(rs.effective_form_type_id, r.form_type_id)
        FROM resolved rs
        WHERE r.id = rs.id
        RETURNING r.id, rs.previous_status, r.audit_status
    ),
    insert_logs AS (
        INSERT INTO audit_logs (registration_id, action, previous_status, new_status, reason, acted_by)
        SELECT id, 'APPROVE', previous_status, audit_status, NULL, p_actor_id
        FROM updated
        RETURNING 1
    )
    SELECT
        (SELECT COUNT(*)::int FROM updated) AS approved_count,
        (SELECT COUNT(*)::int FROM ids) - (SELECT COUNT(*)::int FROM updated) AS skipped_count;
END;
$$;

CREATE OR REPLACE FUNCTION fn_zone_audit_bulk_reject(
    p_ids_json jsonb,
    p_actor_id bigint,
    p_zone_id bigint,
    p_department_id bigint,
    p_allow_any_zone boolean DEFAULT false,
    p_reason text DEFAULT NULL
)
RETURNS TABLE(rejected_count int, skipped_count int)
LANGUAGE plpgsql
AS $$
BEGIN
    RETURN QUERY
    WITH ids AS (
        SELECT DISTINCT (value)::bigint AS id
        FROM jsonb_array_elements_text(COALESCE(p_ids_json, '[]'::jsonb))
        WHERE value ~ '^[0-9]+$'
    ),
    scoped AS (
        SELECT r.id, r.audit_status AS previous_status
        FROM registrations r
        INNER JOIN ids i ON i.id = r.id
        WHERE r.audit_status = 'PENDING'
          AND (p_allow_any_zone OR r.zone_id = p_zone_id)
          AND (p_department_id IS NULL OR r.department_id = p_department_id)
    ),
    updated AS (
        UPDATE registrations r
        SET audit_status = 'REJECTED',
            audited_by = p_actor_id,
            audited_at = NOW(),
            audit_reason = COALESCE(NULLIF(TRIM(p_reason), ''), 'Rejected by zone audit')
        FROM scoped s
        WHERE r.id = s.id
        RETURNING r.id, s.previous_status
    ),
    insert_logs AS (
        INSERT INTO audit_logs (registration_id, action, previous_status, new_status, reason, acted_by)
        SELECT id, 'REJECT', previous_status, 'REJECTED', COALESCE(NULLIF(TRIM(p_reason), ''), 'Rejected by zone audit'), p_actor_id
        FROM updated
        RETURNING 1
    )
    SELECT
        (SELECT COUNT(*)::int FROM updated) AS rejected_count,
        (SELECT COUNT(*)::int FROM ids) - (SELECT COUNT(*)::int FROM updated) AS skipped_count;
END;
$$;
