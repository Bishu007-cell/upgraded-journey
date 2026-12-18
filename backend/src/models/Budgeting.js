import { query } from '../config/database.js';
import { AppError } from '../middleware/errorHandler.js';

const assertPositiveNumber = (value, field) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) {
        throw new AppError(`${field} must be a positive number`, 400);
    }
    return n;
};

export class Budgeting {
    static async listFiscalYearsAll() {
        return query(
            `SELECT * FROM fiscal_years
             ORDER BY created_at DESC`
        );
    }

    static async createFiscalYear({ zoneId, departmentId, name, startDate, endDate, createdBy }) {
        assertPositiveNumber(zoneId, 'zoneId');
        assertPositiveNumber(departmentId, 'departmentId');
        if (!name || !String(name).trim()) throw new AppError('name is required', 400);
        if (!startDate || !endDate) throw new AppError('startDate and endDate are required', 400);

        const rows = await query(
            `INSERT INTO fiscal_years (zone_id, department_id, name, start_date, end_date, created_by)
             VALUES (?, ?, ?, ?, ?, ?)
             RETURNING id`,
            [zoneId, departmentId, String(name).trim(), startDate, endDate, createdBy]
        );
        return rows[0]?.id;
    }

    static async listFiscalYears({ zoneId, departmentId }) {
        return query(
            `SELECT * FROM fiscal_years
             WHERE zone_id = ? AND department_id = ?
             ORDER BY created_at DESC`,
            [zoneId, departmentId]
        );
    }

    static async getFiscalYearScope(fiscalYearId) {
        const rows = await query(
            `SELECT zone_id, department_id
             FROM fiscal_years
             WHERE id = ?
             LIMIT 1`,
            [fiscalYearId]
        );
        return rows[0] || null;
    }

    static async getGroupBudgetScope(groupBudgetId) {
        const rows = await query(
            `SELECT zone_id, department_id
             FROM group_budgets
             WHERE id = ?
             LIMIT 1`,
            [groupBudgetId]
        );
        return rows[0] || null;
    }

    static async getAllocationScope(allocationId) {
        const rows = await query(
            `SELECT zone_id, department_id
             FROM woreda_budget_allocations
             WHERE id = ?
             LIMIT 1`,
            [allocationId]
        );
        return rows[0] || null;
    }

    static async setFiscalYearActive({ fiscalYearId, zoneId, departmentId, isActive }) {
        await query(
            `UPDATE fiscal_years
             SET is_active = FALSE
             WHERE zone_id = ? AND department_id = ?`,
            [zoneId, departmentId]
        );
        const rows = await query(
            `UPDATE fiscal_years
             SET is_active = ?, updated_at = NOW()
             WHERE id = ? AND zone_id = ? AND department_id = ?
             RETURNING id`,
            [!!isActive, fiscalYearId, zoneId, departmentId]
        );
        if (Array.isArray(rows) && rows[0]) {
            return rows[0]?.id || null;
        }
        if (rows && typeof rows === 'object') {
            const changed = Number(rows.affectedRows || rows.rowCount || 0);
            if (changed > 0) return Number(fiscalYearId);
        }
        return null;
    }

    static async upsertZonalBudget({ fiscalYearId, zoneId, departmentId, totalAmount, createdBy }) {
        const amount = Number(totalAmount);
        if (!Number.isFinite(amount) || amount < 0) throw new AppError('totalAmount must be a non-negative number', 400);
        const rows = await query(
            `INSERT INTO zonal_budgets (fiscal_year_id, zone_id, department_id, total_amount, status, created_by)
             VALUES (?, ?, ?, ?, 'DRAFT', ?)
             ON CONFLICT (fiscal_year_id, zone_id, department_id)
             DO UPDATE SET total_amount = EXCLUDED.total_amount, updated_at = NOW()
             RETURNING id`,
            [fiscalYearId, zoneId, departmentId, amount, createdBy]
        );
        return rows[0]?.id;
    }

    static async getZonalBudget({ fiscalYearId, zoneId, departmentId }) {
        const rows = await query(
            `SELECT * FROM zonal_budgets
             WHERE fiscal_year_id = ? AND zone_id = ? AND department_id = ?
             LIMIT 1`,
            [fiscalYearId, zoneId, departmentId]
        );
        return rows[0] || null;
    }

