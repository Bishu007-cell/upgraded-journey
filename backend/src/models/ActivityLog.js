import { query } from '../config/database.js';
import logger from '../utils/logger.js';
import { config } from '../config/env.js';

let cachedTableMeta = null;

const isPostgres = config.db.provider === 'postgres' || config.db.provider === 'supabase';

const loadTableMeta = async () => {
    if (cachedTableMeta) return cachedTableMeta;

    const candidateTables = ['user_activity_logs', 'activity_logs'];
    const tableCandidatesSql = isPostgres
        ? `
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = 'public'
              AND table_name IN (?, ?)
        `
        : `
            SELECT table_name
            FROM information_schema.tables
            WHERE table_schema = DATABASE()
              AND table_name IN (?, ?)
        `;

    const tableRows = await query(tableCandidatesSql, candidateTables);

    const selectedTable = candidateTables.find((name) => tableRows.some((r) => r.table_name === name));
    if (!selectedTable) {
        throw new Error('No activity log table found (expected user_activity_logs or activity_logs).');
    }

    const columnsSql = isPostgres
        ? `
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = ?
        `
        : `
            SELECT column_name
            FROM information_schema.columns
            WHERE table_schema = DATABASE() AND table_name = ?
        `;

    const columnRows = await query(columnsSql, [selectedTable]);
    const columns = new Set(columnRows.map((r) => r.column_name));
    cachedTableMeta = { table: selectedTable, columns };
    return cachedTableMeta;
};

export class ActivityLog {
    static async create({ userId, action, resourceType = null, resourceId = null, resourceName = null, details = null, ipAddress = null, userAgent = null }) {
        try {
            const meta = await loadTableMeta();
            const cols = [];
            const vals = [];

            if (meta.columns.has('user_id')) { cols.push('user_id'); vals.push(userId); }
            else if (meta.columns.has('created_by')) { cols.push('created_by'); vals.push(userId); }
            if (meta.columns.has('action')) { cols.push('action'); vals.push(action); }
            if (meta.columns.has('resource_type')) { cols.push('resource_type'); vals.push(resourceType); }
            if (meta.columns.has('resource_id')) { cols.push('resource_id'); vals.push(resourceId); }
            if (meta.columns.has('resource_name')) { cols.push('resource_name'); vals.push(resourceName); }
            const detailsJson = details ? JSON.stringify(details) : null;
            if (meta.columns.has('details')) { cols.push('details'); vals.push(detailsJson); }
            if (meta.columns.has('ip_address')) { cols.push('ip_address'); vals.push(ipAddress); }
            if (meta.columns.has('user_agent')) { cols.push('user_agent'); vals.push(userAgent); }

            if (cols.length === 0) return null;
            const placeholders = cols.map(() => '?').join(', ');
            const sql = `INSERT INTO ${meta.table} (${cols.join(', ')}) VALUES (${placeholders})`;
            const result = await query(sql, vals);
            return result.insertId;
        } catch (error) {
            logger.error('Error creating activity log:', error);
            // Don't throw - logging failures shouldn't break the app
            return null;
        }
    }

