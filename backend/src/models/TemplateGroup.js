import { query } from '../config/database.js';
import { config } from '../config/env.js';

const isPostgres = config.db.provider === 'supabase' || config.db.provider === 'postgres';
const isMissingRelationError = (error, relation) =>
    isPostgres && error?.code === '42P01' && String(error?.message || '').includes(relation);

export class TemplateGroup {
    static async getAll(userId = null, userRole = null, scope = {}) {
        let sql = `
            SELECT tg.*, u.name AS created_by_name
            FROM template_groups tg
            LEFT JOIN users u ON u.id = tg.created_by
            WHERE tg.is_active = TRUE
        `;
        const params = [];

        if (userRole === 'superadmin') {
            if (userId) {
                sql += ' AND tg.created_by = ?';
                params.push(userId);
            }
        } else if (userRole === 'admin') {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ' AND tg.zone_id = ? AND tg.department_id = ?';
                params.push(scope.zoneId, scope.departmentId);
            }
        } else if (scope?.woredaId) {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ' AND tg.zone_id = ? AND (tg.woreda_id = ? OR tg.woreda_id IS NULL) AND tg.department_id = ?';
                params.push(scope.zoneId, scope.woredaId, scope.departmentId);
            }
        } else if (scope?.zoneId) {
            sql += ' AND (tg.created_by = ? OR (tg.zone_id = ? AND tg.woreda_id IS NULL))';
            params.push(userId, scope.zoneId);
            if (scope?.departmentId) {
                sql += ' AND (tg.department_id = ? OR tg.department_id IS NULL)';
                params.push(scope.departmentId);
            }
        } else if (userId) {
            sql += ' AND tg.created_by = ?';
            params.push(userId);
        }

        sql += ' ORDER BY tg.group_name ASC';
        try {
            return await query(sql, params);
        } catch (error) {
            if (isMissingRelationError(error, 'template_groups')) {
                return [];
            }
            throw error;
        }
    }

    static async getById(id, userId = null, userRole = null, scope = {}) {
        let sql = `
            SELECT tg.*, u.name AS created_by_name
            FROM template_groups tg
            LEFT JOIN users u ON u.id = tg.created_by
            WHERE tg.id = ? AND tg.is_active = TRUE
        `;
        const params = [id];

        if (userRole === 'superadmin') {
            // unrestricted
        } else if (userRole === 'admin') {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ' AND tg.zone_id = ? AND tg.department_id = ?';
                params.push(scope.zoneId, scope.departmentId);
            }
        } else if (scope?.woredaId) {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ' AND tg.zone_id = ? AND (tg.woreda_id = ? OR tg.woreda_id IS NULL) AND tg.department_id = ?';
                params.push(scope.zoneId, scope.woredaId, scope.departmentId);
            }
        } else if (scope?.zoneId) {
            sql += ' AND (tg.created_by = ? OR (tg.zone_id = ? AND tg.woreda_id IS NULL))';
            params.push(userId, scope.zoneId);
            if (scope?.departmentId) {
                sql += ' AND (tg.department_id = ? OR tg.department_id IS NULL)';
                params.push(scope.departmentId);
            }
        } else if (userId) {
            sql += ' AND tg.created_by = ?';
            params.push(userId);
        }

        try {
            const rows = await query(sql, params);
            return rows[0] || null;
        } catch (error) {
            if (isMissingRelationError(error, 'template_groups')) {
                return null;
            }
            throw error;
        }
    }

    static async create(data, user) {
        const sql = `
            INSERT INTO template_groups (group_name, description, created_by, zone_id, woreda_id, department_id, is_active)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `;
        const result = await query(sql, [
            String(data.groupName || '').trim(),
            data.description || null,
            user.id,
            user.zone_id || null,
            user.woreda_id || null,
            user.department_id || null,
            data.isActive !== undefined ? !!data.isActive : true,
        ]);
        return result.insertId;
    }

    static async update(id, data, user, userRole = null) {
        let sql = `
            UPDATE template_groups
            SET group_name = ?, description = ?, is_active = ?, updated_at = NOW()
            WHERE id = ?
        `;
        const params = [
            String(data.groupName || '').trim(),
            data.description || null,
            data.isActive !== undefined ? !!data.isActive : true,
            id,
        ];

        if (userRole === 'admin') {
            if (!user.zone_id || !user.department_id) {
                sql += ' AND 1=0';
            } else {
                sql += ' AND zone_id = ? AND department_id = ?';
                params.push(user.zone_id, user.department_id);
            }
        } else if (userRole !== 'superadmin') {
            sql += ' AND created_by = ?';
            params.push(user.id);
        }

        const result = await query(sql, params);
        return result.affectedRows > 0;
    }

    static async softDelete(id, user, userRole = null) {
        let sql = `
            UPDATE template_groups
            SET is_active = FALSE, updated_at = NOW()
            WHERE id = ?
        `;
        const params = [id];

        if (userRole === 'admin') {
            if (!user.zone_id || !user.department_id) {
                sql += ' AND 1=0';
            } else {
                sql += ' AND zone_id = ? AND department_id = ?';
                params.push(user.zone_id, user.department_id);
            }
        } else if (userRole !== 'superadmin') {
            sql += ' AND created_by = ?';
            params.push(user.id);
        }

        const result = await query(sql, params);
        return result.affectedRows > 0;
    }

    static async existsNameInScope(groupName, user) {
        const normalized = String(groupName || '').trim();
        if (!normalized) return null;

        const sql = isPostgres
            ? `
                SELECT id
                FROM template_groups
                WHERE LOWER(group_name) = LOWER(?)
                  AND created_by IS NOT DISTINCT FROM ?
                  AND zone_id IS NOT DISTINCT FROM ?
                  AND woreda_id IS NOT DISTINCT FROM ?
                  AND department_id IS NOT DISTINCT FROM ?
                  AND is_active = TRUE
                LIMIT 1
            `
            : `
                SELECT id
                FROM template_groups
                WHERE LOWER(group_name) = LOWER(?)
                  AND (created_by <=> ?)
                  AND (zone_id <=> ?)
                  AND (woreda_id <=> ?)
                  AND (department_id <=> ?)
                  AND is_active = TRUE
                LIMIT 1
            `;

        const rows = await query(sql, [
            normalized,
            user.id || null,
            user.zone_id || null,
            user.woreda_id || null,
            user.department_id || null,
        ]);
        return rows[0] || null;
    }
}

export default TemplateGroup;