    static async upsertGroupBudget({ zonalBudgetId, fiscalYearId, groupId, zoneId, departmentId, allocatedAmount, createdBy }) {
        const amount = Number(allocatedAmount);
        if (!Number.isFinite(amount) || amount < 0) throw new AppError('allocatedAmount must be a non-negative number', 400);
        const rows = await query(
            `INSERT INTO group_budgets
                (zonal_budget_id, fiscal_year_id, group_id, zone_id, department_id, allocated_amount, status, created_by)
             VALUES (?, ?, ?, ?, ?, ?, 'DRAFT', ?)
             ON CONFLICT (zonal_budget_id, group_id)
             DO UPDATE SET allocated_amount = EXCLUDED.allocated_amount, updated_at = NOW()
             RETURNING id`,
            [zonalBudgetId, fiscalYearId, groupId, zoneId, departmentId, amount, createdBy]
        );
        return rows[0]?.id;
    }

    static async getGroupBudgetById(id, { zoneId, departmentId }) {
        const rows = await query(
            `SELECT gb.*, tg.group_name
             FROM group_budgets gb
             INNER JOIN template_groups tg ON tg.id = gb.group_id
             WHERE gb.id = ? AND gb.zone_id = ? AND gb.department_id = ?
             LIMIT 1`,
            [id, zoneId, departmentId]
        );
        return rows[0] || null;
    }

    static async listGroupBudgets({ fiscalYearId, zoneId, departmentId }) {
        return query(
            `SELECT gb.*, tg.group_name
             FROM group_budgets gb
             INNER JOIN template_groups tg ON tg.id = gb.group_id
             WHERE gb.fiscal_year_id = ? AND gb.zone_id = ? AND gb.department_id = ?
             ORDER BY gb.created_at DESC`,
            [fiscalYearId, zoneId, departmentId]
        );
    }

    static async createScoringModel({ fiscalYearId, groupId, zoneId, departmentId, name, createdBy }) {
        const nextVersionRows = await query(
            `SELECT COALESCE(MAX(version_no), 0) + 1 AS next_version
             FROM scoring_models
             WHERE fiscal_year_id = ? AND group_id = ?`,
            [fiscalYearId, groupId]
        );
        const versionNo = Number(nextVersionRows[0]?.next_version || 1);
        const rows = await query(
            `INSERT INTO scoring_models
                (fiscal_year_id, group_id, zone_id, department_id, version_no, name, status, created_by)
             VALUES (?, ?, ?, ?, ?, ?, 'DRAFT', ?)
             RETURNING id, version_no`,
            [fiscalYearId, groupId, zoneId, departmentId, versionNo, String(name || '').trim() || `Model v${versionNo}`, createdBy]
        );
        if (Array.isArray(rows) && rows[0]) {
            return rows[0];
        }
        if (rows && typeof rows === 'object' && Number(rows.insertId) > 0) {
            return { id: Number(rows.insertId), version_no: versionNo };
        }
        return null;
    }

    static async replaceScoringRules(scoringModelId, rules = []) {
        await query(`DELETE FROM scoring_rules WHERE scoring_model_id = ?`, [scoringModelId]);
        if (!Array.isArray(rules) || rules.length === 0) {
            return;
        }

        const valuesSql = rules.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
        const params = [];
        rules.forEach((rule) => {
            params.push(
                scoringModelId,
                rule.templateId || null,
                String(rule.fieldName || '').trim(),
                String(rule.sourceType || 'CUSTOM_FIELD').toUpperCase(),
                String(rule.calculationType || '').toUpperCase(),
                Number(rule.weightPercent || 0),
                rule.targetValue === undefined || rule.targetValue === null ? null : Number(rule.targetValue),
                rule.isEnabled !== false
            );
        });

        await query(
            `INSERT INTO scoring_rules
                (scoring_model_id, template_id, field_name, source_type, calculation_type, weight_percent, target_value, is_enabled)
             VALUES ${valuesSql}`,
            params
        );
    }

    static async activateScoringModel(scoringModelId, { fiscalYearId, groupId }) {
        await query(
            `UPDATE scoring_models
             SET status = 'INACTIVE', updated_at = NOW()
             WHERE fiscal_year_id = ? AND group_id = ? AND status = 'ACTIVE'`,
            [fiscalYearId, groupId]
        );
        const rows = await query(
            `UPDATE scoring_models
             SET status = 'ACTIVE', updated_at = NOW()
             WHERE id = ?
             RETURNING id`,
            [scoringModelId]
        );
        return rows[0]?.id || null;
    }

