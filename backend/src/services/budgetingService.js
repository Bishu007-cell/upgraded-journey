import crypto from 'crypto';
import { query } from '../config/database.js';
import { config } from '../config/env.js';
import { AppError } from '../middleware/errorHandler.js';
import { Budgeting } from '../models/Budgeting.js';
import logger from '../utils/logger.js';

const isPostgres = config.db.provider === 'supabase' || config.db.provider === 'postgres';

const clamp01 = (value) => Math.max(0, Math.min(1, Number(value || 0)));

const computeNormalized = ({ calculationType, woredaValue, maxValue, minValue, targetValue }) => {
    const current = Number(woredaValue || 0);
    if (current <= 0) return 0;
    const type = String(calculationType || '').toUpperCase();
    if (type === 'MAX_NORMALIZED') {
        const max = Number(maxValue || 0);
        if (max <= 0) return 0;
        return clamp01(current / max);
    }
    if (type === 'MIN_NORMALIZED') {
        const min = Number(minValue || 0);
        if (min <= 0) return 0;
        return clamp01(min / current);
    }
    if (type === 'TARGET_BASED') {
        const target = Number(targetValue || 0);
        if (target <= 0) return 0;
        return clamp01(current / target);
    }
    return 0;
};

const buildMetricSql = ({ templateIds, fieldName, zoneId, departmentId, startDate, endDate }) => {
    const ids = Array.isArray(templateIds) ? templateIds.filter((id) => Number(id) > 0).map(Number) : [];
    if (!ids.length) {
        throw new AppError('At least one template id is required for scoring query', 400);
    }
    const inClause = ids.map(() => '?').join(', ');

    if (String(fieldName).toUpperCase() === 'TIMELINESS') {
        // Matches previous behavior: per-template binary score summed for each woreda.
        return {
            sql: `
                WITH per_template AS (
                    SELECT r.woreda_id, r.template_id, CASE WHEN COUNT(*) > 0 THEN 1.0 ELSE 0.0 END AS metric
                    FROM registrations r
                    WHERE r.audit_status = 'APPROVED'
                      AND r.template_id IN (${inClause})
                      AND r.zone_id = ?
                      AND r.department_id = ?
                      AND r.created_at >= (?::date)
                      AND r.created_at < ((?::date) + INTERVAL '1 day')
                    GROUP BY r.woreda_id, r.template_id
                )
                SELECT woreda_id, COALESCE(SUM(metric), 0) AS val
                FROM per_template
                GROUP BY woreda_id
            `,
            params: [...ids, zoneId, departmentId, startDate, endDate],
        };
    }
    if (String(fieldName).toUpperCase() === 'APPROVAL_RATE') {
        // Matches previous behavior: per-template approval-rate summed for each woreda.
        return {
            sql: `
                WITH per_template AS (
                    SELECT
                        r.woreda_id,
                        r.template_id,
                        CASE WHEN COUNT(*) = 0 THEN 0 ELSE
                            SUM(CASE WHEN r.audit_status = 'APPROVED' THEN 1 ELSE 0 END)::numeric / COUNT(*)::numeric
                        END AS metric
                    FROM registrations r
                    WHERE r.template_id IN (${inClause})
                      AND r.zone_id = ?
                      AND r.department_id = ?
                      AND r.created_at >= (?::date)
                      AND r.created_at < ((?::date) + INTERVAL '1 day')
                    GROUP BY r.woreda_id, r.template_id
                )
                SELECT woreda_id, COALESCE(SUM(metric), 0) AS val
                FROM per_template
                GROUP BY woreda_id
            `,
            params: [...ids, zoneId, departmentId, startDate, endDate],
        };
    }
    if (String(fieldName).toUpperCase() === 'COMPLETENESS') {
        // Matches previous behavior: per-template completeness averaged then summed for each woreda.
        return {
            sql: `
                WITH per_template AS (
                    SELECT
                        r.woreda_id,
                        r.template_id,
                        CASE WHEN COUNT(*) = 0 THEN 0 ELSE
                            AVG(CASE WHEN r.custom_fields IS NOT NULL AND r.custom_fields::text <> '{}' THEN 1 ELSE 0 END)::numeric
                        END AS metric
                    FROM registrations r
                    WHERE r.audit_status = 'APPROVED'
                      AND r.template_id IN (${inClause})
                      AND r.zone_id = ?
                      AND r.department_id = ?
                      AND r.created_at >= (?::date)
                      AND r.created_at < ((?::date) + INTERVAL '1 day')
                    GROUP BY r.woreda_id, r.template_id
                )
                SELECT woreda_id, COALESCE(SUM(metric), 0) AS val
                FROM per_template
                GROUP BY woreda_id
            `,
            params: [...ids, zoneId, departmentId, startDate, endDate],
        };
    }

    if (!isPostgres) {
        throw new AppError('Budgeting calculation is currently supported only in postgres mode', 400);
    }

    return {
        sql: `
            SELECT
                r.woreda_id,
                COALESCE(SUM(
                    CASE
                        WHEN (r.custom_fields->>? ) ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN (r.custom_fields->>? )::numeric
                        ELSE 0
                    END
                ), 0) AS val
            FROM registrations r
            WHERE r.audit_status = 'APPROVED'
              AND r.template_id IN (${inClause})
              AND r.zone_id = ?
              AND r.department_id = ?
              AND r.created_at >= (?::date)
              AND r.created_at < ((?::date) + INTERVAL '1 day')
            GROUP BY r.woreda_id
        `,
        params: [fieldName, fieldName, ...ids, zoneId, departmentId, startDate, endDate],
    };
};