    static async getAll(filters = {}) {
        const {
            page = 1,
            limit = 50,
            userId = null,
            action = null,
            startDate = null,
            endDate = null,
            search = '',
            viewerRole = null,
            viewerId = null,
            viewerZoneId = null,
            viewerDepartmentId = null,
        } = filters;
        const offset = (page - 1) * limit;

        const meta = await loadTableMeta();
        const userJoinKey = meta.columns.has('user_id')
            ? 'al.user_id'
            : (meta.columns.has('created_by') ? 'al.created_by' : null);
        const userRefCol = meta.columns.has('user_id')
            ? 'user_id'
            : (meta.columns.has('created_by') ? 'created_by' : null);
        const userRefExpr = userRefCol ? `al.${userRefCol}` : null;
        const actionCol = meta.columns.has('action') ? 'action' : null;
        const createdAtCol = meta.columns.has('created_at') ? 'created_at' : null;

        let sql = `
            SELECT 
                al.*,
                u.name as user_name,
                u.email as user_email
            FROM ${meta.table} al
            ${userJoinKey ? `LEFT JOIN users u ON ${userJoinKey} = u.id` : 'LEFT JOIN users u ON 1=0'}
            WHERE 1=1
        `;
        const params = [];        

        if (viewerRole === 'admin') {
            const hasScopedUnit = Boolean(viewerZoneId) && Boolean(viewerDepartmentId);
            if (hasScopedUnit) {
                sql += ' AND ((u.zone_id = ? AND u.department_id = ?) OR u.id = ?)';
                params.push(viewerZoneId, viewerDepartmentId, viewerId || 0);
            } else {
                sql += ' AND u.id = ?';
                params.push(viewerId || 0);
            }
        } else if (viewerRole && viewerRole !== 'superadmin') {
            sql += ' AND u.id = ?';
            params.push(viewerId || 0);
        }

        if (userId && userRefCol) {
            sql += ` AND al.${userRefCol} = ?`;
            params.push(userId);
        }

        if (action && actionCol) {
            sql += ` AND al.${actionCol} LIKE ?`;
            params.push(`%${action}%`);
        }

        if (startDate && createdAtCol) {
            sql += ` AND al.${createdAtCol} >= ?`;
            params.push(startDate);
        }

        if (endDate && createdAtCol) {
            sql += ` AND al.${createdAtCol} <= ?`;
            params.push(endDate);
        }

        if (search) {
            sql += ` AND (
                u.name LIKE ?
                OR u.email LIKE ?
                ${actionCol ? ` OR al.${actionCol} LIKE ?` : ''}
                ${meta.columns.has('resource_type') ? ' OR al.resource_type LIKE ?' : ''}
                ${meta.columns.has('resource_name') ? ' OR al.resource_name LIKE ?' : ''}
            )`;
            const searchPattern = `%${search}%`;
            params.push(searchPattern, searchPattern);
            if (actionCol) params.push(searchPattern);
            if (meta.columns.has('resource_type')) params.push(searchPattern);
            if (meta.columns.has('resource_name')) params.push(searchPattern);
        }

        if (createdAtCol) {
            sql += ` ORDER BY al.${createdAtCol} DESC`;
        }
        sql += ` LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`;

        try {
            const results = await query(sql, params);

            // Get total count
            let countSql = `SELECT COUNT(*) as total FROM ${meta.table} al WHERE 1=1`;
            const countParams = [];

            if (viewerRole === 'admin') {
                const hasScopedUnit = Boolean(viewerZoneId) && Boolean(viewerDepartmentId);
                countSql += userRefExpr ? ` AND EXISTS (SELECT 1 FROM users u WHERE u.id = ${userRefExpr}`
                    : ' AND 1=0';
                if (userRefExpr) {
                    if (hasScopedUnit) {
                        countSql += ' AND ((u.zone_id = ? AND u.department_id = ?) OR u.id = ?)';
                        countParams.push(viewerZoneId, viewerDepartmentId, viewerId || 0);
                    } else {
                        countSql += ' AND u.id = ?';
                        countParams.push(viewerId || 0);
                    }
                    countSql += ')';
                }
            } else if (viewerRole && viewerRole !== 'superadmin') {
                countSql += userRefCol ? ` AND al.${userRefCol} = ?` : ' AND 1=0';
                if (userRefCol) countParams.push(viewerId || 0);
            }

            if (userId && userRefCol) {
                countSql += ` AND al.${userRefCol} = ?`;
                countParams.push(userId);
            }

            if (action && actionCol) {
                countSql += ` AND al.${actionCol} LIKE ?`;
                countParams.push(`%${action}%`);
            }

            if (startDate && createdAtCol) {
                countSql += ` AND al.${createdAtCol} >= ?`;
                countParams.push(startDate);
            }

            if (endDate && createdAtCol) {
                countSql += ` AND al.${createdAtCol} <= ?`;
                countParams.push(endDate);
            }

            if (search) {
                countSql += ` AND (
                    EXISTS (
                    SELECT 1
                    FROM users u
                    WHERE u.id = ${userRefExpr || 'NULL'}
                      AND (
                        u.name LIKE ?
                        OR u.email LIKE ?
                      )
                    )
                    ${actionCol ? ` OR al.${actionCol} LIKE ?` : ''}
                    ${meta.columns.has('resource_type') ? ' OR al.resource_type LIKE ?' : ''}
                    ${meta.columns.has('resource_name') ? ' OR al.resource_name LIKE ?' : ''}
                )`;
                const searchPattern = `%${search}%`;
                countParams.push(searchPattern, searchPattern);
                if (actionCol) countParams.push(searchPattern);
                if (meta.columns.has('resource_type')) countParams.push(searchPattern);
                if (meta.columns.has('resource_name')) countParams.push(searchPattern);
            }

            const countResult = await query(countSql, countParams);
            const total = countResult[0].total;

            return {
                data: results,
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total,
                    totalPages: Math.ceil(total / limit)
                }
            };
        } catch (error) {
            logger.error('Error fetching activity logs:', error);
            throw error;
        }
    }

    static async getByUserId(userId, limit = 50) {
        return this.getAll({ userId, limit });
    }
}

export default ActivityLog;