    static async getActiveScoringModel({ fiscalYearId, groupId, zoneId, departmentId }) {
        const modelRows = await query(
            `SELECT *
             FROM scoring_models
             WHERE fiscal_year_id = ? AND group_id = ? AND zone_id = ? AND department_id = ? AND status = 'ACTIVE'
             LIMIT 1`,
            [fiscalYearId, groupId, zoneId, departmentId]
        );
        const model = modelRows[0] || null;
        if (!model) return null;
        const rules = await query(
            `SELECT * FROM scoring_rules
             WHERE scoring_model_id = ? AND is_enabled = TRUE
             ORDER BY id ASC`,
            [model.id]
        );
        return { ...model, rules };
    }

    static async clearCalculationRun(groupBudgetId, calculationRunId) {
        await query(
            `DELETE FROM woreda_performance_scores
             WHERE group_budget_id = ? AND calculation_run_id = ?`,
            [groupBudgetId, calculationRunId]
        );
        await query(
            `DELETE FROM woreda_budget_allocations
             WHERE group_budget_id = ? AND calculation_run_id = ?`,
            [groupBudgetId, calculationRunId]
        );
    }

    static async clearGroupBudgetCalculations(groupBudgetId, { zoneId, departmentId }) {
        await query(
            `DELETE FROM woreda_performance_scores
             WHERE group_budget_id = ? AND zone_id = ? AND department_id = ?`,
            [groupBudgetId, zoneId, departmentId]
        );
        await query(
            `DELETE FROM woreda_budget_allocations
             WHERE group_budget_id = ? AND zone_id = ? AND department_id = ?`,
            [groupBudgetId, zoneId, departmentId]
        );
    }

    static async insertPerformanceScore({
        fiscalYearId, groupBudgetId, groupId, zoneId, departmentId, woredaId, score, scoreDetails, calculationRunId
    }) {
        await query(
            `INSERT INTO woreda_performance_scores
                (fiscal_year_id, group_budget_id, group_id, zone_id, department_id, woreda_id, score, score_details, calculation_run_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?)`,
            [fiscalYearId, groupBudgetId, groupId, zoneId, departmentId, woredaId, score, JSON.stringify(scoreDetails || {}), calculationRunId]
        );
    }

    static async insertPerformanceScoresBulk(rows = []) {
        if (!Array.isArray(rows) || rows.length === 0) return;
        const valuesSql = rows.map(() => '(?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?)').join(', ');
        const params = [];
        rows.forEach((row) => {
            params.push(
                row.fiscalYearId,
                row.groupBudgetId,
                row.groupId,
                row.zoneId,
                row.departmentId,
                row.woredaId,
                row.score,
                JSON.stringify(row.scoreDetails || {}),
                row.calculationRunId
            );
        });
        await query(
            `INSERT INTO woreda_performance_scores
                (fiscal_year_id, group_budget_id, group_id, zone_id, department_id, woreda_id, score, score_details, calculation_run_id)
             VALUES ${valuesSql}`,
            params
        );
    }

    static async insertBudgetAllocation({
        fiscalYearId, groupBudgetId, groupId, zoneId, departmentId, woredaId, calculatedAmount, calculationRunId
    }) {
        await query(
            `INSERT INTO woreda_budget_allocations
                (fiscal_year_id, group_budget_id, group_id, zone_id, department_id, woreda_id, calculated_amount, status, calculation_run_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'CALCULATED', ?)`,
            [fiscalYearId, groupBudgetId, groupId, zoneId, departmentId, woredaId, calculatedAmount, calculationRunId]
        );
    }

    static async insertBudgetAllocationsBulk(rows = []) {
        if (!Array.isArray(rows) || rows.length === 0) return;
        const valuesSql = rows.map(() => '(?, ?, ?, ?, ?, ?, ?, \'CALCULATED\', ?)').join(', ');
        const params = [];
        rows.forEach((row) => {
            params.push(
                row.fiscalYearId,
                row.groupBudgetId,
                row.groupId,
                row.zoneId,
                row.departmentId,
                row.woredaId,
                row.calculatedAmount,
                row.calculationRunId
            );
        });
        await query(
            `INSERT INTO woreda_budget_allocations
                (fiscal_year_id, group_budget_id, group_id, zone_id, department_id, woreda_id, calculated_amount, status, calculation_run_id)
             VALUES ${valuesSql}`,
            params
        );
    }