export class BudgetingService {
    static async calculateGroupBudget({ groupBudget, scoringModel, triggeredBy }) {
        const t0 = Date.now();
        const timings = {
            loadInputsMs: 0,
            clearPreviousMs: 0,
            aggregateRulesMs: 0,
            computeScoresMs: 0,
            persistRowsMs: 0,
            logRunMs: 0,
            totalMs: 0,
        };
        if (groupBudget.status === 'LOCKED') {
            throw new AppError('Group budget is locked and cannot be recalculated', 409);
        }
        if (!scoringModel || !Array.isArray(scoringModel.rules) || scoringModel.rules.length === 0) {
            throw new AppError('Active scoring model with rules is required', 400);
        }

        const startDate = groupBudget.start_date || '1900-01-01';
        const endDate = groupBudget.end_date || '2999-12-31';

        const groupTemplates = await query(
            `SELECT id, template_name
             FROM form_templates
             WHERE group_id = ? AND is_active = TRUE`,
            [groupBudget.group_id]
        );
        if (!groupTemplates.length) {
            throw new AppError('No active templates found for selected group', 404);
        }

        const woredas = await query(
            `SELECT id, name
             FROM woredas
             WHERE zone_id = ? AND is_active = TRUE
             ORDER BY name ASC`,
            [groupBudget.zone_id]
        );
        if (!woredas.length) {
            throw new AppError('No active woredas found in zone', 404);
        }
        timings.loadInputsMs = Date.now() - t0;

        const runId = crypto.randomUUID();
        const clearStart = Date.now();
        await Budgeting.clearGroupBudgetCalculations(groupBudget.id, {
            zoneId: groupBudget.zone_id,
            departmentId: groupBudget.department_id,
        });
        timings.clearPreviousMs = Date.now() - clearStart;

        const aggregateStart = Date.now();
        const ruleResults = await Promise.all(scoringModel.rules.map(async (rule) => {
            const templateId = Number(rule.template_id || 0);
            const effectiveTemplateIds = templateId > 0 ? [templateId] : groupTemplates.map((t) => Number(t.id)).filter((id) => id > 0);
            const { sql, params } = buildMetricSql({
                templateIds: effectiveTemplateIds,
                fieldName: rule.field_name,
                zoneId: groupBudget.zone_id,
                departmentId: groupBudget.department_id,
                startDate,
                endDate,
            });
            const rows = await query(sql, params);
            const metricByWoreda = new Map(rows.map((r) => [Number(r.woreda_id), Number(r.val || 0)]));
            const woredaValues = woredas.map((woreda) => ({
                woredaId: Number(woreda.id),
                woredaName: woreda.name,
                value: Number(metricByWoreda.get(Number(woreda.id)) || 0),
            }));

            const maxValue = Math.max(...woredaValues.map((x) => x.value), 0);
            const positiveValues = woredaValues.map((x) => x.value).filter((v) => v > 0);
            const minValue = positiveValues.length > 0 ? Math.min(...positiveValues) : 0;
            return { rule, woredaValues, maxValue, minValue };
        }));
        timings.aggregateRulesMs = Date.now() - aggregateStart;

        const computeStart = Date.now();
        const ruleTemplateIds = Array.from(
            new Set(
                scoringModel.rules
                    .map((r) => Number(r.template_id || 0))
                    .filter((id) => id > 0)
            )
        );
        const templateDivisor = ruleTemplateIds.length > 0 ? ruleTemplateIds.length : 1;

        const woredaScores = new Map();
        woredas.forEach((w) =>
            woredaScores.set(Number(w.id), {
                woredaId: Number(w.id),
                woredaName: w.name,
                score: 0,
                templateScores: {},
                details: [],
            })
        );

        for (const ruleResult of ruleResults) {
            const weight = Number(ruleResult.rule.weight_percent || 0) / 100;
            for (const woredaValue of ruleResult.woredaValues) {
                const normalized = computeNormalized({
                    calculationType: ruleResult.rule.calculation_type,
                    woredaValue: woredaValue.value,
                    maxValue: ruleResult.maxValue,
                    minValue: ruleResult.minValue,
                    targetValue: ruleResult.rule.target_value,
                });
                const weighted = normalized * weight;
                const row = woredaScores.get(woredaValue.woredaId);
                const templateKey = Number(ruleResult.rule.template_id || 0) || 0;
                row.templateScores[templateKey] = Number(row.templateScores[templateKey] || 0) + weighted;
                row.details.push({
                    templateId: templateKey || null,
                    fieldName: ruleResult.rule.field_name,
                    calculationType: ruleResult.rule.calculation_type,
                    rawValue: woredaValue.value,
                    normalized,
                    weightPercent: Number(ruleResult.rule.weight_percent || 0),
                    weightedScore: weighted,
                });
            }
        }

        for (const row of woredaScores.values()) {
            const templateTotal = Object.values(row.templateScores || {}).reduce((acc, v) => acc + Number(v || 0), 0);
            row.score = templateTotal / templateDivisor;
        }

        const totalScore = Array.from(woredaScores.values()).reduce((acc, row) => acc + Number(row.score || 0), 0);
        const allocations = [];
        const performanceRows = [];
        const allocationRows = [];
        for (const woredaRow of woredaScores.values()) {
            const calculatedAmount = totalScore > 0
                ? (Number(groupBudget.allocated_amount || 0) * Number(woredaRow.score || 0)) / totalScore
                : 0;
            performanceRows.push({
                fiscalYearId: groupBudget.fiscal_year_id,
                groupBudgetId: groupBudget.id,
                groupId: groupBudget.group_id,
                zoneId: groupBudget.zone_id,
                departmentId: groupBudget.department_id,
                woredaId: woredaRow.woredaId,
                score: woredaRow.score,
                scoreDetails: woredaRow.details,
                calculationRunId: runId,
            });
            allocationRows.push({
                fiscalYearId: groupBudget.fiscal_year_id,
                groupBudgetId: groupBudget.id,
                groupId: groupBudget.group_id,
                zoneId: groupBudget.zone_id,
                departmentId: groupBudget.department_id,
                woredaId: woredaRow.woredaId,
                calculatedAmount: Number(calculatedAmount.toFixed(2)),
                calculationRunId: runId,
            });
            allocations.push({
                woredaId: woredaRow.woredaId,
                woredaName: woredaRow.woredaName,
                score: Number(woredaRow.score.toFixed(8)),
                calculatedAmount: Number(calculatedAmount.toFixed(2)),
            });
        }
        timings.computeScoresMs = Date.now() - computeStart;
        const persistStart = Date.now();
        if (isPostgres) {
            await Budgeting.insertPerformanceScoresBulk(performanceRows);
            await Budgeting.insertBudgetAllocationsBulk(allocationRows);
        } else {
            for (const row of performanceRows) {
                await Budgeting.insertPerformanceScore(row);
            }
            for (const row of allocationRows) {
                await Budgeting.insertBudgetAllocation(row);
            }
        }
        timings.persistRowsMs = Date.now() - persistStart;

        const logStart = Date.now();
        await Budgeting.logCalculation({
            calculationRunId: runId,
            fiscalYearId: groupBudget.fiscal_year_id,
            groupBudgetId: groupBudget.id,
            groupId: groupBudget.group_id,
            zoneId: groupBudget.zone_id,
            departmentId: groupBudget.department_id,
            triggeredBy,
            inputSnapshot: {
                scoringModelId: scoringModel.id,
                rulesCount: scoringModel.rules.length,
                groupBudgetAmount: groupBudget.allocated_amount,
                templateCount: groupTemplates.length,
                woredaCount: woredas.length,
                startDate,
                endDate,
            },
            outputSnapshot: {
                totalScore,
                runId,
                allocations,
                timings,
            },
            status: 'SUCCESS',
        });
        timings.logRunMs = Date.now() - logStart;
        timings.totalMs = Date.now() - t0;

        logger.info('Budget calculation completed', {
            runId,
            groupBudgetId: groupBudget.id,
            rulesCount: scoringModel.rules.length,
            woredaCount: woredas.length,
            timings,
        });

        return { runId, totalScore, allocations, timings };
    }
}

export default BudgetingService;
