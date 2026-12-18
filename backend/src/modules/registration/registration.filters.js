import { query } from '../../config/database.js';

const paginationKeys = [
    'page',
    'limit',
    'search',
    'sortBy',
    'groupId',
    'templateId',
    'auditStatus',
    'woredaId',
    'departmentId',
    'startDate',
    'endDate',
    'order',
    'createdBy',
    // Export/UI-only query metadata; not dynamic field filters.
    'groupName',
    'templateName',
    'woredaName',
];
const MAX_DYNAMIC_FILTERS = 10;

const snakeToCamelKey = (key) => key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const camelToSnakeKey = (key) => key.replace(/([A-Z])/g, '_$1').toLowerCase();

const failBadRequest = (message) => {
    const err = new Error(message);
    err.statusCode = 400;
    err.code = 'INVALID_FILTERS';
    throw err;
};

export const buildRegistrationQueryFilters = async ({ filters = {}, templateId = '' } = {}) => {
    const activeFilterEntries = Object.entries(filters).filter(([key, value]) => {
        if (paginationKeys.includes(key)) return false;
        if (!value) return false;
        return /^[a-zA-Z0-9_]+$/.test(key);
    });

    if (activeFilterEntries.length > MAX_DYNAMIC_FILTERS) {
        failBadRequest(`Too many filters. Maximum allowed is ${MAX_DYNAMIC_FILTERS}`);
    }

    let allowedFilterKeys = null;
    if (templateId && templateId !== 'all') {
        const templateFieldRows = await query(
            `SELECT f.field_name
             FROM template_field_config tfc
             INNER JOIN form_fields f ON f.id = tfc.field_id
             WHERE tfc.template_id = ? AND tfc.is_active = TRUE`,
            [templateId]
        );
        allowedFilterKeys = new Set(
            (templateFieldRows || []).flatMap((row) => {
                const snake = String(row.field_name || '').trim();
                if (!snake) return [];
                return [snake, snakeToCamelKey(snake)];
            })
        );
    }

    const queryFilters = [];
    for (const [key, value] of activeFilterEntries) {
        if (allowedFilterKeys && !allowedFilterKeys.has(key)) {
            failBadRequest(`Invalid filter key: ${key}`);
        }

        if (!allowedFilterKeys) {
            failBadRequest('Dynamic filters require a specific templateId');
        }

        const snakeKey = key.includes('_') ? key : camelToSnakeKey(key);
        const camelKey = snakeToCamelKey(snakeKey);
        queryFilters.push({
            key: snakeKey,
            camelKey,
            value,
        });
    }

    return queryFilters;
};