    static async logCalculation({
        calculationRunId, fiscalYearId, groupBudgetId, groupId, zoneId, departmentId, triggeredBy, inputSnapshot, outputSnapshot, status
    }) {
        await query(
            `INSERT INTO calculation_logs
                (calculation_run_id, fiscal_year_id, group_budget_id, group_id, zone_id, department_id, triggered_by, input_snapshot, output_snapshot, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?::jsonb, ?::jsonb, ?)`,
            [calculationRunId, fiscalYearId, groupBudgetId, groupId, zoneId, departmentId, triggeredBy, JSON.stringify(inputSnapshot || {}), JSON.stringify(outputSnapshot || {}), status || 'SUCCESS']
        );
    }

    static async listAllocations(groupBudgetId, { zoneId, departmentId }) {
        return query(
            `SELECT a.*, w.name AS woreda_name, COALESCE(s.score, 0) AS score
             FROM woreda_budget_allocations a
             INNER JOIN woredas w ON w.id = a.woreda_id
             LEFT JOIN woreda_performance_scores s
                ON s.group_budget_id = a.group_budget_id
               AND s.woreda_id = a.woreda_id
               AND s.calculation_run_id = a.calculation_run_id
             WHERE a.group_budget_id = ? AND a.zone_id = ? AND a.department_id = ?
             ORDER BY w.name ASC, a.created_at DESC`,
            [groupBudgetId, zoneId, departmentId]
        );
    }

    static async approveAllocation(id, { approvedAmount, reason, approverId, zoneId, departmentId, allowCrossScope = false }) {
        let existing = await query(
            `SELECT id, status, zone_id, department_id
             FROM woreda_budget_allocations
             WHERE id = ? AND zone_id = ? AND department_id = ?
             LIMIT 1`,
            [id, zoneId, departmentId]
        );

        // Fallback for admin/superadmin: approve by allocation id even if caller scope differs.
        if (!existing[0] && allowCrossScope) {
            existing = await query(
                `SELECT id, status, zone_id, department_id
                 FROM woreda_budget_allocations
                 WHERE id = ?
                 LIMIT 1`,
                [id]
            );
        }
        if (!existing[0]) return null;
        if (String(existing[0].status || '').toUpperCase() === 'LOCKED') {
            throw new AppError('Allocation is locked and cannot be approved', 409);
        }

        const normalizedApprovedAmount = Number.isFinite(Number(approvedAmount))
            ? Number(approvedAmount)
            : null;

        const rows = await query(
            `UPDATE woreda_budget_allocations
             SET approved_amount = COALESCE(?, calculated_amount),
                 status = 'APPROVED',
                 adjustment_reason = ?,
                 approved_by = ?,
                 approved_at = NOW(),
                 updated_at = NOW()
             WHERE id = ? AND zone_id = ? AND department_id = ?
             RETURNING id`,
            [
                normalizedApprovedAmount,
                reason || null,
                approverId,
                id,
                Number(existing[0].zone_id),
                Number(existing[0].department_id),
            ]
        );
        if (Array.isArray(rows) && rows[0]) {
            return rows[0]?.id || null;
        }
        if (rows && typeof rows === 'object') {
            const changed = Number(rows.affectedRows || rows.rowCount || 0);
            if (changed > 0) return Number(id);
        }
        return null;
    }

