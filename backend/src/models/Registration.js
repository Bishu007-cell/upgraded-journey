import { getConnection, query } from '../config/database.js';
import { config } from '../config/env.js';
import logger from '../utils/logger.js';
import { buildRegistrationQueryFilters } from '../modules/registration/registration.filters.js';

// Helper to convert camelCase to snake_case and separate custom fields
const toSnakeCase = (obj) => {
    // Keep only structural fields in dedicated columns.
    // All form payload values are stored in custom_fields JSON.
    const baseFieldMapping = {
        templateId: 'template_id',
        template_id: 'template_id',
        createdBy: 'created_by',
        created_by: 'created_by',
    };

    const result = {
        baseFields: {},
        customFields: {},
    };

    Object.keys(obj).forEach(key => {
        if (baseFieldMapping[key]) {
            // This is a base field with a dedicated column
            // Convert undefined to null for MySQL
            result.baseFields[baseFieldMapping[key]] = obj[key] === undefined ? null : obj[key];
        } else if (key !== 'templateId' && key !== 'createdBy') {
            // This is a custom field - store in customFields
            result.customFields[key] = obj[key];
        }
    });

    return result;
};

// Helper to convert snake_case to camelCase
const toCamelCase = (obj) => {
    if (!obj) return null;

    // Helper to convert a snake_case string to camelCase
    const snakeToCamel = (str) => {
        return str.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
    };

    // Parse custom_fields JSON if it exists
    let customFields = {};
    if (obj.custom_fields) {
        try {
            const parsedFields = typeof obj.custom_fields === 'string'
                ? JSON.parse(obj.custom_fields)
                : obj.custom_fields;

            // Convert custom field keys to camelCase
            Object.keys(parsedFields).forEach(key => {
                const camelKey = snakeToCamel(key);
                customFields[camelKey] = parsedFields[key];
            });
        } catch (error) {
            logger.error('Error parsing custom_fields JSON:', error);
            customFields = {};
        }
    }

    // Metadata + custom fields (custom-first)
    const result = {
        id: obj.id,
        templateId: obj.template_id,
        templateName: obj.template_name,
        createdBy: obj.created_by,
        createdAt: obj.created_at,
        updatedAt: obj.updated_at,
        auditStatus: obj.audit_status,
        auditedBy: obj.audited_by,
        auditedAt: obj.audited_at,
        auditReason: obj.audit_reason,
        woredaId: obj.woreda_id,
        woredaName: obj.woreda_name,
        // Merge custom fields
        ...customFields,
    };

    return result;
};

const snakeToCamel = (str = '') => str.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

const isPostgresProvider = config.db.provider === 'supabase' || config.db.provider === 'postgres';

const normalizeJsonKey = (key = '') => String(key).replace(/[^a-zA-Z0-9_]/g, '');

const getJsonExtractExpr = (column, fieldName) => {
    const safeKey = normalizeJsonKey(fieldName);
    if (isPostgresProvider) {
        return `(${column}::jsonb ->> '${safeKey}')`;
    }
    return `JSON_UNQUOTE(JSON_EXTRACT(${column}, '$.${safeKey}'))`;
};

const getJsonCoalesceExpr = (column, fieldNames = []) => {
    const extracts = fieldNames.map((name) => getJsonExtractExpr(column, name));
    return `COALESCE(${extracts.join(', ')}, '')`;
};

const getCastAsTextExpr = (expr) => {
    if (isPostgresProvider) {
        return `CAST(${expr} AS TEXT)`;
    }
    return `CAST(${expr} AS CHAR)`;
};

const getJsonPathExpr = (fieldName) => {
    const camelName = snakeToCamel(fieldName);
    return getJsonCoalesceExpr('custom_fields', [fieldName, camelName]);
};

const getFieldValueExpr = (fieldName, isSystemField) => {
    if (!isSystemField) {
        return getJsonPathExpr(fieldName);
    }

    return `COALESCE(${fieldName}, ${getJsonPathExpr(fieldName)})`;
};

const parseConfiguredRanges = (numberConfig) => {
    if (!numberConfig) return [];
    let parsed = numberConfig;
    if (typeof numberConfig === 'string') {
        try {
            parsed = JSON.parse(numberConfig);
        } catch (_error) {
            return [];
        }
    }
    const ranges = Array.isArray(parsed?.ranges) ? parsed.ranges : [];
    return ranges
        .map((r) => ({ min: Number(r?.min), max: Number(r?.max) }))
        .filter((r) => Number.isFinite(r.min) && Number.isFinite(r.max) && r.min <= r.max)
        .sort((a, b) => a.min - b.min)
        .map((r) => ({ ...r, label: `${r.min}-${r.max}` }));
};

const getRangeBucketQueryParts = (valueExpr, ranges = []) => {
    if (!ranges.length) return null;
    const bucketWhenSql = ranges
        .map((range, idx) => `WHEN ${valueExpr} BETWEEN ${range.min} AND ${range.max} THEN ${idx + 1}`)
        .join(' ');
    const labelWhenSql = ranges
        .map((range) => `WHEN ${valueExpr} BETWEEN ${range.min} AND ${range.max} THEN '${range.label}'`)
        .join(' ');
    return {
        bucketCaseSql: `CASE ${bucketWhenSql} ELSE NULL END`,
        labelCaseSql: `CASE ${labelWhenSql} ELSE NULL END`,
        hasOutOfRange: false,
    };
};

const getCycleStartForFrequency = (frequency, date = new Date()) => {
    const d = new Date(date);
    const normalized = String(frequency || 'MONTHLY').toUpperCase();
    if (normalized === 'WEEKLY') {
        const day = d.getDay();
        const diff = (day + 6) % 7; // monday-based week start
        d.setDate(d.getDate() - diff);
        return d.toISOString().slice(0, 10);
    }
    if (normalized === 'QUARTERLY') {
        const quarterStartMonth = Math.floor(d.getMonth() / 3) * 3;
        return `${d.getFullYear()}-${String(quarterStartMonth + 1).padStart(2, '0')}-01`;
    }
    if (normalized === 'YEARLY') {
        return `${d.getFullYear()}-01-01`;
    }
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};

export class Registration {
    static buildReadScopeClause(scope = {}, alias = 'r') {
        const params = [];

        if (scope?.allowAll) {
            return { clause: '', params };
        }

        if (scope?.role === 'zone_admin') {
            if (!scope.departmentId) {
                return { clause: ' AND 1=0', params };
            }
            return {
                clause: ` AND ${alias}.zone_id = ? AND ${alias}.department_id = ?`,
                params: [scope.zoneId || null, scope.departmentId],
            };
        }

        if (scope?.role === 'admin') {
            if (!scope.zoneId || !scope.departmentId) {
                return { clause: ' AND 1=0', params };
            }
            return {
                clause: ` AND ${alias}.zone_id = ? AND ${alias}.department_id = ?`,
                params: [scope.zoneId, scope.departmentId],
            };
        }

        if (scope?.createdBy) {
            return { clause: ` AND ${alias}.created_by = ?`, params: [scope.createdBy] };
        }

        if (scope?.zoneId) {
            let clause = ` AND ${alias}.zone_id = ?`;
            params.push(scope.zoneId);
            if (scope?.woredaId) {
                clause += ` AND ${alias}.woreda_id = ?`;
                params.push(scope.woredaId);
            }
            if (scope?.departmentId) {
                clause += ` AND ${alias}.department_id = ?`;
                params.push(scope.departmentId);
            }
            return { clause, params };
        }

        return { clause: '', params };
    }

    static async create(data, actor) {
        const actorId = typeof actor === 'object' ? actor?.id : actor;
        const actorZoneId = typeof actor === 'object' ? actor?.zone_id ?? null : null;
        const actorWoredaId = typeof actor === 'object' ? actor?.woreda_id ?? null : null;
        const actorDepartmentId = typeof actor === 'object' ? actor?.department_id ?? null : null;
        logger.info('Registration.create called with data:', data);
        const { baseFields, customFields } = toSnakeCase(data);
        logger.info('Base fields:', baseFields);
        logger.info('Custom fields:', customFields);

        // Extract template_id
        const templateId = baseFields.template_id;
        logger.info('Extracted template_id:', templateId);
        if (!templateId) {
            throw new Error('template_id is required');
        }

        // Check for duplicate registration (email OR full name)
        const duplicateEmail = customFields.email || customFields.Email || null;
        const duplicateFullName =
            customFields.fullName ||
            customFields.full_name ||
            customFields.FullName ||
            null;
        try {
            // Build dynamic duplicate check based on available fields
            let duplicateCheckSql = `
                SELECT
                    id,
                    ${getJsonCoalesceExpr('custom_fields', ['email', 'Email'])} AS duplicate_email,
                    ${getJsonCoalesceExpr('custom_fields', ['fullName', 'full_name', 'FullName'])} AS duplicate_full_name
                FROM registrations
                WHERE
            `;
            const duplicateParams = [];
            const conditions = [];

            if (duplicateEmail) {
                conditions.push(`(
                    LOWER(TRIM(${getJsonCoalesceExpr('custom_fields', ['email'])})) = LOWER(TRIM(?))
                    OR LOWER(TRIM(${getJsonCoalesceExpr('custom_fields', ['Email'])})) = LOWER(TRIM(?))
                )`);
                duplicateParams.push(duplicateEmail, duplicateEmail);
            }
            if (duplicateFullName) {
                conditions.push(`(
                    LOWER(TRIM(${getJsonCoalesceExpr('custom_fields', ['fullName'])})) = LOWER(TRIM(?))
                    OR LOWER(TRIM(${getJsonCoalesceExpr('custom_fields', ['full_name'])})) = LOWER(TRIM(?))
                    OR LOWER(TRIM(${getJsonCoalesceExpr('custom_fields', ['FullName'])})) = LOWER(TRIM(?))
                )`);
                duplicateParams.push(duplicateFullName, duplicateFullName, duplicateFullName);
            }

            if (conditions.length > 0) {
                duplicateCheckSql += conditions.join(' OR ');
                const existing = await query(duplicateCheckSql, duplicateParams);

                if (existing.length > 0) {
                    const duplicate = existing[0];
                    const existingEmail = String(duplicate.duplicate_email || '').trim().toLowerCase();
                    const existingFullName = String(duplicate.duplicate_full_name || '').trim().toLowerCase();
                    const incomingEmail = String(duplicateEmail || '').trim().toLowerCase();
                    const incomingFullName = String(duplicateFullName || '').trim().toLowerCase();
                    let reason = '';
                    if (incomingEmail && incomingFullName && existingEmail === incomingEmail && existingFullName === incomingFullName) {
                        reason = 'Email and full name already exist';
                    } else if (incomingEmail && existingEmail === incomingEmail) {
                        reason = 'Email already exists';
                    } else {
                        reason = 'Full name already exists';
                    }

                    logger.info(`Duplicate registration detected: ${reason} - ${duplicateEmail || duplicateFullName}`);
                    return { isDuplicate: true, existingId: duplicate.id, reason };
                }
            }
        } catch (error) {
            logger.error('Error checking for duplicate:', error);
        }

        // Build SQL for base fields + custom_fields JSON
        const sql = `
            INSERT INTO registrations (template_id, created_by, zone_id, woreda_id, department_id, custom_fields)
            VALUES (?, ?, ?, ?, ?, ?)
        `;

        const values = [
            templateId,
            actorId,
            actorZoneId,
            actorWoredaId,
            actorDepartmentId,
            JSON.stringify(customFields),
        ];

        try {
            const result = await query(sql, values);
            logger.info(`Registration created with template ${templateId}`);
            return result.insertId;
        } catch (error) {
            logger.error('Error creating registration:', error);
            throw error;
        }
    }

