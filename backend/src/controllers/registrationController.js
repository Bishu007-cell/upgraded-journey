import { Registration } from '../models/Registration.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { PdfService } from '../services/pdfService.js';
import { AppError } from '../middleware/errorHandler.js';
import { assertCanMutateData, getScopeFilter } from '../utils/permissions.js';
import { Organization } from '../models/Organization.js';
import FormTemplate from '../models/FormTemplate.js';
import { query } from '../config/database.js';
import { config } from '../config/env.js';

const WOREDA_CONTRIB_CACHE_TTL_MS = 45 * 1000;
const woredaContribCache = new Map();
const DYNAMIC_CHARTS_CACHE_TTL_MS = 60 * 1000;
const dynamicChartsCache = new Map();
const STATS_RESPONSE_CACHE_TTL_MS = 45 * 1000;
const statsResponseCache = new Map();
const TEMPLATE_STATS_CONCURRENCY = 8;
const WOREDA_STATS_CONCURRENCY = 4;

const invalidateStatisticsCaches = () => {
    woredaContribCache.clear();
    dynamicChartsCache.clear();
    statsResponseCache.clear();
};

const cleanupWoredaContributionCache = () => {
    const now = Date.now();
    for (const [key, entry] of woredaContribCache.entries()) {
        if (!entry || now - entry.timestamp > WOREDA_CONTRIB_CACHE_TTL_MS) {
            woredaContribCache.delete(key);
        }
    }
};

const cleanupDynamicChartsCache = () => {
    const now = Date.now();
    for (const [key, entry] of dynamicChartsCache.entries()) {
        if (!entry || now - entry.timestamp > DYNAMIC_CHARTS_CACHE_TTL_MS) {
            dynamicChartsCache.delete(key);
        }
    }
};

const cleanupStatsResponseCache = () => {
    const now = Date.now();
    for (const [key, entry] of statsResponseCache.entries()) {
        if (!entry || now - entry.timestamp > STATS_RESPONSE_CACHE_TTL_MS) {
            statsResponseCache.delete(key);
        }
    }
};

const buildWoredaContributionCacheKey = ({ role, scope, filters, requestedIds, allowedZoneId }) => {
    const safeFilters = { ...filters };
    delete safeFilters.woredaId;
    delete safeFilters.woredaIds;
    const orderedFilterEntries = Object.entries(safeFilters)
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .sort(([a], [b]) => String(a).localeCompare(String(b)));
    return JSON.stringify({
        role,
        scope: {
            zoneId: scope?.zoneId || null,
            woredaId: scope?.woredaId || null,
            departmentId: scope?.departmentId || null,
            userId: scope?.userId || null,
            allowAll: !!scope?.allowAll,
        },
        allowedZoneId: allowedZoneId || null,
        requestedIds: [...requestedIds].sort((a, b) => a - b),
        filters: orderedFilterEntries,
    });
};

const buildDynamicChartsCacheKey = ({ role, scope, filters }) => {
    const safeFilters = { ...filters };
    const orderedFilterEntries = Object.entries(safeFilters)
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .sort(([a], [b]) => String(a).localeCompare(String(b)));
    return JSON.stringify({
        role,
        scope: {
            zoneId: scope?.zoneId || null,
            woredaId: scope?.woredaId || null,
            departmentId: scope?.departmentId || null,
            userId: scope?.userId || null,
            allowAll: !!scope?.allowAll,
        },
        filters: orderedFilterEntries,
    });
};

const buildStatsResponseCacheKey = ({ role, scope, filters }) => {
    const safeFilters = { ...filters };
    const orderedFilterEntries = Object.entries(safeFilters)
        .filter(([, value]) => value !== undefined && value !== null && value !== '')
        .sort(([a], [b]) => String(a).localeCompare(String(b)));
    return JSON.stringify({
        role,
        scope: {
            zoneId: scope?.zoneId || null,
            woredaId: scope?.woredaId || null,
            departmentId: scope?.departmentId || null,
            userId: scope?.userId || null,
            allowAll: !!scope?.allowAll,
        },
        filters: orderedFilterEntries,
    });
};

const getChartScopedKey = (chart) => {
    const templatePart = Number(chart?.templateId || 0);
    const titlePart = String(chart?.templateName || chart?.title || '').trim().toLowerCase();
    return `${templatePart}::${chart?.id}::${titlePart}`;
};

const getDynamicCharts = (stats) => Array.isArray(stats?.dynamicCharts) ? stats.dynamicCharts : [];

const getChartTotal = (chart) => {
    if (!chart) return 0;
    if (chart.type === 'progress') {
        return (Array.isArray(chart.data) ? chart.data : [])
            .reduce((acc, item) => acc + Number(item?.count || 0), 0);
    }
    return (Array.isArray(chart.data) ? chart.data : [])
        .reduce((acc, item) => acc + Number(item?.value || 0), 0);
};

const getAggregateValue = (chart) => {
    if (!chart) return 0;
    if (typeof chart.total === 'number' && chart.total > 0) return Number(chart.total);
    if (typeof chart.average === 'number' && chart.average > 0) return Number(chart.average);
    return getChartTotal(chart);
};

const isStandaloneNumericAggregateChart = (chart) => {
    if (!chart || String(chart.id || '').startsWith('group_')) return false;
    if (!['bar', 'pie', 'progress'].includes(chart.type)) return false;
    if (!Array.isArray(chart.data)) return false;
    if (chart.data.some((item) => item && typeof item === 'object' && 'totalLabel' in item)) return false;
    if (typeof chart.total === 'number' || typeof chart.average === 'number') return true;
    const names = chart.data
        .map((item) => String(item?.name || '').trim().toLowerCase())
        .filter(Boolean);
    if (names.length === 0 || names.length > 2) return false;
    const allowed = new Set(['average', 'total', String(chart.title || '').trim().toLowerCase()]);
    return names.every((name) => allowed.has(name));
};

const buildAllWoredaChartContributions = (overallStats, allWoredaStats) => {
    const overallCharts = getDynamicCharts(overallStats);
    const contributions = {};

    overallCharts.forEach((chart) => {
        const scopedKey = getChartScopedKey(chart);
        const standaloneNumeric = chart.type === 'bar' && isStandaloneNumericAggregateChart(chart);
        const denominator = standaloneNumeric ? getAggregateValue(chart) : getChartTotal(chart);
        contributions[scopedKey] = allWoredaStats
            .map((item) => {
                const woredaChart = item.stats
                    ? getDynamicCharts(item.stats).find((c) => getChartScopedKey(c) === scopedKey) || null
                    : null;
                const numerator = woredaChart
                    ? (standaloneNumeric ? getAggregateValue(woredaChart) : getChartTotal(woredaChart))
                    : 0;
                const percent = denominator > 0 ? (numerator / denominator) * 100 : 0;
                const childTotals = woredaChart && woredaChart.type !== 'progress' && !standaloneNumeric
                    ? woredaChart.data
                        .map((point) => ({
                            childName: point.name,
                            total: Number(typeof point.total === 'number' ? point.total : (point.value || 0)),
                        }))
                        .filter((entry) => entry.total > 0)
                        .sort((a, b) => b.total - a.total)
                        .slice(0, 4)
                    : [];

                return {
                    woredaId: item.woredaId,
                    woredaName: item.woredaName,
                    percent: Math.max(0, Number(percent.toFixed(2))),
                    childTotals,
                };
            })
            .sort((a, b) => b.percent - a.percent);
    });

    return contributions;
};