    static async rejectAllocation(id, { reason, approverId, zoneId, departmentId, allowCrossScope = false }) {
        let existing = await query(
            `SELECT id, status, zone_id, department_id
             FROM woreda_budget_allocations
             WHERE id = ? AND zone_id = ? AND department_id = ?
             LIMIT 1`,
            [id, zoneId, departmentId]
        );

        if (!existing[0] && allowCrossScope) {
            existing = await query(
                `SELECT id, status, zone_id, department_id
                 FROM woreda_budget_allocations
                 WHERE id = ?
                 LIMIT 1`,
                [id]
            );
        }
        if (!existing[0]) return null;
        if (String(existing[0].status || '').toUpperCase() === 'LOCKED') {
            throw new AppError('Allocation is locked and cannot be rejected', 409);
        }

        const rows = await query(
            `UPDATE woreda_budget_allocations
             SET approved_amount = NULL,
                 status = 'REJECTED',
                 adjustment_reason = COALESCE(?, 'Rejected for recalculation'),
                 approved_by = ?,
                 approved_at = NOW(),
                 updated_at = NOW()
             WHERE id = ? AND zone_id = ? AND department_id = ?
             RETURNING id`,
            [
                reason || null,
                approverId,
                id,
                Number(existing[0].zone_id),
                Number(existing[0].department_id),
            ]
        );
        if (Array.isArray(rows) && rows[0]) {
            return rows[0]?.id || null;
        }
        if (rows && typeof rows === 'object') {
            const changed = Number(rows.affectedRows || rows.rowCount || 0);
            if (changed > 0) return Number(id);
        }
        return null;
    }

    static async lockGroupBudget(groupBudgetId, { zoneId, departmentId, approverId = null }) {
        const allocRows = await query(
            `SELECT COUNT(*)::int AS count
             FROM woreda_budget_allocations
             WHERE group_budget_id = ? AND zone_id = ? AND department_id = ?`,
            [groupBudgetId, zoneId, departmentId]
        );
        const allocationCount = Number(allocRows[0]?.count || 0);
        if (allocationCount <= 0) {
            throw new AppError('Cannot lock before calculation. Run calculation first.', 409);
        }

        // Enforce workflow order at backend level:
        // before locking, approve all non-locked allocation rows.
        await query(
            `UPDATE woreda_budget_allocations
             SET approved_amount = COALESCE(approved_amount, calculated_amount),
                 status = 'APPROVED',
                 approved_by = COALESCE(approved_by, ?),
                 approved_at = COALESCE(approved_at, NOW()),
                 updated_at = NOW()
             WHERE group_budget_id = ? AND zone_id = ? AND department_id = ? AND status <> 'LOCKED'`,
            [approverId, groupBudgetId, zoneId, departmentId]
        );

        const rows = await query(
            `UPDATE group_budgets
             SET status = 'LOCKED', locked_at = NOW(), updated_at = NOW()
             WHERE id = ? AND zone_id = ? AND department_id = ?
             RETURNING id`,
            [groupBudgetId, zoneId, departmentId]
        );
        let lockedId = null;
        if (Array.isArray(rows) && rows[0]) {
            lockedId = rows[0]?.id || null;
        } else if (rows && typeof rows === 'object') {
            const changed = Number(rows.affectedRows || rows.rowCount || 0);
            if (changed > 0) lockedId = Number(groupBudgetId);
        }
        if (!lockedId) return null;

        await query(
            `UPDATE woreda_budget_allocations
             SET status = 'LOCKED', updated_at = NOW()
             WHERE group_budget_id = ? AND zone_id = ? AND department_id = ?`,
            [groupBudgetId, zoneId, departmentId]
        );
        return lockedId;
    }

    static async unlockGroupBudget(groupBudgetId, { zoneId, departmentId }) {
        const rows = await query(
            `UPDATE group_budgets
             SET status = 'DRAFT', locked_at = NULL, updated_at = NOW()
             WHERE id = ? AND zone_id = ? AND department_id = ?
             RETURNING id`,
            [groupBudgetId, zoneId, departmentId]
        );
        let unlockedId = null;
        if (Array.isArray(rows) && rows[0]) {
            unlockedId = rows[0]?.id || null;
        } else if (rows && typeof rows === 'object') {
            const changed = Number(rows.affectedRows || rows.rowCount || 0);
            if (changed > 0) unlockedId = Number(groupBudgetId);
        }
        if (!unlockedId) return null;

        await query(
            `UPDATE woreda_budget_allocations
             SET status = CASE
                    WHEN approved_amount IS NOT NULL THEN 'APPROVED'
                    ELSE 'CALCULATED'
                 END,
                 updated_at = NOW()
             WHERE group_budget_id = ? AND zone_id = ? AND department_id = ?`,
            [groupBudgetId, zoneId, departmentId]
        );
        return unlockedId;
    }
}

export default Budgeting;