    static async getAll(filters = {}, scope = {}) {
        const { page = 1, limit = 10, search = '', sex = '', educationLevel = '', sector = '', templateId = '', auditStatus = '', sortBy = 'date_desc' } = filters;
        const offset = (page - 1) * limit;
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

        let sql = `
            SELECT r.*, ft.template_name, w.name AS woreda_name
            FROM registrations r
            LEFT JOIN form_templates ft ON r.template_id = ft.id
            LEFT JOIN woredas w ON w.id = r.woreda_id
            WHERE 1 = 1
            `;
        const params = [];

        // Filter by user - critical for data isolation
        const readScope = this.buildReadScopeClause(scope, 'r');
        if (readScope.clause) {
            sql += readScope.clause;
            params.push(...readScope.params);
        } else if (filters.createdBy) {
            // If superadmin but specific user requested
            sql += ` AND r.created_by = ?`;
            params.push(filters.createdBy);
        }

        if (search) {
            sql += ` AND (
                ${getJsonCoalesceExpr('r.custom_fields', ['fullName', 'full_name'])} LIKE ?
                OR ${getJsonCoalesceExpr('r.custom_fields', ['email', 'Email'])} LIKE ?
                OR ${getJsonCoalesceExpr('r.custom_fields', ['phoneNumber', 'phone_number'])} LIKE ?
            )`;
            const searchPattern = `%${search}%`;
            params.push(searchPattern, searchPattern, searchPattern);
        }

        const queryFilters = await buildRegistrationQueryFilters({ filters, templateId });

        queryFilters.forEach(({ key, camelKey, value }) => {
            sql += ` AND (
                LOWER(TRIM(${getJsonCoalesceExpr('r.custom_fields', [key])})) = LOWER(TRIM(?))
                OR LOWER(TRIM(${getJsonCoalesceExpr('r.custom_fields', [camelKey])})) = LOWER(TRIM(?))
            )`;
            params.push(value, value);
        });

        if (templateId && templateId !== 'all') {
            sql += ` AND r.template_id = ? `;
            params.push(templateId);
        }
        if (filters.groupId) {
            sql += ` AND ft.group_id = ? `;
            params.push(Number(filters.groupId));
        }
        if (auditStatus && auditStatus !== 'ALL') {
            sql += ` AND r.audit_status = ? `;
            params.push(String(auditStatus).toUpperCase());
        }
        if (filters.woredaId) {
            sql += ` AND r.woreda_id = ? `;
            params.push(Number(filters.woredaId));
        }

        // Date range filter (registration created_at). End date is inclusive.
        if (filters.startDate && filters.endDate) {
            const startAt = toSqlDateTime(filters.startDate);
            const endExclusive = getEndExclusiveDateTime(filters.endDate);
            if (startAt && endExclusive) {
                sql += ` AND r.created_at >= ? AND r.created_at < ?`;
                params.push(startAt, endExclusive);
            }
        } else if (filters.startDate) {
            const startAt = toSqlDateTime(filters.startDate);
            if (startAt) {
                sql += ` AND r.created_at >= ?`;
                params.push(startAt);
            }
        } else if (filters.endDate) {
            const endExclusive = getEndExclusiveDateTime(filters.endDate);
            if (endExclusive) {
                sql += ` AND r.created_at < ?`;
                params.push(endExclusive);
            }
        }

        // Add sorting
        switch (sortBy) {
            case 'date_asc':
                sql += ` ORDER BY r.created_at ASC`;
                break;
            case 'name_asc':
                sql += ` ORDER BY ${getJsonCoalesceExpr('r.custom_fields', ['fullName', 'full_name'])} ASC`;
                break;
            case 'name_desc':
                sql += ` ORDER BY ${getJsonCoalesceExpr('r.custom_fields', ['fullName', 'full_name'])} DESC`;
                break;
            case 'date_desc':
            default:
                sql += ` ORDER BY r.created_at DESC`;
                break;
        }

        // MySQL doesn't support LIMIT/OFFSET as prepared statement parameters
        const limitNum = parseInt(limit);
        const offsetNum = parseInt(offset);
        sql += ` LIMIT ${limitNum} OFFSET ${offsetNum} `;

        try {
            const results = await query(sql, params);
            const camelResults = results.map(toCamelCase);

            // Get total count
            let countSql = `SELECT COUNT(*) as total FROM registrations r WHERE 1 = 1`;
            const countParams = [];

            // Filter by user in count query too
            const countScope = this.buildReadScopeClause(scope, 'r');
            if (countScope.clause) {
                countSql += countScope.clause;
                countParams.push(...countScope.params);
            }

            if (search) {
                countSql += ` AND (
                    ${getJsonCoalesceExpr('r.custom_fields', ['fullName', 'full_name'])} LIKE ?
                    OR ${getJsonCoalesceExpr('r.custom_fields', ['email', 'Email'])} LIKE ?
                    OR ${getJsonCoalesceExpr('r.custom_fields', ['phoneNumber', 'phone_number'])} LIKE ?
                )`;
                const searchPattern = `%${search}%`;
                countParams.push(searchPattern, searchPattern, searchPattern);
            }

            queryFilters.forEach(({ key, camelKey, value }) => {
                countSql += ` AND (
                    LOWER(TRIM(${getJsonCoalesceExpr('r.custom_fields', [key])})) = LOWER(TRIM(?))
                    OR LOWER(TRIM(${getJsonCoalesceExpr('r.custom_fields', [camelKey])})) = LOWER(TRIM(?))
                )`;
                countParams.push(value, value);
            });

            if (templateId && templateId !== 'all') {
                countSql += ` AND r.template_id = ? `;
                countParams.push(templateId);
            }
            if (filters.groupId) {
                countSql += ` AND r.template_id IN (SELECT id FROM form_templates WHERE group_id = ?) `;
                countParams.push(Number(filters.groupId));
            }
            if (auditStatus && auditStatus !== 'ALL') {
                countSql += ` AND r.audit_status = ? `;
                countParams.push(String(auditStatus).toUpperCase());
            }
            if (filters.woredaId) {
                countSql += ` AND r.woreda_id = ? `;
                countParams.push(Number(filters.woredaId));
            }

            // Date range filter (registration created_at). End date is inclusive.
            if (filters.startDate && filters.endDate) {
                const startAt = toSqlDateTime(filters.startDate);
                const endExclusive = getEndExclusiveDateTime(filters.endDate);
                if (startAt && endExclusive) {
                    countSql += ` AND r.created_at >= ? AND r.created_at < ?`;
                    countParams.push(startAt, endExclusive);
                }
            } else if (filters.startDate) {
                const startAt = toSqlDateTime(filters.startDate);
                if (startAt) {
                    countSql += ` AND r.created_at >= ?`;
                    countParams.push(startAt);
                }
            } else if (filters.endDate) {
                const endExclusive = getEndExclusiveDateTime(filters.endDate);
                if (endExclusive) {
                    countSql += ` AND r.created_at < ?`;
                    countParams.push(endExclusive);
                }
            }

            const countResult = await query(countSql, countParams);
            const total = countResult[0].total;

            return {
                data: camelResults,
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total,
                    totalPages: Math.ceil(total / limit),
                },
            };
        } catch (error) {
            logger.error('Error fetching registrations:', error);
            throw error;
        }
    }

    static async findById(id, scope = {}) {
        let sql = `
            SELECT r.*, w.name AS woreda_name
            FROM registrations r
            LEFT JOIN woredas w ON w.id = r.woreda_id
            WHERE r.id = ?
        `;
        const params = [id];

        const readScope = this.buildReadScopeClause(scope, 'r');
        if (readScope.clause) {
            sql += readScope.clause;
            params.push(...readScope.params);
        }

        try {
            const results = await query(sql, params);
            return toCamelCase(results[0]);
        } catch (error) {
            logger.error('Error finding registration by ID:', error);
            throw error;
        }
    }

    static async update(id, data, scope = {}, actor = null) {
        // First verify scope if provided
        if (scope && Object.keys(scope).length > 0) {
            const existing = await this.findById(id, scope);
            if (!existing) {
                throw new Error('Registration not found or access denied');
            }

            // Data integrity: woreda admins can edit only pending submissions.
            if (actor?.role === 'woreda_admin' && existing.auditStatus !== 'PENDING') {
                throw new Error('Only pending submissions can be edited by woreda admin');
            }
        }

        const { baseFields, customFields } = toSnakeCase(data);

        const fields = [];
        const values = [];

        // Handle custom fields
        if (Object.keys(customFields).length > 0) {
            // Get existing custom fields first
            const existingSql = 'SELECT custom_fields FROM registrations WHERE id = ?';
            const existingResult = await query(existingSql, [id]);

            let existingCustomFields = {};
            if (existingResult[0]?.custom_fields) {
                // Check if it's already an object or a string
                if (typeof existingResult[0].custom_fields === 'string') {
                    try {
                        existingCustomFields = JSON.parse(existingResult[0].custom_fields);
                    } catch (e) {
                        existingCustomFields = {};
                    }
                } else {
                    existingCustomFields = existingResult[0].custom_fields;
                }
            }

            // Merge with new custom fields
            const mergedCustomFields = {
                ...existingCustomFields,
                ...customFields,
            };
            fields.push('custom_fields = ?');
            values.push(JSON.stringify(mergedCustomFields));
        }

        if (fields.length === 0) {
            return false;
        }

        values.push(id);
        let sql = `UPDATE registrations SET ${fields.join(', ')} WHERE id = ?`;

        // Add scope filter for data isolation
        if (scope?.createdBy) {
            sql += ' AND created_by = ?';
            values.push(scope.createdBy);
        } else if (scope?.zoneId) {
            sql += ' AND zone_id = ?';
            values.push(scope.zoneId);
        }
        if (scope?.woredaId) {
            sql += ' AND woreda_id = ?';
            values.push(scope.woredaId);
        }
        if (scope?.departmentId) {
            sql += ' AND department_id = ?';
            values.push(scope.departmentId);
        }

        try {
            const result = await query(sql, values);
            logger.info(`Registration updated: ${id}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error updating registration:', error);
            throw error;
        }
    }

    static async delete(id, scope = {}, userRole = null) {
        if (userRole === 'woreda_admin') {
            const existing = await this.findById(id, scope);
            if (!existing) {
                throw new Error('Registration not found or access denied');
            }
            if (String(existing.auditStatus || '').toUpperCase() !== 'PENDING') {
                throw new Error('Only pending submissions can be deleted by woreda admin');
            }
        }

        let sql = 'DELETE FROM registrations WHERE id = ?';
        const params = [id];

        // Non-superadmins/admins can only delete within scope
        if (scope?.createdBy && !['superadmin', 'admin'].includes(userRole)) {
            sql += ' AND created_by = ?';
            params.push(scope.createdBy);
        } else if (scope?.zoneId && !['superadmin', 'admin'].includes(userRole)) {
            sql += ' AND zone_id = ?';
            params.push(scope.zoneId);
        }
        if (scope?.woredaId && !['superadmin', 'admin'].includes(userRole)) {
            sql += ' AND woreda_id = ?';
            params.push(scope.woredaId);
        }
        if (scope?.departmentId && !['superadmin', 'admin'].includes(userRole)) {
            sql += ' AND department_id = ?';
            params.push(scope.departmentId);
        }
        if (userRole === 'woreda_admin') {
            sql += " AND audit_status = 'PENDING'";
        }

        try {
            const result = await query(sql, params);
            if (result.affectedRows === 0) {
                throw new Error('Registration not found or access denied');
            }
            logger.info(`Registration deleted: ${id}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error deleting registration:', error);
            throw error;
        }
    }

    static async deleteMany(ids, scope = {}, role = null) {
        if (!ids || ids.length === 0) {
            return 0;
        }

        if (role === 'woreda_admin') {
            const placeholders = ids.map(() => '?').join(', ');
            let validateSql = `SELECT id, audit_status FROM registrations WHERE id IN (${placeholders})`;
            const validateParams = [...ids];

            if (scope?.createdBy) {
                validateSql += ' AND created_by = ?';
                validateParams.push(scope.createdBy);
            } else if (scope?.zoneId) {
                validateSql += ' AND zone_id = ?';
                validateParams.push(scope.zoneId);
            }
            if (scope?.woredaId) {
                validateSql += ' AND woreda_id = ?';
                validateParams.push(scope.woredaId);
            }
            if (scope?.departmentId) {
                validateSql += ' AND department_id = ?';
                validateParams.push(scope.departmentId);
            }

            const rows = await query(validateSql, validateParams);
            if (rows.length !== ids.length) {
                throw new Error('Registration not found or access denied');
            }
            const hasNonPending = rows.some((row) => String(row.audit_status || '').toUpperCase() !== 'PENDING');
            if (hasNonPending) {
                throw new Error('Only pending submissions can be deleted by woreda admin');
            }
        }

        const placeholders = ids.map(() => '?').join(', ');
        let sql = `DELETE FROM registrations WHERE id IN (${placeholders})`;
        const params = [...ids];

        // Add scope filter for data isolation
        if (scope?.createdBy && !['superadmin', 'admin'].includes(role)) {
            sql += ' AND created_by = ?';
            params.push(scope.createdBy);
        } else if (scope?.zoneId && !['superadmin', 'admin'].includes(role)) {
            sql += ' AND zone_id = ?';
            params.push(scope.zoneId);
        }
        if (scope?.woredaId && !['superadmin', 'admin'].includes(role)) {
            sql += ' AND woreda_id = ?';
            params.push(scope.woredaId);
        }
        if (scope?.departmentId && !['superadmin', 'admin'].includes(role)) {
            sql += ' AND department_id = ?';
            params.push(scope.departmentId);
        }
        if (role === 'woreda_admin') {
            sql += " AND audit_status = 'PENDING'";
        }

        try {
            const result = await query(sql, params);
            logger.info(`Registrations deleted: ${ids.length} attempted, ${result.affectedRows} deleted`);
            return result.affectedRows;
        } catch (error) {
            logger.error('Error deleting registrations:', error);
            throw error;
        }
    }

    static async bulkCreate(dataArray, actor) {
        const results = {
            processed: 0,
            failed: 0,
            duplicates: 0,
            errors: [],
            duplicateEntries: [],
        };

        for (let i = 0; i < dataArray.length; i++) {
            try {
                const result = await this.create(dataArray[i], actor);

                // Check if it's a duplicate
                if (result.isDuplicate) {
                    results.duplicates++;
                    results.duplicateEntries.push({
                        row: i + 1,
                        data: dataArray[i],
                        message: `Duplicate entry - ${result.reason || 'already exists in database'}`,
                    });
                } else {
                    results.processed++;
                }
            } catch (error) {
                results.failed++;
                results.errors.push({
                    row: i + 1,
                    data: dataArray[i],
                    error: error.message,
                });
            }
        }

        return results;
    }

    static async getStatistics(filters = {}, scope = {}, userRole = null) {
        try {
            const chartsOnly = filters?.chartsOnly === true || String(filters?.chartsOnly || '').toLowerCase() === 'true';
            const skipDynamicCharts = filters?.skipDynamicCharts === true || String(filters?.skipDynamicCharts || '').toLowerCase() === 'true';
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
            if (config.db.provider === 'supabase' || config.db.provider === 'postgres') {
                let whereClause = '1=1';
                const params = [];

                const statScope = this.buildReadScopeClause(scope, 'registrations');
                if (statScope.clause) {
                    whereClause += statScope.clause.replace(/registrations\./g, '');
                    params.push(...statScope.params);
                } else if (filters.createdBy) {
                    whereClause += ' AND created_by = ?';
                    params.push(filters.createdBy);
                }

                if (filters.startDate && filters.endDate) {
                    const startAt = toSqlDateTime(filters.startDate);
                    const endExclusive = getEndExclusiveDateTime(filters.endDate);
                    if (startAt && endExclusive) {
                        whereClause += ' AND created_at >= ? AND created_at < ?';
                        params.push(startAt, endExclusive);
                    }
                } else if (filters.startDate) {
                    const startAt = toSqlDateTime(filters.startDate);
                    if (startAt) {
                        whereClause += ' AND created_at >= ?';
                        params.push(startAt);
                    }
                } else if (filters.endDate) {
                    const endExclusive = getEndExclusiveDateTime(filters.endDate);
                    if (endExclusive) {
                        whereClause += ' AND created_at < ?';
                        params.push(endExclusive);
                    }
                }

                if (filters.templateId) {
                    whereClause += ' AND template_id = ?';
                    params.push(filters.templateId);
                }
                if (filters.groupId) {
                    whereClause += ' AND template_id IN (SELECT id FROM form_templates WHERE group_id = ?)';
                    params.push(Number(filters.groupId));
                }
                if (filters.departmentId) {
                    whereClause += ' AND department_id = ?';
                    params.push(filters.departmentId);
                }
                if (filters.woredaId) {
                    whereClause += ' AND woreda_id = ?';
                    params.push(filters.woredaId);
                }

                let total = 0;
                let activeCount = 0;
                let recordCount = 0;
                let timelineData = [];
                if (!chartsOnly) {
                    const totalSql = `SELECT COUNT(*) as total FROM registrations WHERE ${whereClause}`;
                    const activeSql = `SELECT COUNT(*) as total FROM registrations WHERE ${whereClause} AND audit_status != 'REJECTED'`;
                    const recordsSql = `
                        SELECT COUNT(*)::int as total
                        FROM registrations,
                             LATERAL jsonb_each_text(COALESCE(custom_fields, '{}'::jsonb)) kv
                        WHERE ${whereClause}
                          AND kv.value IS NOT NULL
                          AND BTRIM(kv.value) != ''
                    `;
                    const timelineSql = `
                        SELECT DATE(created_at) as date, COUNT(*) as count
                        FROM registrations
                        WHERE ${whereClause}
                        GROUP BY DATE(created_at)
                        ORDER BY date
                    `;
                    const [totalResult, activeResult, recordsResult, timelineResult] = await Promise.all([
                        query(totalSql, params),
                        query(activeSql, params),
                        query(recordsSql, params),
                        query(timelineSql, params),
                    ]);
                    total = Number(totalResult[0]?.total || 0);
                    activeCount = Number(activeResult[0]?.total || 0);
                    recordCount = Number(recordsResult[0]?.total || 0);
                    timelineData = timelineResult || [];
                }
                if (skipDynamicCharts) {
                    return {
                        total,
                        averages: {
                            age: 0,
                            yearsOfService: 0,
                        },
                        summaryCards: [
                            {
                                id: 'total_registrations',
                                title: 'Total Registrations',
                                value: total,
                                type: 'number',
                            },
                            {
                                id: 'total_records',
                                title: 'Records',
                                value: recordCount,
                                type: 'number',
                            },
                            {
                                id: 'records_active',
                                title: 'Registrations (Active)',
                                value: activeCount,
                                type: 'number',
                            },
                        ],
                        genderDistribution: [],
                        educationLevels: [],
                        ageDistribution: [],
                        yearsDistribution: [],
                        topInstitutions: [],
                        timeline: chartsOnly ? [] : timelineData.map(row => ({ date: row.date, count: Number(row.count || 0) })),
                        dynamicCharts: [],
                    };
                }
                const charts = [];
                const numericSummaries = [];
                const resolveChartType = (preferred, fallback = 'bar') => {
                    const normalized = String(preferred || '').toLowerCase();
                    if (['bar', 'pie', 'progress'].includes(normalized)) return normalized;
                    return fallback;
                };

                const getPgValueExpr = (fieldName, isSystemField) => {
                    const camel = snakeToCamel(fieldName);
                    const jsonExpr = `COALESCE(NULLIF(TRIM(custom_fields->>'${fieldName}'), ''), NULLIF(TRIM(custom_fields->>'${camel}'), ''))`;
                    if (!isSystemField) return jsonExpr;

                    const safeColumnFields = new Set([
                        'id',
                        'template_id',
                        'form_type_id',
                        'created_by',
                        'zone_id',
                        'woreda_id',
                        'department_id',
                        'audit_status',
                        'audited_by',
                        'audited_at',
                        'audit_reason',
                        'parent_submission_id',
                        'version_no',
                        'approval_progress',
                        'approval_cycle_month',
                        'audit_stage',
                        'created_at',
                        'updated_at',
                    ]);

                    // In postgres test mode many legacy logical fields are only in custom_fields.
                    // Use direct column access only for known structural columns.
                    if (!safeColumnFields.has(fieldName)) return jsonExpr;
                    return `COALESCE(NULLIF(TRIM(CAST(${fieldName} AS TEXT)), ''), ${jsonExpr})`;
                };

                const getPgNumericExpr = (valueExpr) => `CASE WHEN ${valueExpr} ~ '^-?[0-9]+(\\.[0-9]+)?$' THEN (${valueExpr})::numeric ELSE NULL END`;

                let fieldsToAnalyze = [];
                if (filters.templateId) {
                    const { FormTemplate } = await import('./FormTemplate.js');
                    const templateFields = await FormTemplate.getFieldsConfig(filters.templateId, scope?.createdBy || null, userRole, scope);
                    fieldsToAnalyze = templateFields.filter((f) => {
                        if (f.is_statistical !== undefined && f.is_statistical !== null) return !!f.is_statistical;
                        return !!f.is_active;
                    });
                }

                const getNumberGroupMeta = (label = '') => {
                    const parts = String(label).split(' - ');
                    if (parts.length < 2) return null;
                    const parentLabel = parts[0]?.trim();
                    const childLabel = parts.slice(1).join(' - ').trim();
                    if (!parentLabel || !childLabel) return null;
                    return { parentLabel, childLabel };
                };

                const groupedNumberFields = new Map();
                for (const field of fieldsToAnalyze) {
                    if (field.field_type !== 'number') continue;
                    const meta = getNumberGroupMeta(field.field_label);
                    if (!meta) continue;
                    if (!groupedNumberFields.has(meta.parentLabel)) groupedNumberFields.set(meta.parentLabel, []);
                    groupedNumberFields.get(meta.parentLabel).push({ ...field, childLabel: meta.childLabel });
                }
                const groupedNumberFieldNames = new Set(
                    Array.from(groupedNumberFields.values()).flat().map((f) => f.field_name)
                );

                for (const [parentLabel, childFields] of groupedNumberFields.entries()) {
                    const groupedData = [];
                    let groupedTotal = 0;
                    let groupedAverageAccumulator = 0;
                    let groupedAverageCount = 0;
                    const childModes = new Set();
                    const childVisualizations = new Set();
                    const groupedRangeMap = new Map();
                    let hasConfiguredRanges = false;

                    for (const childField of childFields) {
                        const childValExpr = getPgValueExpr(childField.field_name, childField.is_system_field);
                        const childNumericExpr = getPgNumericExpr(childValExpr);
                        childModes.add(childField.statistics_mode || 'avg');
                        childVisualizations.add(childField.visualization_type || 'bar');
                        const childRanges = parseConfiguredRanges(childField.number_config);
                        if (childRanges.length > 0) {
                            hasConfiguredRanges = true;
                            const rangeParts = getRangeBucketQueryParts(childNumericExpr, childRanges);
                            if (rangeParts) {
                                const rangeSql = `
                                    SELECT
                                        ${rangeParts.bucketCaseSql} as bucket_idx,
                                        ${rangeParts.labelCaseSql} as name,
                                        COUNT(*)::int as value
                                    FROM registrations
                                    WHERE ${whereClause}
                                      AND ${childNumericExpr} IS NOT NULL
                                    GROUP BY 1, 2
                                    ORDER BY bucket_idx
                                `;
                                const rangeData = await query(rangeSql, params);
                                rangeData.forEach((row) => {
                                    if (row.name === null || row.name === undefined || row.name === '') return;
                                    const key = String(row.name);
                                    const existing = groupedRangeMap.get(key) || { value: 0, idx: Number(row.bucket_idx || 999999) };
                                    groupedRangeMap.set(key, {
                                        value: Number(existing.value || 0) + Number(row.value || 0),
                                        idx: Math.min(Number(existing.idx || 999999), Number(row.bucket_idx || 999999)),
                                    });
                                });
                            }
                        }

                        const childStatsSql = `
                            SELECT AVG(${childNumericExpr}) as avg_val, SUM(${childNumericExpr}) as total_val
                            FROM registrations
                            WHERE ${whereClause}
                        `;
                        const childStatsResult = await query(childStatsSql, params);
                        const childAvg = Math.round(Number(childStatsResult[0]?.avg_val || 0));
                        const childTotal = Math.round(Number(childStatsResult[0]?.total_val || 0));
                        if (childAvg > 0) {
                            groupedAverageAccumulator += childAvg;
                            groupedAverageCount += 1;
                        }
                        groupedTotal += childTotal;
                        groupedData.push({
                            name: childField.childLabel,
                            avg: childAvg,
                            total: childTotal,
                        });
                    }

                    const parentMode = childModes.has('both')
                        ? 'both'
                        : (childModes.has('sum') ? 'sum' : 'avg');
                    const parentChartType = resolveChartType(Array.from(childVisualizations)[0], 'bar');
                    const groupedFromRanges = hasConfiguredRanges
                        ? Array.from(groupedRangeMap.entries())
                            .map(([name, meta]) => ({ name, value: Number(meta.value || 0), idx: Number(meta.idx || 999999) }))
                            .filter((d) => d.value > 0)
                            .sort((a, b) => a.idx - b.idx)
                        : [];
                    const groupedFromChildren = groupedData
                        .map((d) => ({
                            ...d,
                            value: parentMode === 'avg' ? d.avg : d.total,
                            totalLabel: `T: ${d.total}`,
                        }))
                        .filter((d) => d.value > 0);
                    const filteredData = groupedFromRanges.length > 0 ? groupedFromRanges : groupedFromChildren;

                    if (filteredData.length > 0) {
                        const groupAverage = groupedAverageCount > 0
                            ? Math.round(groupedAverageAccumulator / groupedAverageCount)
                            : 0;
                        const groupId = parentLabel.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');

                        charts.push({
                            id: `group_${groupId}`,
                            title: parentLabel,
                            type: parentChartType,
                            data: parentChartType === 'progress'
                                ? filteredData.map((d) => ({ name: d.name, count: d.value }))
                                : filteredData.map((d) => ({ name: d.name, value: d.value, totalLabel: d.totalLabel })),
                            average: parentMode === 'sum' ? undefined : groupAverage,
                            total: parentMode === 'avg' ? undefined : groupedTotal,
                            showTotalUnderBar: parentMode === 'both' && parentChartType === 'bar',
                        });
                    }
                }

                for (const field of fieldsToAnalyze) {
                    const { field_name, field_label, field_type, is_system_field } = field;
                    const valExpr = getPgValueExpr(field_name, is_system_field);

                    if (field_type === 'dropdown' || field_type === 'text') {
                        const sql = `
                            SELECT ${valExpr} as name, COUNT(*)::int as value
                            FROM registrations
                            WHERE ${whereClause} AND ${valExpr} IS NOT NULL AND ${valExpr} != ''
                            GROUP BY 1
                            ORDER BY 2 DESC
                            ${field_type === 'text' ? 'LIMIT 10' : ''}
                        `;
                        const data = await query(sql, params);
                        if (data.length > 0) {
                            const chartType = resolveChartType(field.visualization_type, field_type === 'text' ? 'progress' : 'bar');
                            charts.push({
                                id: field_name,
                                title: field_label,
                                type: chartType,
                                data: chartType === 'progress'
                                    ? data.map((row) => ({ name: row.name, count: Number(row.value || 0) }))
                                    : data.map((row) => ({ name: row.name, value: Number(row.value || 0) })),
                            });
                        }
                        continue;
                    }

                    if (field_type === 'number') {
                        if (groupedNumberFieldNames.has(field_name)) {
                            continue;
                        }
                        const numericExpr = getPgNumericExpr(valExpr);
                        const statsSql = `
                            SELECT AVG(${numericExpr}) as avg_val, SUM(${numericExpr}) as total_val
                            FROM registrations
                            WHERE ${whereClause}
                        `;
                        const statsResult = await query(statsSql, params);
                        const avgValue = Math.round(Number(statsResult[0]?.avg_val || 0));
                        const totalValue = Math.round(Number(statsResult[0]?.total_val || 0));
                        const mode = field.statistics_mode || 'avg';

                        if ((mode === 'avg' || mode === 'both') && avgValue > 0) {
                            numericSummaries.push({ id: `avg_${field_name}`, title: `Average ${field_label}`, value: avgValue, type: 'number' });
                        }
                        if ((mode === 'sum' || mode === 'both') && totalValue > 0) {
                            numericSummaries.push({ id: `total_${field_name}`, title: `Total ${field_label}`, value: totalValue, type: 'number' });
                        }

                        const configuredRanges = parseConfiguredRanges(field.number_config);
                        let distributionData = [];
                        const isPresetRangeField = ['age', 'year_of_service'].includes(String(field_name));
                        if (configuredRanges.length > 0 && isPresetRangeField) {
                            const rangeParts = getRangeBucketQueryParts(numericExpr, configuredRanges);
                            const distSql = `
                                SELECT
                                    ${rangeParts.bucketCaseSql} as bucket_idx,
                                    ${rangeParts.labelCaseSql} as name,
                                    COUNT(*)::int as value
                                FROM registrations
                                WHERE ${whereClause} AND ${numericExpr} IS NOT NULL
                                GROUP BY 1, 2
                                ORDER BY bucket_idx
                            `;
                            distributionData = await query(distSql, params);
                        } else {
                            // Standalone numeric fields should chart numeric aggregates
                            // (avg/sum), not frequency/count of row values.
                            if (mode === 'both') {
                                distributionData = [
                                    { name: 'Average', value: avgValue },
                                    { name: 'Total', value: totalValue },
                                ];
                            } else if (mode === 'sum') {
                                distributionData = [{ name: field_label, value: totalValue }];
                            } else {
                                distributionData = [{ name: field_label, value: avgValue }];
                            }
                        }
                        if (distributionData.length > 0) {
                            const chartType = resolveChartType(field.visualization_type, 'bar');
                            charts.push({
                                id: field_name,
                                title: field_label,
                                type: chartType,
                                data: chartType === 'progress'
                                    ? distributionData.map((row) => ({ name: row.name, count: Number(row.value || 0) }))
                                    : distributionData.map((row) => ({ name: row.name, value: Number(row.value || 0) })),
                                average: (mode === 'avg' || mode === 'both') ? avgValue : undefined,
                                total: (mode === 'sum' || mode === 'both') ? totalValue : undefined,
                            });
                        }
                    }
                }

                const legacyGender = charts.find((c) => c.id === 'sex')?.data || [];
                const legacyEducation = charts.find((c) => c.id === 'education_level')?.data || [];
                const legacyAge = charts.find((c) => c.id === 'age')?.data?.map((d) => ({ range: d.name, count: d.value })) || [];
                const legacyYears = charts.find((c) => c.id === 'year_of_service')?.data?.map((d) => ({ range: d.name, count: d.value })) || [];
                const legacyInstitutions = charts.find((c) => c.id === 'education_place')?.data || [];

                return {
                    total,
                    averages: {
                        age: 0,
                        yearsOfService: 0,
                    },
                    summaryCards: chartsOnly ? [] : [
                        {
                            id: 'total_registrations',
                            title: 'Total Registrations',
                            value: total,
                            type: 'number',
                        },
                        {
                            id: 'total_records',
                            title: 'Records',
                            value: recordCount,
                            type: 'number',
                        },
                        {
                            id: 'records_active',
                            title: 'Registrations (Active)',
                            value: activeCount,
                            type: 'number',
                        },
                        ...numericSummaries,
                    ],
                    genderDistribution: legacyGender,
                    educationLevels: legacyEducation,
                    ageDistribution: legacyAge,
                    yearsDistribution: legacyYears,
                    topInstitutions: legacyInstitutions,
                    timeline: chartsOnly ? [] : timelineData.map(row => ({ date: row.date, count: Number(row.count || 0) })),
                    dynamicCharts: charts,
                };
            }

            // Build WHERE clause for filters
            let whereClause = '1=1';
            const params = [];

            // Filter by user - critical for data isolation
            const statScope = this.buildReadScopeClause(scope, 'registrations');
            if (statScope.clause) {
                whereClause += statScope.clause.replace(/registrations\./g, '');
                params.push(...statScope.params);
            } else if (filters.createdBy) {
                // If superadmin but specific user requested
                whereClause += ' AND created_by = ?';
                params.push(filters.createdBy);
            }

            if (filters.startDate && filters.endDate) {
                const startAt = toSqlDateTime(filters.startDate);
                const endExclusive = getEndExclusiveDateTime(filters.endDate);
                if (startAt && endExclusive) {
                    whereClause += ' AND created_at >= ? AND created_at < ?';
                    params.push(startAt, endExclusive);
                }
            } else if (filters.startDate) {
                const startAt = toSqlDateTime(filters.startDate);
                if (startAt) {
                    whereClause += ' AND created_at >= ?';
                    params.push(startAt);
                }
            } else if (filters.endDate) {
                const endExclusive = getEndExclusiveDateTime(filters.endDate);
                if (endExclusive) {
                    whereClause += ' AND created_at < ?';
                    params.push(endExclusive);
                }
            }

            // Filter by sex/education if provided (usually from specific filter dropdowns)
            if (filters.sex) {
                whereClause += ` AND (${getJsonCoalesceExpr('custom_fields', ['sex'])} = ?)`;
                params.push(filters.sex);
            }

            if (filters.educationLevel) {
                whereClause += ` AND (${getJsonCoalesceExpr('custom_fields', ['educationLevel'])} = ? OR ${getJsonCoalesceExpr('custom_fields', ['education_level'])} = ?)`;
                params.push(filters.educationLevel, filters.educationLevel);
            }

            // Add template filter
            if (filters.templateId) {
                whereClause += ' AND template_id = ?';
                params.push(filters.templateId);
            }
            if (filters.groupId) {
                whereClause += ' AND template_id IN (SELECT id FROM form_templates WHERE group_id = ?)';
                params.push(Number(filters.groupId));
            }
            if (filters.departmentId) {
                whereClause += ' AND department_id = ?';
                params.push(filters.departmentId);
            }
            if (filters.woredaId) {
                whereClause += ' AND woreda_id = ?';
                params.push(filters.woredaId);
            }

            // 1. Get total count
            let total = 0;
            let activeCount = 0;
            let recordCount = 0;
            let timelineData = [];
            if (!chartsOnly) {
                const totalSql = `SELECT COUNT(*) as total FROM registrations WHERE ${whereClause}`;
                const activeSql = `SELECT COUNT(*) as total FROM registrations WHERE ${whereClause} AND audit_status != 'REJECTED'`;
                const recordsSql = `SELECT COALESCE(SUM(COALESCE(JSON_LENGTH(custom_fields), 0)), 0) as total FROM registrations WHERE ${whereClause}`;
                const timelineSql = `
                    SELECT DATE(created_at) as date, COUNT(*) as count
                    FROM registrations
                    WHERE ${whereClause}
                    GROUP BY DATE(created_at)
                    ORDER BY date
                `;
                const [totalResult, activeResult, recordsResult, timelineResult] = await Promise.all([
                    query(totalSql, params),
                    query(activeSql, params),
                    query(recordsSql, params),
                    query(timelineSql, params),
                ]);
                total = Number(totalResult[0]?.total || 0);
                activeCount = Number(activeResult[0]?.total || 0);
                recordCount = Number(recordsResult[0]?.total || 0);
                timelineData = timelineResult || [];
            }
            if (skipDynamicCharts) {
                return {
                    total,
                    averages: {
                        age: 0,
                        yearsOfService: 0,
                    },
                    summaryCards: [
                        {
                            id: 'total_registrations',
                            title: 'Total Registrations',
                            value: total,
                            type: 'number',
                        },
                        {
                            id: 'total_records',
                            title: 'Records',
                            value: recordCount,
                            type: 'number',
                        },
                        {
                            id: 'records_active',
                            title: 'Registrations (Active)',
                            value: activeCount,
                            type: 'number',
                        },
                    ],
                    genderDistribution: [],
                    educationLevels: [],
                    ageDistribution: [],
                    yearsDistribution: [],
                    topInstitutions: [],
                    timeline: chartsOnly ? [] : timelineData.map(row => ({ date: row.date, count: row.count })),
                    dynamicCharts: []
                };
            }

            // 3. Dynamic Charts Logic
            const charts = [];
            const summaryStats = {
                avgAge: 0,
                avgYearsOfService: 0
            };
            const numericSummaries = [];
            const resolveChartType = (preferred, fallback = 'bar') => {
                const normalized = String(preferred || '').toLowerCase();
                if (['bar', 'pie', 'progress'].includes(normalized)) return normalized;
                return fallback;
            };
            const getNumberGroupMeta = (label = '') => {
                const parts = String(label).split(' - ');
                if (parts.length < 2) return null;
                const parentLabel = parts[0]?.trim();
                const childLabel = parts.slice(1).join(' - ').trim();
                if (!parentLabel || !childLabel) return null;
                return { parentLabel, childLabel };
            };

            // Determine which fields to analyze
            let fieldsToAnalyze = [];
            if (filters.templateId) {
                // Get template specific fields
                const { FormTemplate } = await import('./FormTemplate.js');
                const templateFields = await FormTemplate.getFieldsConfig(filters.templateId, scope?.createdBy || null, userRole, scope);
                fieldsToAnalyze = templateFields.filter((f) => {
                    if (f.is_statistical !== undefined && f.is_statistical !== null) {
                        return !!f.is_statistical;
                    }
                    return !!f.is_active;
                });
            } else {
                // Use default system fields for global view
                fieldsToAnalyze = [
                    { field_name: 'sex', field_label: 'Gender', field_type: 'dropdown', is_system_field: false },
                    { field_name: 'education_level', field_label: 'Education Level', field_type: 'dropdown', is_system_field: false },
                    { field_name: 'age', field_label: 'Age', field_type: 'number', is_system_field: false },
                    { field_name: 'year_of_service', field_label: 'Years of Service', field_type: 'number', is_system_field: false },
                    { field_name: 'education_place', field_label: 'Top Institutions', field_type: 'text', is_system_field: false },
                ];
            }

            // Group parent-child number fields so statistics don't display each child separately.
            const groupedNumberFields = new Map();
            for (const field of fieldsToAnalyze) {
                if (field.field_type !== 'number') continue;
                const meta = getNumberGroupMeta(field.field_label);
                if (!meta) continue;
                if (!groupedNumberFields.has(meta.parentLabel)) {
                    groupedNumberFields.set(meta.parentLabel, []);
                }
                groupedNumberFields.get(meta.parentLabel).push({ ...field, childLabel: meta.childLabel });
            }
            const groupedNumberFieldNames = new Set(
                Array.from(groupedNumberFields.values()).flat().map((f) => f.field_name)
            );

            // Build one chart per parent for grouped numeric child fields.
            for (const [parentLabel, childFields] of groupedNumberFields.entries()) {
                const groupedData = [];
                let groupedTotal = 0;
                let groupedAverageAccumulator = 0;
                let groupedAverageCount = 0;
                const childModes = new Set();
                const childVisualizations = new Set();
                const groupedRangeMap = new Map();
                let hasConfiguredRanges = false;
                for (const childField of childFields) {
                    childModes.add(childField.statistics_mode || 'avg');
                    childVisualizations.add(childField.visualization_type || 'bar');
                    const childExpr = getFieldValueExpr(childField.field_name, childField.is_system_field);
                    const childNumericExpr = `CAST(${childExpr} AS DECIMAL(20,6))`;
                    const childRanges = parseConfiguredRanges(childField.number_config);
                    if (childRanges.length > 0) {
                        hasConfiguredRanges = true;
                        const rangeParts = getRangeBucketQueryParts(childNumericExpr, childRanges);
                        if (rangeParts) {
                            const rangeSql = `
                                SELECT
                                    ${rangeParts.bucketCaseSql} as bucket_idx,
                                    ${rangeParts.labelCaseSql} as name,
                                    COUNT(*) as value
                                FROM registrations
                                WHERE ${whereClause}
                                  AND ${childExpr} IS NOT NULL
                                  AND ${childExpr} != ''
                                GROUP BY 1, 2
                                ORDER BY bucket_idx
                            `;
                                const rangeData = await query(rangeSql, params);
                                rangeData.forEach((row) => {
                                if (row.name === null || row.name === undefined || row.name === '') return;
                                const key = String(row.name);
                                const existing = groupedRangeMap.get(key) || { value: 0, idx: Number(row.bucket_idx || 999999) };
                                groupedRangeMap.set(key, {
                                    value: Number(existing.value || 0) + Number(row.value || 0),
                                    idx: Math.min(Number(existing.idx || 999999), Number(row.bucket_idx || 999999)),
                                });
                            });
                        }
                    }
                    const childAvgSql = `
                        SELECT AVG(${childNumericExpr}) as avg_val
                        FROM registrations
                        WHERE ${whereClause}
                        AND ${childExpr} IS NOT NULL
                        AND ${childExpr} != ''
                    `;
                    const childAvgResult = await query(childAvgSql, params);
                    const childAvg = Math.round(Number(childAvgResult[0]?.avg_val || 0));
                    if (childAvg > 0) {
                        groupedAverageAccumulator += childAvg;
                        groupedAverageCount += 1;
                    }
                    const childTotalSql = `
                        SELECT SUM(${childNumericExpr}) as total_val
                        FROM registrations
                        WHERE ${whereClause}
                        AND ${childExpr} IS NOT NULL
                        AND ${childExpr} != ''
                    `;
                    const childTotalResult = await query(childTotalSql, params);
                    const childTotal = Math.round(Number(childTotalResult[0]?.total_val || 0));
                    groupedTotal += childTotal;
                    groupedData.push({
                        name: childField.childLabel,
                        avg: childAvg,
                        total: childTotal,
                        value: childTotal,
                    });
                }

                const parentMode = childModes.has('both')
                    ? 'both'
                    : (childModes.has('sum') ? 'sum' : 'avg');
                const parentChartType = resolveChartType(
                    Array.from(childVisualizations)[0],
                    'bar'
                );
                const groupedFromRanges = hasConfiguredRanges
                    ? Array.from(groupedRangeMap.entries())
                        .map(([name, meta]) => ({ name, value: Number(meta.value || 0), idx: Number(meta.idx || 999999) }))
                        .filter((d) => d.value > 0)
                        .sort((a, b) => a.idx - b.idx)
                    : [];
                const groupedFromChildren = groupedData
                    .map((d) => ({
                        ...d,
                        value: parentMode === 'avg' ? d.avg : d.total,
                        totalLabel: `T: ${d.total}`
                    }))
                    .filter((d) => d.value > 0);
                const filteredGroupedData = groupedFromRanges.length > 0 ? groupedFromRanges : groupedFromChildren;
                if (filteredGroupedData.length > 0) {
                    const groupAverage = groupedAverageCount > 0
                        ? Math.round(groupedAverageAccumulator / groupedAverageCount)
                        : 0;
                    const groupId = parentLabel
                        .toLowerCase()
                        .replace(/[^a-z0-9]+/g, '_')
                        .replace(/^_+|_+$/g, '');

                    charts.push({
                        id: `group_${groupId}`,
                        title: parentLabel,
                        type: parentChartType,
                        data: parentChartType === 'progress'
                            ? filteredGroupedData.map((d) => ({ name: d.name, count: d.value }))
                            : filteredGroupedData.map((d) => ({ name: d.name, value: d.value, totalLabel: d.totalLabel })),
                        average: parentMode === 'sum' ? undefined : groupAverage,
                        total: parentMode === 'avg' ? undefined : groupedTotal,
                        showTotalUnderBar: parentMode === 'both' && parentChartType === 'bar',
                    });
                }
            }

            // Process each field to generate chart data
            for (const field of fieldsToAnalyze) {
                const { field_name, field_label, field_type, is_system_field } = field;

                // Skip unique identifying fields
                if (['full_name', 'email', 'phone_number', 'fullName', 'phoneNumber'].includes(field_name)) continue;

                if (field_type === 'dropdown') {
                    // Group by and count
                    let sql;
                    if (is_system_field) {
                        const resolvedValueExpr = getFieldValueExpr(field_name, true);
                        // System fields might be in columns OR JSON
                        sql = `
                            SELECT 
                                LOWER(TRIM(${resolvedValueExpr})) as name,
                                COUNT(*) as value
                            FROM registrations
                            WHERE ${whereClause}
                            AND ${resolvedValueExpr} IS NOT NULL
                            GROUP BY name
                            HAVING name != '' AND name IS NOT NULL
                        `;
                    } else {
                        const resolvedValueExpr = getFieldValueExpr(field_name, false);
                        // Custom fields are ONLY in JSON
                        sql = `
                            SELECT 
                                ${resolvedValueExpr} as name,
                                COUNT(*) as value
                            FROM registrations
                            WHERE ${whereClause}
                            AND ${resolvedValueExpr} IS NOT NULL
                            GROUP BY name
                            HAVING name != '' AND name IS NOT NULL
                        `;
                    }

                    const data = await query(sql, params);
                    if (data.length > 0) {
                        const chartType = resolveChartType(
                            field.visualization_type,
                            field_name === 'sex' ? 'pie' : 'bar'
                        );
                        charts.push({
                            id: field_name,
                            title: field_label,
                            type: chartType,
                            data: chartType === 'progress'
                                ? data.map(row => ({ name: row.name, count: row.value }))
                                : data.map(row => ({ name: row.name, value: row.value }))
                        });
                    }
                } else if (field_type === 'number') {
                    // Child fields that belong to a number parent-group are handled in grouped charts above.
                    if (groupedNumberFieldNames.has(field_name)) {
                        continue;
                    }

                    // Average and distribution
                    let valExpr = getFieldValueExpr(field_name, is_system_field);
                    const valNumericExpr = `CAST(${valExpr} AS DECIMAL(20,6))`;

                    // Calculate Average
                    const avgSql = `SELECT AVG(${valNumericExpr}) as avg_val FROM registrations WHERE ${whereClause} AND ${valExpr} IS NOT NULL AND ${valExpr} != ''`;
                    const avgResult = await query(avgSql, params);
                    const avgValue = Math.round(avgResult[0].avg_val || 0);
                    const totalSql = `SELECT SUM(${valNumericExpr}) as total_val FROM registrations WHERE ${whereClause} AND ${valExpr} IS NOT NULL AND ${valExpr} != ''`;
                    const totalResult = await query(totalSql, params);
                    const totalValue = Math.round(totalResult[0].total_val || 0);
                    const mode = field.statistics_mode || 'avg';

                    if (field_name === 'age') summaryStats.avgAge = avgValue;
                    if (field_name === 'year_of_service') summaryStats.avgYearsOfService = avgValue;
                    if ((mode === 'avg' || mode === 'both') && avgValue > 0) {
                        numericSummaries.push({
                            id: `avg_${field_name}`,
                            title: `Average ${field_label}`,
                            value: avgValue,
                            type: 'number',
                            field: field_name,
                        });
                    }
                    if ((mode === 'sum' || mode === 'both') && totalValue > 0) {
                        numericSummaries.push({
                            id: `total_${field_name}`,
                            title: `Total ${field_label}`,
                            value: totalValue,
                            type: 'number',
                            field: field_name,
                        });
                    }

                    // Calculate Distribution
                    let rangeSql;
                    const configuredRanges = parseConfiguredRanges(field.number_config);
                    const isPresetRangeField = ['age', 'year_of_service'].includes(String(field_name));
                    if (configuredRanges.length > 0 && isPresetRangeField) {
                        const rangeParts = getRangeBucketQueryParts(valNumericExpr, configuredRanges);
                        rangeSql = `
                            SELECT
                                ${rangeParts.bucketCaseSql} as bucket_idx,
                                ${rangeParts.labelCaseSql} as name,
                                COUNT(*) as value
                            FROM registrations
                            WHERE ${whereClause} AND ${valExpr} IS NOT NULL AND ${valExpr} != ''
                            GROUP BY 1, 2
                            ORDER BY bucket_idx
                        `;
                    } else if (field_name === 'age') {
                        rangeSql = `
                            SELECT
                                CASE 
                                    WHEN ${valExpr} BETWEEN 18 AND 25 THEN '18-25'
                                    WHEN ${valExpr} BETWEEN 26 AND 35 THEN '26-35'
                                    WHEN ${valExpr} BETWEEN 36 AND 45 THEN '36-45'
                                    WHEN ${valExpr} >= 46 THEN '46+'
                                    ELSE 'Unknown'
                                END as name,
                                COUNT(*) as value
                            FROM registrations
                            WHERE ${whereClause} AND ${valExpr} IS NOT NULL
                            GROUP BY name
                            ORDER BY name
                        `;
                    } else if (field_name === 'year_of_service') {
                        rangeSql = `
                            SELECT
                                CASE 
                                    WHEN ${valExpr} BETWEEN 1 AND 5 THEN '1-5'
                                    WHEN ${valExpr} BETWEEN 6 AND 10 THEN '6-10'
                                    WHEN ${valExpr} BETWEEN 11 AND 15 THEN '11-15'
                                    WHEN ${valExpr} BETWEEN 16 AND 20 THEN '16-20'
                                    WHEN ${valExpr} >= 21 THEN '21+'
                                    ELSE 'Unknown'
                                END as name,
                                COUNT(*) as value
                            FROM registrations
                            WHERE ${whereClause} AND ${valExpr} IS NOT NULL
                            GROUP BY name
                            ORDER BY name
                        `;
                    } else {
                        // Standalone numeric fields should chart numeric aggregates
                        // (avg/sum), not frequency/count of row values.
                        rangeSql = null;
                    }

                    let distributionData = [];
                    if (rangeSql) {
                        distributionData = await query(rangeSql, params);
                    } else if (mode === 'both') {
                        distributionData = [
                            { name: 'Average', value: avgValue },
                            { name: 'Total', value: totalValue },
                        ];
                    } else if (mode === 'sum') {
                        distributionData = [{ name: field_label, value: totalValue }];
                    } else {
                        distributionData = [{ name: field_label, value: avgValue }];
                    }
                    if (distributionData.length > 0) {
                        const chartType = resolveChartType(field.visualization_type, 'bar');
                        charts.push({
                            id: field_name,
                            title: field_label,
                            type: chartType,
                            data: chartType === 'progress'
                                ? distributionData.map(row => ({ name: row.name, count: row.value }))
                                : distributionData.map(row => ({ name: row.name, value: row.value })),
                            average: (mode === 'avg' || mode === 'both') ? avgValue : undefined,
                            total: (mode === 'sum' || mode === 'both') ? totalValue : undefined
                        });
                    }
                } else if (field_type === 'text' && field_name === 'education_place') {
                    // Specifically handle institution top list
                    let valExpr = `TRIM(${getJsonCoalesceExpr('custom_fields', ['educationPlace', 'education_place'])})`;
                    const placesSql = `
                        SELECT ${valExpr} as name, COUNT(*) as value
                        FROM registrations
                        WHERE ${whereClause} AND ${valExpr} IS NOT NULL AND ${valExpr} != ''
                        GROUP BY name
                        ORDER BY value DESC
                        LIMIT 10
                    `;
                    const placesData = await query(placesSql, params);
                    if (placesData.length > 0) {
                        const chartType = resolveChartType(field.visualization_type, 'progress');
                        charts.push({
                            id: field_name,
                            title: field_label,
                            type: chartType,
                            data: chartType === 'progress'
                                ? placesData.map(row => ({ name: row.name, count: row.value }))
                                : placesData.map(row => ({ name: row.name, value: row.value }))
                        });
                    }
                }
            }

            // Map data to legacy keys for backward compatibility WITH the current frontend
            // This allows the frontend to continue working until we update it
            const legacyStats = {
                total,
                averages: {
                    age: summaryStats.avgAge,
                    yearsOfService: summaryStats.avgYearsOfService,
                },
                summaryCards: chartsOnly ? [] : [
                    {
                        id: 'total_registrations',
                        title: 'Total Registrations',
                        value: total,
                        type: 'number',
                    },
                    {
                        id: 'total_records',
                        title: 'Records',
                        value: recordCount,
                        type: 'number',
                    },
                    ...numericSummaries,
                    {
                        id: 'records_active',
                        title: 'Registrations (Active)',
                        value: activeCount,
                        type: 'number',
                    },
                ],
                genderDistribution: charts.find(c => c.id === 'sex')?.data || [],
                educationLevels: charts.find(c => c.id === 'education_level')?.data || [],
                ageDistribution: charts.find(c => c.id === 'age')?.data?.map(d => ({ range: d.name, count: d.value })) || [],
                yearsDistribution: charts.find(c => c.id === 'year_of_service')?.data?.map(d => ({ range: d.name, count: d.value })) || [],
                topInstitutions: charts.find(c => c.id === 'education_place')?.data || [],
                timeline: chartsOnly ? [] : timelineData.map(row => ({ date: row.date, count: row.count })),
                // Add the new dynamic charts array for the updated frontend
                dynamicCharts: charts
            };

            return legacyStats;
        } catch (error) {
            logger.error('Error getting statistics:', error);
            throw error;
        }
    }

    static async shareToDepartment(registrationId, { sharedBy, targetZoneId, targetDepartmentId = null }) {
        const sql = `
            INSERT INTO registration_shares (registration_id, shared_by, target_zone_id, target_department_id)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE shared_by = VALUES(shared_by), created_at = CURRENT_TIMESTAMP
        `;
        await query(sql, [registrationId, sharedBy, targetZoneId, targetDepartmentId]);
        return true;
    }

    static async getZoneAuditList({ zoneId, departmentId = null, status = 'PENDING', page = 1, limit = 20, woreda = '', woredaId = null, startDate = '', endDate = '' }) {
        const safePage = Math.max(1, Number(page) || 1);
        const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
        const offset = (safePage - 1) * safeLimit;

        const statusList = Array.isArray(status) ? status : [status];
        const statusPlaceholders = statusList.map(() => '?').join(', ');
        let whereClause = `r.woreda_id IS NOT NULL AND r.audit_status IN (${statusPlaceholders})`;
        const params = [...statusList];

        if (zoneId) {
            whereClause += ' AND r.zone_id = ?';
            params.push(zoneId);
        }

        if (departmentId) {
            whereClause += ' AND r.department_id = ?';
            params.push(Number(departmentId));
        } else {
            whereClause += ' AND r.department_id IS NOT NULL';
        }

        if (woredaId) {
            whereClause += ' AND r.woreda_id = ?';
            params.push(Number(woredaId));
        }

        if (woreda) {
            whereClause += ' AND w.name LIKE ?';
            params.push(`%${woreda}%`);
        }

        if (startDate) {
            whereClause += ' AND DATE(r.created_at) >= ?';
            params.push(startDate);
        }

        if (endDate) {
            whereClause += ' AND DATE(r.created_at) <= ?';
            params.push(endDate);
        }

        const listSql = `
            SELECT
                r.id,
                r.created_at,
                r.audit_status,
                r.audit_reason,
                r.audited_at,
                r.approval_progress,
                r.approval_cycle_month,
                r.custom_fields,
                r.template_id,
                ft.template_name,
                ft.required_approvals_per_period,
                r.woreda_id,
                w.name AS woreda_name,
                submitter.id AS submitted_by_id,
                submitter.name AS submitted_by_name,
                submitter.email AS submitted_by_email,
                auditor.id AS audited_by_id,
                auditor.name AS audited_by_name
            FROM registrations r
            LEFT JOIN form_templates ft ON ft.id = r.template_id
            LEFT JOIN woredas w ON w.id = r.woreda_id
            LEFT JOIN users submitter ON submitter.id = r.created_by
            LEFT JOIN users auditor ON auditor.id = r.audited_by
            WHERE ${whereClause}
            ORDER BY r.created_at DESC
            LIMIT ? OFFSET ?
        `;

        const countSql = `
            SELECT COUNT(*) as total
            FROM registrations r
            LEFT JOIN woredas w ON w.id = r.woreda_id
            WHERE ${whereClause}
        `;

        const [rows, countRows] = await Promise.all([
            query(listSql, [...params, safeLimit, offset]),
            query(countSql, params),
        ]);

        const data = rows.map((row) => ({
            ...toCamelCase(row),
            templateName: row.template_name,
            requiredApprovalsPerPeriod: Number(row.required_approvals_per_period || 1),
            approvalProgress: Number(row.approval_progress || 0),
            approvalCycleMonth: row.approval_cycle_month,
            woredaName: row.woreda_name,
            submittedBy: {
                id: row.submitted_by_id,
                name: row.submitted_by_name,
                email: row.submitted_by_email,
            },
            auditedByUser: row.audited_by_id ? {
                id: row.audited_by_id,
                name: row.audited_by_name,
            } : null,
        }));

        const total = Number(countRows[0]?.total || 0);

        return {
            data,
            pagination: {
                page: safePage,
                limit: safeLimit,
                total,
                totalPages: Math.ceil(total / safeLimit),
            },
        };
    }

    static async approveByZoneAdmin(registrationId, zoneAdminId, zoneId, options = {}) {
        const allowAnyZone = !!options.allowAnyZone;
        const actorDepartmentId = options.actorDepartmentId ? Number(options.actorDepartmentId) : null;
        const connection = await getConnection();
        try {
            await connection.beginTransaction();

            const [rows] = await connection.execute(
                `SELECT id, template_id, zone_id, woreda_id, department_id, form_type_id, approval_cycle_month, approval_progress, audit_status, audit_stage
                 FROM registrations WHERE id = ? FOR UPDATE`,
                [registrationId]
            );

            const registration = rows[0];
            if (!registration) throw new Error('Submission not found');
            if (!allowAnyZone && Number(registration.zone_id) !== Number(zoneId)) throw new Error('Submission is outside your zone');
            if (actorDepartmentId && Number(registration.department_id || 0) !== actorDepartmentId) throw new Error('Submission is outside your department');
            if (!['PENDING', 'PARTIALLY_APPROVED'].includes(registration.audit_status)) throw new Error('Only pending submissions can be approved');

            const [templateRows] = await connection.execute(
                `SELECT id, form_type_id, approval_frequency, required_approvals_per_period
                 FROM form_templates WHERE id = ?`,
                [registration.template_id]
            );
            const template = templateRows[0] || null;

            const effectiveFormTypeId = registration.form_type_id || template?.form_type_id || null;

            let formType = null;
            if (effectiveFormTypeId) {
                const [formTypeRows] = await connection.execute(
                    `SELECT id, required_approvals_per_month, review_frequency, multi_stage FROM form_types WHERE id = ?`,
                    [effectiveFormTypeId]
                );
                formType = formTypeRows[0] || null;
            }

            const resolvedFrequency = formType?.review_frequency || template?.approval_frequency || 'MONTHLY';
            const cycleMonth = registration.approval_cycle_month || getCycleStartForFrequency(resolvedFrequency);
            const requiredApprovals = Math.max(
                1,
                Number(formType?.required_approvals_per_month || template?.required_approvals_per_period || 1)
            );

            let cycleCount = Number(registration.approval_progress || 0) + 1;
            if (effectiveFormTypeId) {
                const [cycleRows] = await connection.execute(
                    `SELECT id, approval_count FROM approval_cycles WHERE woreda_id = ? AND form_type_id = ? AND cycle_month = ? FOR UPDATE`,
                    [registration.woreda_id, effectiveFormTypeId, cycleMonth]
                );

                if (cycleRows[0]) {
                    cycleCount = Number(cycleRows[0].approval_count || 0) + 1;
                    const cycleStatus = cycleCount >= requiredApprovals ? 'COMPLETED' : 'IN_PROGRESS';
                    await connection.execute(
                        `UPDATE approval_cycles SET approval_count = ?, required_approvals = ?, status = ? WHERE id = ?`,
                        [cycleCount, requiredApprovals, cycleStatus, cycleRows[0].id]
                    );
                } else {
                    cycleCount = 1;
                    const cycleStatus = cycleCount >= requiredApprovals ? 'COMPLETED' : 'IN_PROGRESS';
                    await connection.execute(
                        `INSERT INTO approval_cycles (woreda_id, form_type_id, cycle_month, approval_count, required_approvals, status)
                         VALUES (?, ?, ?, ?, ?, ?)`,
                        [registration.woreda_id, effectiveFormTypeId, cycleMonth, cycleCount, requiredApprovals, cycleStatus]
                    );
                }
            }

            const newStatus = cycleCount >= requiredApprovals ? 'APPROVED' : 'PARTIALLY_APPROVED';
            const nextStage = Number(formType?.multi_stage) ? Number(registration.audit_stage || 1) + 1 : Number(registration.audit_stage || 1);

            await connection.execute(
                `UPDATE registrations
                 SET audit_status = ?, audited_by = ?, audited_at = NOW(), audit_reason = NULL,
                     approval_progress = ?, approval_cycle_month = ?, audit_stage = ?, form_type_id = ?
                 WHERE id = ?`,
                [newStatus, zoneAdminId, cycleCount, cycleMonth, nextStage, effectiveFormTypeId, registrationId]
            );

            await connection.execute(
                `INSERT INTO audit_logs (registration_id, action, previous_status, new_status, reason, acted_by)
                 VALUES (?, 'APPROVE', ?, ?, NULL, ?)`,
                [registrationId, registration.audit_status, newStatus, zoneAdminId]
            );

            await connection.commit();
            return true;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async rejectByZoneAdmin(registrationId, zoneAdminId, zoneId, reason, options = {}) {
        const allowAnyZone = !!options.allowAnyZone;
        const actorDepartmentId = options.actorDepartmentId ? Number(options.actorDepartmentId) : null;
        const trimmedReason = String(reason || '').trim();
        if (!trimmedReason) throw new Error('Rejection reason is required');

        const connection = await getConnection();
        try {
            await connection.beginTransaction();

            const [rows] = await connection.execute(
                `SELECT id, zone_id, department_id, audit_status FROM registrations WHERE id = ? FOR UPDATE`,
                [registrationId]
            );

            const registration = rows[0];
            if (!registration) throw new Error('Submission not found');
            if (!allowAnyZone && Number(registration.zone_id) !== Number(zoneId)) throw new Error('Submission is outside your zone');
            if (actorDepartmentId && Number(registration.department_id || 0) !== actorDepartmentId) throw new Error('Submission is outside your department');
            if (registration.audit_status !== 'PENDING') throw new Error('Only pending submissions can be rejected');

            await connection.execute(
                `UPDATE registrations
                 SET audit_status = 'REJECTED', audited_by = ?, audited_at = NOW(), audit_reason = ?
                 WHERE id = ?`,
                [zoneAdminId, trimmedReason, registrationId]
            );

            await connection.execute(
                `INSERT INTO audit_logs (registration_id, action, previous_status, new_status, reason, acted_by)
                 VALUES (?, 'REJECT', ?, 'REJECTED', ?, ?)`,
                [registrationId, registration.audit_status, trimmedReason, zoneAdminId]
            );

            await connection.commit();
            return true;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async bulkApproveByZoneAdminSql(ids = [], zoneAdminId, zoneId, options = {}) {
        if (!isPostgresProvider) {
            throw new Error('SQL bulk approve is only supported on postgres/supabase');
        }

        const sanitizedIds = Array.isArray(ids)
            ? ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
            : [];
        if (sanitizedIds.length === 0) {
            return { approvedCount: 0, skippedCount: 0 };
        }

        const allowAnyZone = !!options.allowAnyZone;
        const actorDepartmentId = options.actorDepartmentId ? Number(options.actorDepartmentId) : null;
        const jsonIds = JSON.stringify(sanitizedIds);

        const rows = await query(
            `SELECT approved_count, skipped_count
             FROM fn_zone_audit_bulk_approve(?::jsonb, ?, ?, ?, ?)`,
            [jsonIds, zoneAdminId, zoneId || null, actorDepartmentId, allowAnyZone]
        );

        return {
            approvedCount: Number(rows?.[0]?.approved_count || 0),
            skippedCount: Number(rows?.[0]?.skipped_count || 0),
        };
    }

    static async bulkRejectByZoneAdminSql(ids = [], zoneAdminId, zoneId, reason, options = {}) {
        if (!isPostgresProvider) {
            throw new Error('SQL bulk reject is only supported on postgres/supabase');
        }

        const sanitizedIds = Array.isArray(ids)
            ? ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0)
            : [];
        if (sanitizedIds.length === 0) {
            return { rejectedCount: 0, skippedCount: 0 };
        }

        const trimmedReason = String(reason || '').trim();
        if (!trimmedReason) throw new Error('Rejection reason is required');

        const allowAnyZone = !!options.allowAnyZone;
        const actorDepartmentId = options.actorDepartmentId ? Number(options.actorDepartmentId) : null;
        const jsonIds = JSON.stringify(sanitizedIds);

        const rows = await query(
            `SELECT rejected_count, skipped_count
             FROM fn_zone_audit_bulk_reject(?::jsonb, ?, ?, ?, ?, ?)`,
            [jsonIds, zoneAdminId, zoneId || null, actorDepartmentId, allowAnyZone, trimmedReason]
        );

        return {
            rejectedCount: Number(rows?.[0]?.rejected_count || 0),
            skippedCount: Number(rows?.[0]?.skipped_count || 0),
        };
    }

    static async createWoredaSubmission({ templateId, title = '', data = {}, attachments = [], auditStatus = 'PENDING' }, actor) {
        const safeStatus = auditStatus === 'DRAFT' ? 'DRAFT' : 'PENDING';
        const actorId = actor?.id;
        const actorZoneId = actor?.zone_id ?? null;
        const actorWoredaId = actor?.woreda_id ?? null;
        const actorDepartmentId = actor?.department_id ?? null;

        if (!actorId || !actorWoredaId) throw new Error('Invalid woreda admin context');
        if (!actorDepartmentId) throw new Error('Woreda admin is missing department assignment');
        if (!templateId) throw new Error('templateId is required');

        const templateRows = await query(
            `SELECT form_type_id, approval_frequency, required_approvals_per_period FROM form_templates WHERE id = ?`,
            [templateId]
        );
        if (!templateRows[0]) throw new Error('Template not found');
        const formTypeId = templateRows[0].form_type_id || null;
        const cycleMonth = getCycleStartForFrequency(templateRows[0].approval_frequency || 'MONTHLY');

        const { customFields } = toSnakeCase({ ...data, templateId });
        const mergedCustomFields = {
            ...customFields,
            __submission_title: title || null,
            __attachments: Array.isArray(attachments) ? attachments : [],
        };

        const sql = `
            INSERT INTO registrations (
                template_id, form_type_id, created_by, zone_id, woreda_id, department_id,
                custom_fields, audit_status, approval_progress, approval_cycle_month, version_no
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 1)
        `;

        const result = await query(sql, [
            templateId,
            formTypeId,
            actorId,
            actorZoneId,
            actorWoredaId,
            actorDepartmentId,
            JSON.stringify(mergedCustomFields),
            safeStatus,
            cycleMonth,
        ]);

        return result.insertId;
    }

    static async getWoredaSubmissions({ page = 1, limit = 10, status = 'ALL', search = '', zoneId = null, woredaId = null }, actor) {
        const safePage = Math.max(1, Number(page) || 1);
        const safeLimit = Math.max(1, Math.min(100, Number(limit) || 10));
        const offset = (safePage - 1) * safeLimit;
        const isPostgres = config.db.provider === 'supabase' || config.db.provider === 'postgres';

        const isSuperAdmin = actor?.role === 'superadmin';
        let whereClause = '1=1';
        const params = [];

        if (isSuperAdmin) {
            if (zoneId) {
                whereClause += ' AND r.zone_id = ?';
                params.push(Number(zoneId));
            }
            if (woredaId) {
                whereClause += ' AND r.woreda_id = ?';
                params.push(Number(woredaId));
            }
        } else {
            whereClause += ' AND r.created_by = ? AND r.woreda_id = ?';
            params.push(actor.id, actor.woreda_id);
        }

        if (status && status !== 'ALL') {
            whereClause += ' AND r.audit_status = ?';
            params.push(status);
        }

        if (search) {
            if (isPostgres) {
                whereClause += ` AND (
                    CAST(r.id AS TEXT) LIKE ?
                    OR ft.template_name LIKE ?
                    OR COALESCE(r.custom_fields::jsonb ->> '__submission_title', '') LIKE ?
                )`;
            } else {
                whereClause += ` AND (
                    CAST(r.id AS CHAR) LIKE ?
                    OR ft.template_name LIKE ?
                    OR JSON_UNQUOTE(JSON_EXTRACT(r.custom_fields, '$.__submission_title')) LIKE ?
                )`;
            }
            params.push(`%${search}%`, `%${search}%`, `%${search}%`);
        }

        const sql = `
            SELECT
                r.*,
                ft.template_name,
                w.name AS woreda_name,
                auditor.name AS audited_by_name
            FROM registrations r
            LEFT JOIN form_templates ft ON ft.id = r.template_id
            LEFT JOIN woredas w ON w.id = r.woreda_id
            LEFT JOIN users auditor ON auditor.id = r.audited_by
            WHERE ${whereClause}
            ORDER BY r.created_at DESC
            LIMIT ? OFFSET ?
        `;

        const countSql = `
            SELECT COUNT(*) AS total
            FROM registrations r
            LEFT JOIN form_templates ft ON ft.id = r.template_id
            WHERE ${whereClause}
        `;

        const [rows, countRows] = await Promise.all([
            query(sql, [...params, safeLimit, offset]),
            query(countSql, params),
        ]);

        const data = rows.map((row) => {
            const mapped = toCamelCase(row);
            const custom = row.custom_fields
                ? (typeof row.custom_fields === 'string' ? JSON.parse(row.custom_fields) : row.custom_fields)
                : {};

            return {
                ...mapped,
                templateName: row.template_name,
                woredaName: row.woreda_name,
                auditedByName: row.audited_by_name || null,
                title: custom?.__submission_title || null,
                attachments: custom?.__attachments || [],
                versionNo: row.version_no || 1,
                parentSubmissionId: row.parent_submission_id || null,
            };
        });

        const total = Number(countRows[0]?.total || 0);
        return {
            data,
            pagination: {
                page: safePage,
                limit: safeLimit,
                total,
                totalPages: Math.ceil(total / safeLimit),
            },
        };
    }

    static async getWoredaSubmissionById(id, actor) {
        const isSuperAdmin = actor?.role === 'superadmin';
        const sql = `
            SELECT
                r.*,
                ft.template_name,
                w.name AS woreda_name,
                auditor.name AS audited_by_name
            FROM registrations r
            LEFT JOIN form_templates ft ON ft.id = r.template_id
            LEFT JOIN woredas w ON w.id = r.woreda_id
            LEFT JOIN users auditor ON auditor.id = r.audited_by
            WHERE r.id = ?
              ${isSuperAdmin ? '' : 'AND r.created_by = ? AND r.woreda_id = ?'}
            LIMIT 1
        `;
        const params = isSuperAdmin ? [id] : [id, actor.id, actor.woreda_id];
        const rows = await query(sql, params);
        if (!rows[0]) return null;

        const row = rows[0];
        const mapped = toCamelCase(row);
        const custom = row.custom_fields
            ? (typeof row.custom_fields === 'string' ? JSON.parse(row.custom_fields) : row.custom_fields)
            : {};

        return {
            ...mapped,
            templateName: row.template_name,
            woredaName: row.woreda_name,
            auditedByName: row.audited_by_name || null,
            title: custom?.__submission_title || null,
            attachments: custom?.__attachments || [],
            versionNo: row.version_no || 1,
            parentSubmissionId: row.parent_submission_id || null,
        };
    }

    static async updateWoredaDraft(id, { title = '', data = {}, attachments = [] }, actor) {
        const existing = await this.getWoredaSubmissionById(id, actor);
        if (!existing) throw new Error('Submission not found');
        if (existing.auditStatus !== 'DRAFT') throw new Error('Only draft submissions can be edited');

        const { customFields } = toSnakeCase(data);

        const fields = [];
        const values = [];

        const existingCustom = existing.customFields || {};
        const mergedCustom = {
            ...existingCustom,
            ...customFields,
            __submission_title: title || null,
            __attachments: Array.isArray(attachments) ? attachments : [],
        };
        fields.push('custom_fields = ?');
        values.push(JSON.stringify(mergedCustom));

        if (fields.length === 0) return false;

        const sql = `UPDATE registrations SET ${fields.join(', ')} WHERE id = ? AND created_by = ? AND woreda_id = ? AND audit_status = 'DRAFT'`;
        const result = await query(sql, [...values, id, actor.id, actor.woreda_id]);
        return result.affectedRows > 0;
    }

    static async resubmitRejected(id, { title = '', data = {}, attachments = [] }, actor) {
        const connection = await getConnection();
        try {
            await connection.beginTransaction();
            const [rows] = await connection.execute(
                `SELECT * FROM registrations WHERE id = ? AND created_by = ? AND woreda_id = ? FOR UPDATE`,
                [id, actor.id, actor.woreda_id]
            );
            const existing = rows[0];
            if (!existing) throw new Error('Submission not found');
            if (existing.audit_status !== 'REJECTED') throw new Error('Only rejected submissions can be resubmitted');

            const existingCustom = existing.custom_fields
                ? (typeof existing.custom_fields === 'string' ? JSON.parse(existing.custom_fields) : existing.custom_fields)
                : {};
            const { customFields } = toSnakeCase(data);

            const parentSubmissionId = existing.parent_submission_id || existing.id;
            const nextVersion = Number(existing.version_no || 1) + 1;

            const mergedCustom = {
                ...existingCustom,
                ...customFields,
                __submission_title: title || existingCustom?.__submission_title || null,
                __attachments: Array.isArray(attachments) ? attachments : (existingCustom?.__attachments || []),
            };

            const [insertResult] = await connection.execute(
                `INSERT INTO registrations (
                    template_id, form_type_id, created_by, zone_id, woreda_id, department_id, custom_fields,
                    audit_status, audited_by, audited_at, audit_reason, parent_submission_id, version_no, approval_progress, approval_cycle_month, audit_stage
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', NULL, NULL, NULL, ?, ?, 0, ?, 1)`,
                [
                    existing.template_id,
                    existing.form_type_id,
                    existing.created_by,
                    existing.zone_id,
                    existing.woreda_id,
                    existing.department_id,
                    JSON.stringify(mergedCustom),
                    parentSubmissionId,
                    nextVersion,
                    existing.approval_cycle_month || getCycleStartForFrequency('MONTHLY'),
                ]
            );

            await connection.commit();
            return insertResult.insertId;
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    }

    static async getZoneReliability(zoneId) {
        const sql = `
            SELECT
                w.id AS woreda_id,
                w.name AS woreda_name,
                COALESCE(SUM(CASE WHEN r.audit_status IN ('APPROVED','REJECTED') THEN 1 ELSE 0 END), 0) AS total_audited,
                COALESCE(SUM(CASE WHEN r.audit_status = 'APPROVED' THEN 1 ELSE 0 END), 0) AS approved_count,
                COALESCE(SUM(CASE WHEN r.audit_status = 'REJECTED' THEN 1 ELSE 0 END), 0) AS rejected_count,
                COALESCE(
                    ROUND(
                        (
                            (
                                COALESCE(SUM(CASE WHEN r.audit_status = 'APPROVED' THEN 1 ELSE 0 END), 0) * 1.0
                                - COALESCE(SUM(CASE WHEN r.audit_status = 'REJECTED' THEN 1 ELSE 0 END), 0) * 0.5
                            )
                            / NULLIF(COALESCE(SUM(CASE WHEN r.audit_status IN ('APPROVED','REJECTED') THEN 1 ELSE 0 END), 0), 0)
                        ) * 100
                    , 2)
                , 0) AS reliability_score
            FROM woredas w
            LEFT JOIN registrations r ON r.woreda_id = w.id AND r.zone_id = ?
            WHERE w.zone_id = ? AND w.is_active = TRUE
            GROUP BY w.id, w.name
            ORDER BY reliability_score DESC, total_audited DESC, w.name ASC
        `;

        const rows = await query(sql, [zoneId, zoneId]);
        const cycleRows = await query(
            `SELECT
                ac.woreda_id,
                COUNT(*) AS expected_cycles,
                SUM(CASE WHEN ac.status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_cycles
             FROM approval_cycles ac
             INNER JOIN woredas w ON w.id = ac.woreda_id
             WHERE w.zone_id = ?
             GROUP BY ac.woreda_id`,
            [zoneId]
        );
        const cycleMap = new Map(cycleRows.map((r) => [Number(r.woreda_id), r]));

        return rows.map((row) => {
            const cycle = cycleMap.get(Number(row.woreda_id));
            const expectedCycles = Number(cycle?.expected_cycles || 0);
            const completedCycles = Number(cycle?.completed_cycles || 0);
            const complianceFactor = expectedCycles > 0 ? (completedCycles / expectedCycles) : 1;
            const weightedScore = Number(row.reliability_score || 0) * complianceFactor;
            return {
            woredaId: row.woreda_id,
            woredaName: row.woreda_name,
            totalAudited: Number(row.total_audited || 0),
            approved: Number(row.approved_count || 0),
            rejected: Number(row.rejected_count || 0),
            reliabilityScore: Number(row.reliability_score || 0),
            complianceFactor: Number(complianceFactor.toFixed(2)),
            finalScore: Number(weightedScore.toFixed(2)),
            expectedCycles,
            completedCycles,
        };
        });
    }

    static async getZoneReliabilityByWoreda(zoneId, woredaId) {
        const sql = `
            SELECT
                w.id AS woreda_id,
                w.name AS woreda_name,
                COALESCE(SUM(CASE WHEN r.audit_status IN ('APPROVED','REJECTED') THEN 1 ELSE 0 END), 0) AS total_audited,
                COALESCE(SUM(CASE WHEN r.audit_status = 'APPROVED' THEN 1 ELSE 0 END), 0) AS approved_count,
                COALESCE(SUM(CASE WHEN r.audit_status = 'REJECTED' THEN 1 ELSE 0 END), 0) AS rejected_count,
                COALESCE(
                    ROUND(
                        (
                            (
                                COALESCE(SUM(CASE WHEN r.audit_status = 'APPROVED' THEN 1 ELSE 0 END), 0) * 1.0
                                - COALESCE(SUM(CASE WHEN r.audit_status = 'REJECTED' THEN 1 ELSE 0 END), 0) * 0.5
                            )
                            / NULLIF(COALESCE(SUM(CASE WHEN r.audit_status IN ('APPROVED','REJECTED') THEN 1 ELSE 0 END), 0), 0)
                        ) * 100
                    , 2)
                , 0) AS reliability_score
            FROM woredas w
            LEFT JOIN registrations r ON r.woreda_id = w.id AND r.zone_id = ?
            WHERE w.zone_id = ? AND w.id = ?
            GROUP BY w.id, w.name
            LIMIT 1
        `;

        const rows = await query(sql, [zoneId, zoneId, woredaId]);
        if (!rows[0]) return null;
        const row = rows[0];
        const cycleRows = await query(
            `SELECT
                COUNT(*) AS expected_cycles,
                SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_cycles
             FROM approval_cycles
             WHERE woreda_id = ?`,
            [woredaId]
        );
        const expectedCycles = Number(cycleRows[0]?.expected_cycles || 0);
        const completedCycles = Number(cycleRows[0]?.completed_cycles || 0);
        const complianceFactor = expectedCycles > 0 ? (completedCycles / expectedCycles) : 1;
        const finalScore = Number(row.reliability_score || 0) * complianceFactor;
        return {
            woredaId: row.woreda_id,
            woredaName: row.woreda_name,
            totalAudited: Number(row.total_audited || 0),
            approved: Number(row.approved_count || 0),
            rejected: Number(row.rejected_count || 0),
            reliabilityScore: Number(row.reliability_score || 0),
            complianceFactor: Number(complianceFactor.toFixed(2)),
            finalScore: Number(finalScore.toFixed(2)),
            expectedCycles,
            completedCycles,
        };
    }

    static async getZoneApprovalCycleMonitoring(zoneId) {
        const sql = `
            SELECT
                ac.id,
                ac.woreda_id,
                w.name AS woreda_name,
                ac.form_type_id,
                ft.name AS form_type_name,
                ac.cycle_month,
                ac.approval_count,
                ac.required_approvals,
                ac.status
            FROM approval_cycles ac
            INNER JOIN woredas w ON w.id = ac.woreda_id
            INNER JOIN form_types ft ON ft.id = ac.form_type_id
            WHERE w.zone_id = ?
            ORDER BY w.name ASC, ft.name ASC, ac.cycle_month DESC
        `;
        const rows = await query(sql, [zoneId]);
        return rows.map((row) => ({
            id: row.id,
            woredaId: row.woreda_id,
            woredaName: row.woreda_name,
            formTypeId: row.form_type_id,
            formTypeName: row.form_type_name,
            cycleMonth: row.cycle_month,
            approvalCount: Number(row.approval_count || 0),
            requiredApprovals: Number(row.required_approvals || 0),
            status: row.status,
        }));
    }

    static async getZoneApprovalCycleMonitoringByTemplateGroup(zoneId) {
        const isPostgres = config.db.provider === 'supabase' || config.db.provider === 'postgres';
        const monthExpr = isPostgres
            ? `DATE_TRUNC('month', al.acted_at)::date`
            : `DATE_FORMAT(al.acted_at, '%Y-%m-01')`;

        const buildSql = ({ includeTemplateGroups }) => `
            SELECT
                r.woreda_id,
                w.name AS woreda_name,
                ft.group_id,
                ${includeTemplateGroups ? 'tg.group_name' : 'NULL'} AS group_name,
                ${monthExpr} AS cycle_month,
                COUNT(*) AS approval_count,
                MAX(GREATEST(1, COALESCE(ft.required_approvals_per_period, 1))) AS required_approvals
            FROM audit_logs al
            INNER JOIN registrations r ON r.id = al.registration_id
            INNER JOIN woredas w ON w.id = r.woreda_id
            INNER JOIN form_templates ft ON ft.id = r.template_id
            ${includeTemplateGroups ? 'LEFT JOIN template_groups tg ON tg.id = ft.group_id' : ''}
            WHERE w.zone_id = ?
              AND al.action = 'APPROVE'
              AND ft.group_id IS NOT NULL
            GROUP BY r.woreda_id, w.name, ft.group_id, ${includeTemplateGroups ? 'tg.group_name' : 'ft.group_id'}, ${monthExpr}
            ORDER BY w.name ASC, ${includeTemplateGroups ? 'tg.group_name' : 'ft.group_id'} ASC, ${monthExpr} DESC
        `;

        try {
            const rows = await query(buildSql({ includeTemplateGroups: true }), [zoneId]);
            return rows.map((row) => ({
                id: `${row.woreda_id}-${row.group_id}-${row.cycle_month}`,
                woredaId: row.woreda_id,
                woredaName: row.woreda_name,
                groupId: row.group_id,
                groupName: row.group_name,
                cycleMonth: row.cycle_month,
                approvalCount: Number(row.approval_count || 0),
                requiredApprovals: Number(row.required_approvals || 0),
                status: Number(row.approval_count || 0) >= Number(row.required_approvals || 0) ? 'COMPLETED' : 'IN_PROGRESS',
            }));
        } catch (error) {
            if (isPostgres && error?.code === '42P01' && String(error?.message || '').includes('template_groups')) {
                const rows = await query(buildSql({ includeTemplateGroups: false }), [zoneId]);
                return rows.map((row) => ({
                    id: `${row.woreda_id}-${row.group_id}-${row.cycle_month}`,
                    woredaId: row.woreda_id,
                    woredaName: row.woreda_name,
                    groupId: row.group_id,
                    groupName: null,
                    cycleMonth: row.cycle_month,
                    approvalCount: Number(row.approval_count || 0),
                    requiredApprovals: Number(row.required_approvals || 0),
                    status: Number(row.approval_count || 0) >= Number(row.required_approvals || 0) ? 'COMPLETED' : 'IN_PROGRESS',
                }));
            }
            throw error;
        }
    }
}

export default Registration;