const buildAllWoredaChartSeries = (overallStats, allWoredaStats) => {
    const overallCharts = getDynamicCharts(overallStats);
    const series = {};

    overallCharts.forEach((chart) => {
        const scopedKey = getChartScopedKey(chart);
        const isStandaloneBar = chart.type === 'bar' && isStandaloneNumericAggregateChart(chart);
        if (!isStandaloneBar) return;

        const points = allWoredaStats
            .map((item) => {
                const woredaChart = item.stats
                    ? getDynamicCharts(item.stats).find((c) => getChartScopedKey(c) === scopedKey) || null
                    : null;
                return {
                    woredaId: item.woredaId,
                    woredaName: item.woredaName,
                    value: Number(getAggregateValue(woredaChart) || 0),
                };
            })
            .filter((item) => item.value > 0)
            .sort((a, b) => b.value - a.value);

        if (points.length > 0) {
            series[scopedKey] = points;
        }
    });

    return series;
};

const buildStatisticsPayload = async (filters, scope, role) => {
    const selectedGroupId = filters.groupId ? Number(filters.groupId) : null;
    const selectedTemplateId = filters.templateId ? Number(filters.templateId) : null;
    const shouldExpandGroupCharts = Number.isFinite(selectedGroupId) && selectedGroupId > 0 && !selectedTemplateId;

    if (!shouldExpandGroupCharts) {
        return Registration.getStatistics(filters, scope, role);
    }

    const stats = await Registration.getStatistics({ ...filters, skipDynamicCharts: true }, scope, role);
    const dynamic = await getOrBuildDynamicChartsPayload({ ...filters, chartsOnly: true }, scope, role);
    stats.dynamicCharts = dynamic.dynamicCharts || [];
    return stats;
};

const runWithConcurrency = async (items, limit, worker) => {
    const output = new Array(items.length);
    let cursor = 0;
    const workers = Array.from({ length: Math.max(1, limit) }, async () => {
        while (cursor < items.length) {
            const idx = cursor;
            cursor += 1;
            output[idx] = await worker(items[idx], idx);
        }
    });
    await Promise.all(workers);
    return output;
};

const buildDynamicChartsPayload = async (filters, scope, role, preloadedTemplates = null) => {
    const selectedGroupId = filters.groupId ? Number(filters.groupId) : null;
    const selectedTemplateId = filters.templateId ? Number(filters.templateId) : null;
    const shouldExpandGroupCharts = Number.isFinite(selectedGroupId) && selectedGroupId > 0 && !selectedTemplateId;

    if (!shouldExpandGroupCharts) {
        const stats = await Registration.getStatistics({ ...filters, chartsOnly: true }, scope, role);
        return { dynamicCharts: Array.isArray(stats?.dynamicCharts) ? stats.dynamicCharts : [] };
    }

    const scopedUserId = ['superadmin', 'admin'].includes(role) ? null : scope?.userId;
    const templatesInGroup = preloadedTemplates
        || await FormTemplate.getAll(scopedUserId, role, scope, { groupId: selectedGroupId });
    const perTemplateStats = await runWithConcurrency(
        templatesInGroup,
        TEMPLATE_STATS_CONCURRENCY,
        async (template) => {
            const perTemplate = await Registration.getStatistics(
                { ...filters, templateId: Number(template.id), groupId: undefined, chartsOnly: true },
                scope,
                role
            );
            return { template, perTemplate };
        }
    );

    const mergedCharts = perTemplateStats.flatMap(({ template, perTemplate }) =>
        (perTemplate?.dynamicCharts || []).map((chart) => ({
            ...chart,
            id: `t${template.id}_${chart.id}`,
            templateId: Number(template.id),
            templateName: template.template_name,
            title: `${template.template_name}: ${chart.title}`,
        }))
    );

    return { dynamicCharts: mergedCharts };
};

const getOrBuildDynamicChartsPayload = async (filters, scope, role, preloadedTemplates = null) => {
    cleanupDynamicChartsCache();
    const cacheKey = buildDynamicChartsCacheKey({ role, scope, filters });
    const cached = dynamicChartsCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp <= DYNAMIC_CHARTS_CACHE_TTL_MS) {
        return cached.data;
    }
    const built = await buildDynamicChartsPayload(filters, scope, role, preloadedTemplates);
    dynamicChartsCache.set(cacheKey, { timestamp: Date.now(), data: built });
    return built;
};

const toSqlDateTime = (value) => {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 19).replace('T', ' ');
};

const getEndExclusiveDateTime = (value) => {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    d.setUTCDate(d.getUTCDate() + 1);
    d.setUTCHours(0, 0, 0, 0);
    return d.toISOString().slice(0, 19).replace('T', ' ');
};

const getGroupedTemplateWoredaCounts = async ({ groupId, filters, scope }) => {
    const where = ['1=1'];
    const params = [];
    const readScope = Registration.buildReadScopeClause(scope, 'r');
    if (readScope.clause) {
        where.push(readScope.clause.replace(/^ AND /, ''));
        params.push(...readScope.params);
    } else if (filters.createdBy) {
        where.push('r.created_by = ?');
        params.push(filters.createdBy);
    }

    if (filters.startDate && filters.endDate) {
        const startAt = toSqlDateTime(filters.startDate);
        const endExclusive = getEndExclusiveDateTime(filters.endDate);
        if (startAt && endExclusive) {
            where.push('r.created_at >= ? AND r.created_at < ?');
            params.push(startAt, endExclusive);
        }
    } else if (filters.startDate) {
        const startAt = toSqlDateTime(filters.startDate);
        if (startAt) {
            where.push('r.created_at >= ?');
            params.push(startAt);
        }
    } else if (filters.endDate) {
        const endExclusive = getEndExclusiveDateTime(filters.endDate);
        if (endExclusive) {
            where.push('r.created_at < ?');
            params.push(endExclusive);
        }
    }

    if (filters.departmentId) {
        where.push('r.department_id = ?');
        params.push(Number(filters.departmentId));
    }
    if (filters.woredaId) {
        where.push('r.woreda_id = ?');
        params.push(Number(filters.woredaId));
    }
    if (filters.woredaIds) {
        const ids = String(filters.woredaIds).split(',').map((n) => Number(n.trim())).filter((n) => Number.isFinite(n) && n > 0);
        if (ids.length > 0) {
            where.push(`r.woreda_id IN (${ids.map(() => '?').join(',')})`);
            params.push(...ids);
        }
    }

    const countCast = (config.db.provider === 'postgres' || config.db.provider === 'supabase') ? 'COUNT(*)::int' : 'COUNT(*)';
    const sql = `
        SELECT
            r.woreda_id as woreda_id,
            r.template_id as template_id,
            ${countCast} as total
        FROM registrations r
        WHERE ${where.join(' AND ')}
          AND r.template_id IN (SELECT id FROM form_templates WHERE group_id = ?)
        GROUP BY r.woreda_id, r.template_id
    `;
    params.push(Number(groupId));
    return query(sql, params);
};

