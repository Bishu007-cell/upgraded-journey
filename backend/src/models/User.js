import { query } from '../config/database.js';
import logger from '../utils/logger.js';

export class User {
        static async create({ email = null, phoneNumber = null, passwordHash, name, role = 'user', zoneId = null, woredaId = null, departmentId = null, createdBy = null }) {
        const sql = `
            INSERT INTO users (email, phone_number, password_hash, name, role, zone_id, woreda_id, department_id, created_by)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

        try {
                        const result = await query(sql, [email, phoneNumber, passwordHash, name, role, zoneId, woredaId, departmentId, createdBy]);
                        logger.info(`User created: ${email || phoneNumber}`);
            return result.insertId;
        } catch (error) {
            logger.error('Error creating user:', error);
            throw error;
        }
    }

    static async findByEmail(email) {
        const sql = 'SELECT * FROM users WHERE email = ?';

        try {
            const results = await query(sql, [email]);
            return results[0] || null;
        } catch (error) {
            logger.error('Error finding user by email:', error);
            throw error;
        }
    }

    static async findByPhone(phoneNumber) {
        const results = await query('SELECT * FROM users WHERE phone_number = ?', [phoneNumber]);
        return results[0] || null;
    }

    static async findByIdentifier(identifier) {
        const normalized = String(identifier || '').trim();
        if (normalized.includes('@')) return this.findByEmail(normalized.toLowerCase());
        return this.findByPhone(normalized);
    }

    static async findById(id) {
        const sql = `
            SELECT id, email, phone_number, name, role, is_active, zone_id, woreda_id, department_id, created_at
            FROM users
            WHERE id = ?
        `;

        try {
            const results = await query(sql, [id]);
            return results[0] || null;
        } catch (error) {
            logger.error('Error finding user by ID:', error);
            throw error;
        }
    }

    static async getAll(filters = {}) {
        const {
            page = 1,
            limit = 20,
            role = null,
            isActive = null,
            search = '',
            zoneId = null,
            woredaId = null,
            departmentId = null,
            includeSuperadmin = true,
            viewerRole = null,
            viewerId = null,
            viewerZoneId = null,
            viewerDepartmentId = null,
        } = filters;
        const offset = (page - 1) * limit;

        let sql = `
            SELECT id, email, name, role, is_active, last_login, zone_id, woreda_id, department_id, created_by, created_at
            FROM users
            WHERE 1=1
        `;
        const params = [];

        if (viewerRole === 'admin') {
            const hasScopedUnit = Boolean(viewerZoneId) && Boolean(viewerDepartmentId);
            if (hasScopedUnit) {
                sql += ' AND ((zone_id = ? AND department_id = ?) OR created_by = ?)';
                params.push(viewerZoneId, viewerDepartmentId, viewerId || 0);
            } else {
                sql += ' AND created_by = ?';
                params.push(viewerId || 0);
            }
        }

        if (role) {
            sql += ' AND role = ?';
            params.push(role);
        }

        if (isActive !== null && isActive !== '') {
            sql += ' AND is_active = ?';
            params.push(isActive === 'true');
        }

        if (search) {
            sql += ' AND (name LIKE ? OR email LIKE ?)';
            const searchPattern = `%${search}%`;
            params.push(searchPattern, searchPattern);
        }

        if (zoneId) {
            sql += ' AND zone_id = ?';
            params.push(zoneId);
        }

        if (woredaId) {
            sql += ' AND woreda_id = ?';
            params.push(woredaId);
        }

        if (departmentId) {
            sql += ' AND department_id = ?';
            params.push(departmentId);
        }

        if (!includeSuperadmin) {
            sql += " AND role != 'superadmin'";
        }

        sql += ' ORDER BY created_at DESC';
        sql += ` LIMIT ${parseInt(limit)} OFFSET ${parseInt(offset)}`;

        try {
            const results = await query(sql, params);

            // Get total count
            let countSql = 'SELECT COUNT(*) as total FROM users WHERE 1=1';
            const countParams = [];

            if (viewerRole === 'admin') {
                const hasScopedUnit = Boolean(viewerZoneId) && Boolean(viewerDepartmentId);
                if (hasScopedUnit) {
                    countSql += ' AND ((zone_id = ? AND department_id = ?) OR created_by = ?)';
                    countParams.push(viewerZoneId, viewerDepartmentId, viewerId || 0);
                } else {
                    countSql += ' AND created_by = ?';
                    countParams.push(viewerId || 0);
                }
            }

            if (role) {
                countSql += ' AND role = ?';
                countParams.push(role);
            }

            if (isActive !== null) {
                countSql += ' AND is_active = ?';
                countParams.push(isActive);
            }

            if (search) {
                countSql += ' AND (name LIKE ? OR email LIKE ?)';
                const searchPattern = `%${search}%`;
                countParams.push(searchPattern, searchPattern);
            }

            if (zoneId) {
                countSql += ' AND zone_id = ?';
                countParams.push(zoneId);
            }

            if (woredaId) {
                countSql += ' AND woreda_id = ?';
                countParams.push(woredaId);
            }

            if (departmentId) {
                countSql += ' AND department_id = ?';
                countParams.push(departmentId);
            }

            if (!includeSuperadmin) {
                countSql += " AND role != 'superadmin'";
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
            logger.error('Error fetching users:', error);
            throw error;
        }
    }

    async update(id, data) {
        const { name, email, role, isActive, passwordHash, zoneId, woredaId, departmentId } = data;
        const fields = [];
        const params = [];

        if (name !== undefined) { fields.push('name = ?'); params.push(name); }
        if (email !== undefined) { fields.push('email = ?'); params.push(email); }
        if (role !== undefined) { fields.push('role = ?'); params.push(role); }
        if (isActive !== undefined) { fields.push('is_active = ?'); params.push(isActive); }
        if (passwordHash !== undefined) { fields.push('password_hash = ?'); params.push(passwordHash); }
        if (zoneId !== undefined) { fields.push('zone_id = ?'); params.push(zoneId); }
        if (woredaId !== undefined) { fields.push('woreda_id = ?'); params.push(woredaId); }
        if (departmentId !== undefined) { fields.push('department_id = ?'); params.push(departmentId); }

        if (fields.length === 0) return false;

        const sql = `UPDATE users SET ${fields.join(', ')} WHERE id = ?`;
        params.push(id);

        try {
            const result = await query(sql, params);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error updating user:', error);
            throw error;
        }
    }

    static async update(id, data) {
        return new User().update(id, data);
    }

    static async updateStatus(id, isActive) {
        const sql = 'UPDATE users SET is_active = ? WHERE id = ?';

        try {
            const result = await query(sql, [isActive, id]);
            logger.info(`User ${id} status updated to ${isActive}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error updating user status:', error);
            throw error;
        }
    }

    static async updateRole(id, role) {
        const sql = 'UPDATE users SET role = ? WHERE id = ?';

        try {
            const result = await query(sql, [role, id]);
            logger.info(`User ${id} role updated to ${role}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error updating user role:', error);
            throw error;
        }
    }

    static async updateLastLogin(id) {
        const sql = 'UPDATE users SET last_login = NOW() WHERE id = ?';

        try {
            await query(sql, [id]);
        } catch (error) {
            logger.error('Error updating last login:', error);
        }
    }

    static async getStats(filters = {}) {
        const {
            viewerRole = null,
            viewerZoneId = null,
            viewerDepartmentId = null,
        } = filters;
        let sql = `
            SELECT 
                COUNT(*) as total_users,
                SUM(CASE WHEN is_active = TRUE THEN 1 ELSE 0 END) as active_users,
                SUM(CASE WHEN is_active = FALSE THEN 1 ELSE 0 END) as inactive_users,
                SUM(CASE WHEN role = 'superadmin' THEN 1 ELSE 0 END) as superadmins,
                SUM(CASE WHEN role = 'admin' THEN 1 ELSE 0 END) as admins,
                SUM(CASE WHEN role = 'zone_admin' THEN 1 ELSE 0 END) as zone_admins,
                SUM(CASE WHEN role = 'woreda_admin' THEN 1 ELSE 0 END) as woreda_admins,
                SUM(CASE WHEN role = 'user' THEN 1 ELSE 0 END) as regular_users
            FROM users
        `;
        const params = [];

        if (viewerRole === 'admin') {
            const hasScopedUnit = Boolean(viewerZoneId) && Boolean(viewerDepartmentId);
            if (hasScopedUnit) {
                sql += " WHERE zone_id = ? AND department_id = ? AND role != 'superadmin'";
                params.push(viewerZoneId, viewerDepartmentId);
            } else {
                sql += " WHERE role != 'superadmin' AND 1=0";
            }
        }

        try {
            const results = await query(sql, params);
            return results[0];
        } catch (error) {
            logger.error('Error fetching user stats:', error);
            throw error;
        }
    }

    static async delete(id) {
        const sql = 'DELETE FROM users WHERE id = ?';

        try {
            const result = await query(sql, [id]);
            logger.info(`User deleted: ${id}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error deleting user:', error);
            throw error;
        }
    }
}

export default User;