export const getStatistics = async (req, res, next) => {
    try {
        cleanupStatsResponseCache();
        const scope = getScopeFilter(req.user);
        const cacheKey = buildStatsResponseCacheKey({ role: req.user.role, scope, filters: req.query });
        const cached = statsResponseCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp <= STATS_RESPONSE_CACHE_TTL_MS) {
            return res.status(200).json({
                success: true,
                data: cached.data,
                cached: true,
            });
        }

        const stats = await buildStatisticsPayload(req.query, scope, req.user.role);
        if (stats && Array.isArray(stats.dynamicCharts)) {
            const chartsFilters = { ...req.query, chartsOnly: true };
            const key = buildDynamicChartsCacheKey({ role: req.user.role, scope, filters: chartsFilters });
            dynamicChartsCache.set(key, { timestamp: Date.now(), data: { dynamicCharts: stats.dynamicCharts } });
        }
        statsResponseCache.set(cacheKey, { timestamp: Date.now(), data: stats });

        res.status(200).json({
            success: true,
            data: stats,
            cached: false,
        });
    } catch (error) {
        next(error);
    }
};

export const getWoredaContributions = async (req, res, next) => {
    try {
        cleanupWoredaContributionCache();
        const startedAt = Date.now();
        const scope = getScopeFilter(req.user);
        const role = req.user.role;
        const filters = { ...req.query };
        delete filters.woredaId;
        delete filters.woredaIds;

        const requestedIds = String(req.query.woredaIds || '')
            .split(',')
            .map((entry) => Number(entry.trim()))
            .filter((id) => Number.isFinite(id) && id > 0);

        const allowedZoneId = Number(scope.zoneId || req.user.zone_id || 0) || null;
        const cacheKey = buildWoredaContributionCacheKey({ role, scope, filters, requestedIds, allowedZoneId });
        const cached = woredaContribCache.get(cacheKey);
        if (cached && Date.now() - cached.timestamp <= WOREDA_CONTRIB_CACHE_TTL_MS) {
            return res.status(200).json({
                success: true,
                data: cached.data,
                cached: true,
            });
        }

        const selectedGroupId = filters.groupId ? Number(filters.groupId) : null;
        const selectedTemplateId = filters.templateId ? Number(filters.templateId) : null;
        const shouldExpandGroupCharts = Number.isFinite(selectedGroupId) && selectedGroupId > 0 && !selectedTemplateId;
        const scopedUserId = ['superadmin', 'admin'].includes(role) ? null : scope?.userId;
        const sharedTemplates = shouldExpandGroupCharts
            ? await FormTemplate.getAll(scopedUserId, role, scope, { groupId: selectedGroupId })
            : null;

        const allVisibleWoredas = await Organization.listWoredas(allowedZoneId);
        const effectiveWoredas = (requestedIds.length > 0
            ? allVisibleWoredas.filter((w) => requestedIds.includes(Number(w.id)))
            : allVisibleWoredas
        ).slice(0, 64);

        if (shouldExpandGroupCharts && !selectedTemplateId) {
            const overallStats = await getOrBuildDynamicChartsPayload(
                { ...filters, chartsOnly: true },
                scope,
                role,
                sharedTemplates
            );
            const groupedRows = await getGroupedTemplateWoredaCounts({
                groupId: selectedGroupId,
                filters: { ...filters, woredaIds: effectiveWoredas.map((w) => w.id).join(',') },
                scope,
            });

            const totalsByTemplate = new Map();
            const byWoredaTemplate = new Map();
            groupedRows.forEach((row) => {
                const tId = Number(row.template_id);
                const wId = Number(row.woreda_id);
                const v = Number(row.total || 0);
                totalsByTemplate.set(tId, Number(totalsByTemplate.get(tId) || 0) + v);
                byWoredaTemplate.set(`${wId}:${tId}`, v);
            });

            const allWoredaChartContributions = {};
            const allWoredaChartSeries = {};
            const parentChartKeys = new Set();
            const standaloneChartKeys = new Set();
            (overallStats.dynamicCharts || []).forEach((chart) => {
                const scopedKey = getChartScopedKey(chart);
                const tId = Number(chart.templateId || 0);
                const denominator = Number(totalsByTemplate.get(tId) || 0);
                const isParentGroupedChart = String(chart.id || '').includes('_group_');
                if (isParentGroupedChart) parentChartKeys.add(scopedKey);
                if (!isParentGroupedChart && isStandaloneNumericAggregateChart(chart)) {
                    standaloneChartKeys.add(scopedKey);
                }
                const items = effectiveWoredas.map((w) => {
                    const numerator = Number(byWoredaTemplate.get(`${Number(w.id)}:${tId}`) || 0);
                    const percent = denominator > 0 ? (numerator / denominator) * 100 : 0;
                    return {
                        woredaId: Number(w.id),
                        woredaName: w.name,
                        percent: Math.max(0, Number(percent.toFixed(2))),
                        // In fast grouped mode numerator is row-count by template+woreda.
                        // Avoid showing it as child-total for parent grouped charts.
                        childTotals: (!isParentGroupedChart && numerator > 0)
                            ? [{ childName: 'Total', total: numerator }]
                            : [],
                    };
                }).sort((a, b) => b.percent - a.percent);
                allWoredaChartContributions[scopedKey] = items;

                if (chart.type === 'bar' && isStandaloneNumericAggregateChart(chart)) {
                    allWoredaChartSeries[scopedKey] = effectiveWoredas
                        .map((w) => ({
                            woredaId: Number(w.id),
                            woredaName: w.name,
                            value: Number(byWoredaTemplate.get(`${Number(w.id)}:${tId}`) || 0),
                        }))
                        .filter((x) => x.value > 0)
                        .sort((a, b) => b.value - a.value);
                }
            });

            // Enrich parent charts with accurate per-woreda child totals using cached per-woreda chart payloads.
            if (parentChartKeys.size > 0 || standaloneChartKeys.size > 0) {
                const parentTotalsByChartAndWoreda = new Map();
                const standaloneTotalsByChartAndWoreda = new Map();
                const woredaChartPayloads = await runWithConcurrency(
                    effectiveWoredas,
                    3,
                    async (woreda) => {
                        const payload = await getOrBuildDynamicChartsPayload(
                            { ...filters, woredaId: Number(woreda.id), chartsOnly: true },
                            scope,
                            role,
                            sharedTemplates
                        );
                        return {
                            woredaId: Number(woreda.id),
                            charts: getDynamicCharts(payload),
                        };
                    }
                );

                woredaChartPayloads.forEach(({ woredaId, charts }) => {
                    charts.forEach((chart) => {
                        const chartKey = getChartScopedKey(chart);
                        if (parentChartKeys.has(chartKey)) {
                            const childTotals = (Array.isArray(chart.data) ? chart.data : [])
                                .map((point) => ({
                                    childName: point.name,
                                    total: Number(typeof point.total === 'number' ? point.total : (point.value || 0)),
                                }))
                                .filter((row) => row.total > 0)
                                .sort((a, b) => b.total - a.total)
                                .slice(0, 4);
                            parentTotalsByChartAndWoreda.set(`${chartKey}::${woredaId}`, childTotals);
                        }
                        if (standaloneChartKeys.has(chartKey)) {
                            standaloneTotalsByChartAndWoreda.set(`${chartKey}::${woredaId}`, Number(getAggregateValue(chart) || 0));
                        }
                    });
                });

                Object.keys(allWoredaChartContributions).forEach((chartKey) => {
                    const chartMeta = (overallStats.dynamicCharts || []).find((c) => getChartScopedKey(c) === chartKey);
                    const isStandalone = !!(chartMeta && standaloneChartKeys.has(chartKey));
                    const denom = isStandalone ? Number(getAggregateValue(chartMeta) || 0) : 0;
                    allWoredaChartContributions[chartKey] = (allWoredaChartContributions[chartKey] || []).map((item) => {
                        const key = `${chartKey}::${item.woredaId}`;
                        if (isStandalone) {
                            const total = Number(standaloneTotalsByChartAndWoreda.get(key) || 0);
                            const percent = denom > 0 ? (total / denom) * 100 : 0;
                            return {
                                ...item,
                                percent: Math.max(0, Number(percent.toFixed(2))),
                                childTotals: total > 0 ? [{ childName: 'Total', total }] : [],
                            };
                        }
                        const childTotals = parentTotalsByChartAndWoreda.get(key) || item.childTotals || [];
                        return { ...item, childTotals };
                    }).sort((a, b) => b.percent - a.percent);
                    if (isStandalone) {
                        allWoredaChartSeries[chartKey] = (allWoredaChartContributions[chartKey] || [])
                            .map((item) => ({
                                woredaId: item.woredaId,
                                woredaName: item.woredaName,
                                value: Number(item.childTotals?.[0]?.total || 0),
                            }))
                            .filter((x) => x.value > 0)
                            .sort((a, b) => b.value - a.value);
                    }
                });
            }

            const payload = { allWoredaChartContributions, allWoredaChartSeries };
            woredaContribCache.set(cacheKey, { timestamp: Date.now(), data: payload });
            res.status(200).json({ success: true, data: payload, cached: false });
            // eslint-disable-next-line no-console
            console.info('[stats:woreda-contrib]', {
                durationMs: Date.now() - startedAt,
                cached: false,
                groupId: selectedGroupId || null,
                templateId: null,
                woredas: effectiveWoredas.length,
                templates: sharedTemplates ? sharedTemplates.length : 0,
                mode: 'single-pass-template-woreda-grouped+charts-cache',
            });
            return;
        }

        const allWoredaStats = await runWithConcurrency(
            effectiveWoredas,
            WOREDA_STATS_CONCURRENCY,
            async (woreda) => {
                const woredaStats = await getOrBuildDynamicChartsPayload(
                    { ...filters, woredaId: Number(woreda.id) },
                    scope,
                    role,
                    sharedTemplates
                );
                return {
                    woredaId: Number(woreda.id),
                    woredaName: woreda.name,
                    stats: woredaStats,
                };
            }
        );

        // If requested scope covers every visible woreda, derive denominator from the combined woreda stats
        // and skip an extra expensive overall group build.
        const requestedAllVisible = requestedIds.length === 0
            || effectiveWoredas.length === allVisibleWoredas.length;
        const overallStats = requestedAllVisible
            ? {
                dynamicCharts: Object.values(
                    allWoredaStats.reduce((acc, item) => {
                        const charts = getDynamicCharts(item.stats);
                        charts.forEach((chart) => {
                            const key = getChartScopedKey(chart);
                            if (!acc[key]) {
                                acc[key] = { ...chart, data: Array.isArray(chart.data) ? [...chart.data] : [] };
                                return;
                            }
                            const existing = acc[key];
                            if (chart.type === 'progress') {
                                const byName = new Map((existing.data || []).map((p) => [p.name, Number(p.count || 0)]));
                                (chart.data || []).forEach((p) => {
                                    byName.set(p.name, Number(byName.get(p.name) || 0) + Number(p.count || 0));
                                });
                                existing.data = Array.from(byName.entries()).map(([name, count]) => ({ name, count }));
                            } else {
                                const byName = new Map((existing.data || []).map((p) => [p.name, { ...p, value: Number(p.value || 0), total: Number(p.total || p.value || 0) }]));
                                (chart.data || []).forEach((p) => {
                                    const prev = byName.get(p.name);
                                    const addValue = Number(p.value || 0);
                                    const addTotal = Number(typeof p.total === 'number' ? p.total : (p.value || 0));
                                    if (!prev) {
                                        byName.set(p.name, { ...p, value: addValue, total: addTotal });
                                    } else {
                                        byName.set(p.name, {
                                            ...prev,
                                            value: Number(prev.value || 0) + addValue,
                                            total: Number(prev.total || prev.value || 0) + addTotal,
                                        });
                                    }
                                });
                                existing.data = Array.from(byName.values());
                            }
                        });
                        return acc;
                    }, {})
                ),
            }
            : await getOrBuildDynamicChartsPayload(filters, scope, role, sharedTemplates);

        const payload = {
            allWoredaChartContributions: buildAllWoredaChartContributions(overallStats, allWoredaStats),
            allWoredaChartSeries: buildAllWoredaChartSeries(overallStats, allWoredaStats),
        };
        woredaContribCache.set(cacheKey, { timestamp: Date.now(), data: payload });

        res.status(200).json({
            success: true,
            data: payload,
            cached: false,
        });
        // Lightweight timing signal to measure optimization impact.
        // eslint-disable-next-line no-console
        console.info('[stats:woreda-contrib]', {
            durationMs: Date.now() - startedAt,
            cached: false,
            groupId: selectedGroupId || null,
            templateId: selectedTemplateId || null,
            woredas: effectiveWoredas.length,
            templates: sharedTemplates ? sharedTemplates.length : (selectedTemplateId ? 1 : 0),
        });
    } catch (error) {
        next(error);
    }
};

export const createRegistration = async (req, res, next) => {
    try {
        assertCanMutateData(req);
        const result = await Registration.create(req.body, req.user);

        // Check if it's a duplicate
        if (result.isDuplicate) {
            return res.status(200).json({
                success: true,
                isDuplicate: true,
                message: result.reason || 'This registration already exists in the database',
                reason: result.reason,
                existingId: result.existingId,
            });
        }

        const registration = await Registration.findById(result, req.user.id);
        invalidateStatisticsCaches();

        await ActivityLog.create({
            userId: req.user.id,
            action: 'CREATE_REGISTRATION',
            resourceType: 'registration',
            resourceId: registration.id,
            resourceName: registration.fullName,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(201).json({
            success: true,
            message: 'Registration created successfully',
            data: registration,
        });
    } catch (error) {
        next(error);
    }
};

export const getRegistrations = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        const result = await Registration.getAll(req.query, scope);

        res.status(200).json({
            success: true,
            ...result,
        });
    } catch (error) {
        next(error);
    }
};

export const getRegistration = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        const registration = await Registration.findById(req.params.id, scope);

        if (!registration) {
            throw new AppError('Registration not found', 404);
        }

        res.status(200).json({
            success: true,
            data: registration,
        });
    } catch (error) {
        next(error);
    }
};

export const updateRegistration = async (req, res, next) => {
    try {
        assertCanMutateData(req);
        const scope = getScopeFilter(req.user);
        const updated = await Registration.update(req.params.id, req.body, scope, req.user);

        if (!updated) {
            throw new AppError('Registration not found or no changes made', 404);
        }

        const registration = await Registration.findById(req.params.id, scope);
        invalidateStatisticsCaches();

        res.status(200).json({
            success: true,
            message: 'Registration updated successfully',
            data: registration,
        });
    } catch (error) {
        next(error);
    }
};

export const deleteRegistration = async (req, res, next) => {
    try {
        assertCanMutateData(req);
        const scope = getScopeFilter(req.user);
        // Fetch name before deleting for accurate audit trail
        const existingRegistration = await Registration.findById(req.params.id, scope);
        const fullName = existingRegistration?.fullName || 'Unknown';

        const deleted = await Registration.delete(req.params.id, scope, req.user.role);

        if (!deleted) {
            throw new AppError('Registration not found', 404);
        }

        invalidateStatisticsCaches();

        await ActivityLog.create({
            userId: req.user.id,
            action: 'DELETE_REGISTRATION',
            resourceType: 'registration',
            resourceId: req.params.id,
            resourceName: fullName,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({
            success: true,
            message: 'Registration deleted successfully',
        });
    } catch (error) {
        next(error);
    }
};

export const bulkDeleteRegistrations = async (req, res, next) => {
    try {
        assertCanMutateData(req);
        const { ids } = req.body;

        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            throw new AppError('Please provide an array of IDs to delete', 400);
        }

        const scope = getScopeFilter(req.user);
        const deletedCount = await Registration.deleteMany(ids, scope, req.user.role);
        if (deletedCount > 0) invalidateStatisticsCaches();

        res.status(200).json({
            success: true,
            message: `${deletedCount} registrations deleted successfully`,
            count: deletedCount,
        });
    } catch (error) {
        next(error);
    }
};

export const exportRegistrations = async (req, res, next) => {
    try {
        const { ExcelService } = await import('../services/excelService.js');
        const templateId = req.query.templateId ? Number(req.query.templateId) : null;
        const groupId = req.query.groupId ? Number(req.query.groupId) : null;
        if (!templateId && !groupId) {
            throw new AppError('templateId or groupId is required for export', 400);
        }

        const filters = {
            ...req.query,
            page: 1,
            limit: 10000, // Large limit for export
            search: req.query.search || '',
        };

        const scope = getScopeFilter(req.user);
        const xlsx = await import('xlsx');
        const xlsxLib = xlsx.default || xlsx;
        let workbook;
        if (templateId) {
            const result = await Registration.getAll({ ...filters, templateId }, scope);
            const templateFields = await FormTemplate.getFieldsConfig(templateId, req.user.id, req.user.role, scope);
            const activeFields = templateFields.filter((f) => f.is_active);
            if (activeFields.length === 0) {
                throw new AppError('No active fields found for selected template', 400);
            }
            const columns = [
                { key: 'woredaName', label: 'Woreda' },
                ...activeFields.map((f) => ({
                    key: snakeToCamel(f.field_name),
                    label: f.field_label,
                })),
            ];
            workbook = ExcelService.generateExport(result.data, columns);
        } else {
            const templates = await FormTemplate.getAll(
                ['superadmin', 'admin'].includes(req.user.role) ? null : req.user.id,
                req.user.role,
                scope,
                { groupId }
            );
            if (!templates.length) {
                throw new AppError('No templates found for selected group', 404);
            }

            workbook = xlsxLib.utils.book_new();
            for (const template of templates) {
                const result = await Registration.getAll({ ...filters, templateId: template.id, groupId }, scope);
                const templateFields = await FormTemplate.getFieldsConfig(template.id, req.user.id, req.user.role, scope);
                const activeFields = templateFields.filter((f) => f.is_active);
                if (activeFields.length === 0) continue;
                const columns = [
                    { key: 'woredaName', label: 'Woreda' },
                    ...activeFields.map((f) => ({
                        key: snakeToCamel(f.field_name),
                        label: f.field_label,
                    })),
                ];
                const exportRows = result.data.map((item) => {
                    const outputRow = {};
                    columns.forEach((col) => {
                        const value = item?.[col.key];
                        outputRow[col.label] = value === null || value === undefined || value === '' ? '-' : value;
                    });
                    return outputRow;
                });
                const worksheet = xlsxLib.utils.json_to_sheet(exportRows.length ? exportRows : [{}]);
                const sheetName = String(template.template_name || `Template_${template.id}`).slice(0, 31);
                xlsxLib.utils.book_append_sheet(workbook, worksheet, sheetName);
            }
            if (!workbook.SheetNames.length) {
                throw new AppError('No active fields found for templates in selected group', 400);
            }
        }

        // Set headers for file download
        res.setHeader(
            'Content-Type',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
            'Content-Disposition',
            `attachment; filename=registrations_${Date.now()}.xlsx`
        );

        // Write to response
        const buffer = xlsxLib.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

// Helper for snake_case to camelCase (matching Registration model)
const snakeToCamel = (str) => str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
const toLabel = (key) => String(key || '')
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b\w/g, (c) => c.toUpperCase());

const getNestedFieldMeta = (field) => {
    const rawLabel = String(field?.field_label || '').trim();
    if (field?.field_type !== 'number') return null;
    // Treat as nested only when delimiter has surrounding spaces: "Parent - Child".
    if (!/\s[-–—]\s/.test(rawLabel)) return null;
    const parts = rawLabel.split(/\s*[-–—]\s*/);
    if (parts.length < 2) return null;
    const [parentRaw, ...childParts] = parts;
    const parent = String(parentRaw || '').trim();
    const child = childParts.join(' - ').trim();
    if (!parent || !child) return null;
    return { parent, child };
};

const buildNestedParentCounts = (fields = []) => {
    const counts = new Map();
    (fields || []).forEach((field) => {
        const meta = getNestedFieldMeta(field);
        if (!meta) return;
        counts.set(meta.parent, (counts.get(meta.parent) || 0) + 1);
    });
    return counts;
};

const buildExportColumns = (activeFields = []) => {
    const columns = [];
    const nestedParentCounts = buildNestedParentCounts(activeFields);

    activeFields.forEach((field) => {
        const key = snakeToCamel(field.field_name);
        const nestedCandidate = getNestedFieldMeta(field);
        const nested = nestedCandidate && (nestedParentCounts.get(nestedCandidate.parent) || 0) >= 2
            ? nestedCandidate
            : null;
        if (!nested) {
            columns.push({
                key,
                label: field.field_label || toLabel(key),
                parent: null,
                child: field.field_label || toLabel(key),
            });
            return;
        }

        columns.push({
            key,
            label: nested.parent,
            parent: nested.parent,
            child: nested.child,
        });
    });

    // Preserve the original template field order exactly as configured.
    return columns;
};

const estimatePdfColumnWidth = (column) => {
    const label = String(column?.child || column?.label || '').trim();
    const chars = label.length;
    return Math.min(220, Math.max(80, 40 + chars * 6));
};

const buildPdfColumnPages = (columns = [], maxPrintableWidth = 700) => {
    if (!Array.isArray(columns) || columns.length === 0) return [];
    const hasNested = columns.some((c) => !!c.parent);
    const standaloneOnly = !hasNested;

    // Rule: if a template has only standalone columns, paginate in fixed chunks of 8 columns.
    if (standaloneOnly) {
        const standaloneChunkSize = 8;
        const pages = [];
        for (let i = 0; i < columns.length; i += standaloneChunkSize) {
            pages.push(columns.slice(i, i + standaloneChunkSize));
        }
        return pages;
    }

    const pages = [];
    let currentPage = [];
    let currentWidth = 0;
    let standaloneCount = 0;
    const columnSpacing = 5;
    const minGroupedWidth = 80;
    const maxStandalonePerPage = 4;

    const blocks = [];
    let idx = 0;
    while (idx < columns.length) {
        const col = columns[idx];
        if (col.parent) {
            const group = [col];
            let j = idx + 1;
            while (j < columns.length && columns[j].parent === col.parent) {
                group.push(columns[j]);
                j += 1;
            }
            blocks.push({ columns: group, isolated: false, isStandalone: false, nestedCount: group.length });
            idx = j;
            continue;
        }
        blocks.push({ columns: [col], isolated: false, isStandalone: true, nestedCount: 0 });
        idx += 1;
    }

    blocks.forEach((block) => {
        const blockWidth = block.columns.reduce((sum, c) => sum + estimatePdfColumnWidth(c), 0)
            + Math.max(0, block.columns.length - 1) * columnSpacing;
        const projectedWidth = currentWidth + (currentPage.length > 0 ? columnSpacing : 0) + blockWidth;
        const pageAllStandalone = currentPage.length > 0 && currentPage.every((b) => b.isStandalone);
        const keepStandaloneTogether = pageAllStandalone && block.isStandalone && standaloneCount >= 3;

        // Rule: if a page already has 4 standalone columns, paginate only when the next block is standalone.
        // If the next block is a small nested group (<3 children), keep it with the current page.
        if (
            currentPage.length > 0
            && block.isStandalone
            && standaloneCount >= maxStandalonePerPage
            && !keepStandaloneTogether
        ) {
            pages.push(currentPage);
            currentPage = [block];
            currentWidth = blockWidth;
            standaloneCount = 1;
            return;
        }

        if (currentPage.length > 0 && projectedWidth > maxPrintableWidth) {
            // Try to keep the incoming block on the same page by shrinking grouped columns first.
            const candidateBlocks = [...currentPage, block];
            const candidateColumns = candidateBlocks.flatMap((b) => b.columns);
            const overflow = projectedWidth - maxPrintableWidth;
            const shrinkable = candidateColumns.reduce((sum, col) => {
                if (!col.parent) return sum;
                const est = estimatePdfColumnWidth(col);
                return sum + Math.max(0, est - minGroupedWidth);
            }, 0);

            if (overflow > shrinkable && !keepStandaloneTogether) {
                pages.push(currentPage);
                currentPage = [block];
                currentWidth = blockWidth;
                standaloneCount = block.isStandalone ? 1 : 0;
                return;
            }
        }

        currentPage.push(block);
        currentWidth = currentPage.length === 1 ? blockWidth : projectedWidth;
        if (block.isStandalone) {
            standaloneCount += 1;
        }
    });

    if (currentPage.length > 0) pages.push(currentPage);
    return pages.map((page) => page.flatMap((b) => b.columns));
};

const parseFieldNumberConfig = (raw) => {
    if (!raw) return {};
    if (typeof raw === 'string') {
        try {
            return JSON.parse(raw);
        } catch (_error) {
            return {};
        }
    }
    return typeof raw === 'object' ? raw : {};
};

const toNumeric = (value) => {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    const normalized = String(value)
        .replace(/[,\s]/g, '')
        .trim();
    if (!normalized) return null;
    const numericMatch = normalized.match(/-?\d+(\.\d+)?/);
    if (!numericMatch) return null;
    const parsed = Number(numericMatch[0]);
    return Number.isFinite(parsed) ? parsed : null;
};

const formatNumeric = (value) => {
    const rounded = Math.round(value * 100) / 100;
    return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
};

const getRowFieldValue = (row, fieldName) => {
    if (!row || !fieldName) return null;
    const camel = snakeToCamel(fieldName);
    if (row[camel] !== undefined && row[camel] !== null && row[camel] !== '') return row[camel];
    if (row[fieldName] !== undefined && row[fieldName] !== null && row[fieldName] !== '') return row[fieldName];
    return null;
};

const buildNumericSummaryTable = (activeFields = [], rows = []) => {
    const numericFields = activeFields.filter((f) => f?.field_type === 'number');
    if (numericFields.length === 0) return { columns: [], data: [] };

    const columns = [{ key: 'metric', label: 'Metric', parent: null, child: 'Metric' }];
    const nestedParentCounts = buildNestedParentCounts(numericFields);
    const fieldStats = [];
    let includeAvgRow = false;
    let includeTotalRow = false;

    numericFields.forEach((field) => {
        const key = snakeToCamel(field.field_name);
        const values = rows
            .map((row) => toNumeric(getRowFieldValue(row, field.field_name)))
            .filter((value) => value !== null);
        const total = values.length > 0 ? values.reduce((sum, current) => sum + current, 0) : null;
        const avg = values.length > 0 ? total / values.length : null;
        const mode = field.statistics_mode || 'avg';
        const nestedCandidate = getNestedFieldMeta(field);
        const nested = nestedCandidate && (nestedParentCounts.get(nestedCandidate.parent) || 0) >= 2
            ? nestedCandidate
            : null;
        const label = String(field.field_label || toLabel(key));
        const suffix = String(parseFieldNumberConfig(field.number_config)?.suffix || '').trim();
        const unit = suffix ? ` ${suffix}` : '';

        columns.push({
            key,
            label,
            parent: nested?.parent || null,
            child: nested?.child || label,
        });

        if (mode === 'avg' || mode === 'both') includeAvgRow = true;
        if (mode === 'sum' || mode === 'both') includeTotalRow = true;

        fieldStats.push({ key, mode, avg, total, unit });
    });

    const data = [];
    if (includeAvgRow) {
        const avgRow = { metric: 'Average' };
        fieldStats.forEach((field) => {
            avgRow[field.key] = (field.mode === 'avg' || field.mode === 'both') && field.avg !== null
                ? `${formatNumeric(field.avg)}${field.unit}`
                : '-';
        });
        data.push(avgRow);
    }
    if (includeTotalRow) {
        const totalRow = { metric: 'Total' };
        fieldStats.forEach((field) => {
            totalRow[field.key] = (field.mode === 'sum' || field.mode === 'both') && field.total !== null
                ? `${formatNumeric(field.total)}${field.unit}`
                : '-';
        });
        data.push(totalRow);
    }

    return { columns, data };
};

const buildNumericSummaryColumnPages = (columns = [], maxDataColumns = 12) => {
    if (!Array.isArray(columns) || columns.length <= 1) return [];

    const metricColumn = columns.find((c) => c.key === 'metric') || columns[0];
    const dataColumns = columns.filter((c) => c.key !== metricColumn.key);
    if (dataColumns.length === 0) return [[metricColumn]];

    const blocks = [];
    let idx = 0;
    while (idx < dataColumns.length) {
        const col = dataColumns[idx];
        if (col.parent) {
            const group = [col];
            let j = idx + 1;
            while (j < dataColumns.length && dataColumns[j].parent === col.parent) {
                group.push(dataColumns[j]);
                j += 1;
            }
            blocks.push({ parent: col.parent, columns: group });
            idx = j;
        } else {
            blocks.push({ parent: null, columns: [col] });
            idx += 1;
        }
    }

    const pages = [];
    let current = [];
    let currentCount = 0;

    blocks.forEach((block) => {
        const size = block.columns.length;
        if (current.length > 0 && currentCount + size > maxDataColumns) {
            pages.push([metricColumn, ...current.flatMap((b) => b.columns)]);
            current = [block];
            currentCount = size;
            return;
        }
        current.push(block);
        currentCount += size;
    });

    if (current.length > 0) {
        pages.push([metricColumn, ...current.flatMap((b) => b.columns)]);
    }

    return pages;
};

export const exportRegistrationsPdf = async (req, res, next) => {
    try {
        const registrationId = req.query.registrationId ? Number(req.query.registrationId) : null;
        let templateId = req.query.templateId ? Number(req.query.templateId) : null;
        const groupId = req.query.groupId ? Number(req.query.groupId) : null;
        if (registrationId && (!Number.isFinite(registrationId) || registrationId <= 0)) {
            throw new AppError('registrationId must be a positive number', 400);
        }
        if (templateId && (!Number.isFinite(templateId) || templateId <= 0)) {
            throw new AppError('templateId must be a positive number', 400);
        }
        if (groupId && (!Number.isFinite(groupId) || groupId <= 0)) {
            throw new AppError('groupId must be a positive number', 400);
        }
        if (!templateId && !registrationId && !groupId) {
            throw new AppError('templateId, groupId, or registrationId is required for export', 400);
        }
        const filters = {
            ...req.query,
            page: 1,
            limit: 10000,
            search: req.query.search || '',
        };
        // Fetch data fully populated with custom fields (camelCased)
        const scope = getScopeFilter(req.user);
        let exportSections = [];
        if (registrationId) {
            const single = await Registration.findById(registrationId, scope);
            if (!single) {
                throw new AppError('Registration not found', 404);
            }
            templateId = Number(single.templateId);
            if (!templateId) {
                throw new AppError('Selected registration does not have a template', 400);
            }
            exportSections = [{ templateId, data: [single] }];
        } else if (templateId) {
            const result = await Registration.getAll(filters, scope);
            exportSections = [{ templateId, data: result.data }];
        } else {
            const templates = await FormTemplate.getAll(
                ['superadmin', 'admin'].includes(req.user.role) ? null : req.user.id,
                req.user.role,
                scope,
                { groupId }
            );
            if (!templates.length) {
                throw new AppError('No templates found for selected group', 404);
            }
            for (const tmpl of templates) {
                const sectionData = await Registration.getAll({ ...filters, templateId: tmpl.id, groupId }, scope);
                exportSections.push({ templateId: Number(tmpl.id), data: sectionData.data || [] });
            }
        }

        const [zone, woreda, department] = await Promise.all([
            req.user.zone_id ? Organization.getZoneById(req.user.zone_id) : Promise.resolve(null),
            req.user.woreda_id ? Organization.getWoredaById(req.user.woreda_id) : Promise.resolve(null),
            req.user.department_id ? Organization.getDepartmentById(req.user.department_id) : Promise.resolve(null),
        ]);

        const tablesForAllTemplates = [];
        for (const section of exportSections) {
            const sectionTemplateId = Number(section.templateId);
            if (!sectionTemplateId) continue;
            const templateFields = await FormTemplate.getFieldsConfig(sectionTemplateId, req.user.id, req.user.role, scope);
            const activeFields = templateFields.filter((f) => f.is_active);
            if (activeFields.length === 0) continue;
            const templateInfo = await FormTemplate.getById(sectionTemplateId, req.user.id, req.user.role, scope);
            const templateName =
                section?.data?.[0]?.templateName ||
                templateInfo?.template_name ||
                `Template ${sectionTemplateId}`;

            let title = 'Registrations Report';
            let headerLines = [{ text: `${templateName}`, size: 12, font: 'Helvetica-Bold', color: '#1f2937' }];
            if (req.user.role === 'zone_admin') {
                title = zone?.name || 'Zone Report';
                headerLines = [
                    { text: `Department: ${department?.name || 'N/A'}`, size: 12, font: 'Helvetica-Bold', color: '#1f2937' },
                    { text: `${templateName}`, size: 11, font: 'Helvetica', color: '#4b5563' },
                ];
            } else if (req.user.role === 'woreda_admin') {
                title = zone?.name || 'Woreda Report';
                headerLines = [
                    { text: `Woreda: ${woreda?.name || 'N/A'}`, size: 12, font: 'Helvetica-Bold', color: '#1f2937' },
                    { text: `${templateName}`, size: 11, font: 'Helvetica', color: '#4b5563' },
                ];
            }

            // fixedWidth:true pins the woreda column at width:90 on every page, preventing fitHeadersToPage
            // from shrinking it proportionally (which caused word-wrap and row height stretching)
            const woredaColumn = { key: 'woredaName', label: 'Woreda', parent: null, child: 'Woreda', width: 90, fixedWidth: true };
            const dynamicColumns = buildExportColumns(activeFields);
            const rawColumnPages = buildPdfColumnPages(dynamicColumns);
            // Pin woreda column to the front of every paginated page so it shows on all pages
            const columnPages = rawColumnPages.length > 0
                ? rawColumnPages.map((page) => [woredaColumn, ...page])
                : [[woredaColumn]];
            const numericSummaryTable = buildNumericSummaryTable(activeFields, section.data || []);

            const templateTablesPayload = columnPages.map((pageColumns, pageIndex) => {
                const orderedKeys = pageColumns.map((c) => c.key);
                const hasGroupedInPage = pageColumns.some((c) => c.parent);
                const headers = pageColumns.map((c) => ({
                    label: c.parent ? c.child : (hasGroupedInPage ? '' : (c.label || toLabel(c.key))),
                    topLabel: c.label || toLabel(c.key),
                    property: c.key,
                    parent: c.parent || null,
                    width: estimatePdfColumnWidth(c),
                }));
                const cleanData = (section.data || []).map((item) => {
                    const row = {};
                    orderedKeys.forEach((key) => {
                        const val = item?.[key];
                        if (key === 'woredaName' && val !== null && val !== undefined && val !== '') {
                            const words = String(val).split(/\s+/);
                            const twoWord = words.length >= 2 ? `${words.slice(0, 2).join(' ')}\u2026` : String(val);
                            // Hard-clip to 14 chars so the value never wraps and stretches the row height
                            row[key] = twoWord.length > 14 ? `${twoWord.slice(0, 13)}\u2026` : twoWord;
                        } else {
                            row[key] = val === null || val === undefined || val === '' ? '-' : String(val);
                        }
                    });
                    return row;
                });
                const groupedParents = Array.from(new Set(pageColumns.map((c) => c.parent).filter(Boolean)));
                const sectionLine = groupedParents.length === 1
                    ? [{ text: `Section: ${groupedParents[0]}`, size: 10, font: 'Helvetica', color: '#6b7280' }]
                    : [];
                return {
                    title: pageIndex === 0 ? title : `${title} (continued ${pageIndex + 1}/${columnPages.length})`,
                    headerLines: pageIndex === 0 ? headerLines : [...headerLines, ...sectionLine],
                    headers,
                    data: cleanData,
                };
            });

            tablesForAllTemplates.push(...templateTablesPayload);
            if (numericSummaryTable.data.length > 0 && numericSummaryTable.columns.length > 1) {
                const summaryPages = buildNumericSummaryColumnPages(numericSummaryTable.columns, 12);
                summaryPages.forEach((summaryColumns, summaryIndex) => {
                    const summaryData = numericSummaryTable.data.map((row) => {
                        const next = {};
                        summaryColumns.forEach((col) => {
                            next[col.key] = row[col.key] ?? '-';
                        });
                        return next;
                    });
                    tablesForAllTemplates.push({
                        title: summaryPages.length > 1
                            ? `Numeric Summary (${summaryIndex + 1}/${summaryPages.length})`
                            : 'Numeric Summary',
                        centerTable: true,
                        headerLines: [{ text: `${templateName}`, size: 11, font: 'Helvetica-Bold', color: '#1f2937' }],
                        headers: (() => {
                            const summaryHasGrouped = summaryColumns.some((col) => !!col.parent);
                            return summaryColumns.map((col) => ({
                                label: col.parent ? col.child : (summaryHasGrouped ? '' : (col.label || toLabel(col.key))),
                                topLabel: col.label || toLabel(col.key),
                                property: col.key,
                                parent: col.parent || null,
                                width: col.key === 'metric' ? 180 : Math.max(90, estimatePdfColumnWidth(col)),
                            }));
                        })(),
                        data: summaryData,
                    });
                });
            }
        }

        if (!tablesForAllTemplates.length) {
            throw new AppError('No exportable records found for selected filter', 404);
        }

        const buffer = await PdfService.generateTableReport({ tables: tablesForAllTemplates });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=registrations_${Date.now()}.pdf`);
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

export const shareRegistration = async (req, res, next) => {
    try {
        if (req.user.role !== 'woreda_admin') {
            throw new AppError('Only woreda admin can share registration data', 403);
        }

        const { targetDepartmentId } = req.body;
        if (!targetDepartmentId) {
            throw new AppError('targetDepartmentId is required', 400);
        }

        const scope = getScopeFilter(req.user);
        const registration = await Registration.findById(req.params.id, scope);
        if (!registration) {
            throw new AppError('Registration not found or access denied', 404);
        }

        await Registration.shareToDepartment(req.params.id, {
            sharedBy: req.user.id,
            targetZoneId: req.user.zone_id,
            targetDepartmentId,
        });

        await ActivityLog.create({
            userId: req.user.id,
            action: 'SHARE_REGISTRATION',
            resourceType: 'registration',
            resourceId: req.params.id,
            resourceName: registration.fullName || 'Registration',
            details: { targetDepartmentId },
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({
            success: true,
            message: 'Registration shared successfully',
        });
    } catch (error) {
        next(error);
    }
};
