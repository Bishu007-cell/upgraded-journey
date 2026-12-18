import { query } from '../config/database.js';
import logger from '../utils/logger.js';

export class Organization {
    static async listZones() {
        return query('SELECT id, name, is_active FROM zones ORDER BY name ASC');
    }

    static async listWoredas(zoneId = null) {
        const params = [];
        let sql = 'SELECT id, zone_id, name, is_active FROM woredas WHERE 1=1';
        if (zoneId) {
            sql += ' AND zone_id = ?';
            params.push(zoneId);
        }
        sql += ' ORDER BY name ASC';
        return query(sql, params);
    }

    static async listDepartments(zoneId = null) {
        const params = [];
        let sql = 'SELECT id, zone_id, name, logo_url, is_active FROM departments WHERE 1=1';
        if (zoneId) {
            sql += ' AND zone_id = ?';
            params.push(zoneId);
        }
        sql += ' ORDER BY name ASC';
        return query(sql, params);
    }

    static async createZone(name) {
        const result = await query('INSERT INTO zones (name) VALUES (?)', [name]);
        return result.insertId;
    }

    static async createWoreda(zoneId, name) {
        const result = await query('INSERT INTO woredas (zone_id, name) VALUES (?, ?)', [zoneId, name]);
        return result.insertId;
    }

    static async createDepartment(zoneId, name) {
        const result = await query('INSERT INTO departments (zone_id, name) VALUES (?, ?)', [zoneId, name]);
        return result.insertId;
    }

    static async deleteZone(id) {
        const result = await query('DELETE FROM zones WHERE id = ?', [id]);
        return result.affectedRows > 0;
    }

    static async deleteWoreda(id) {
        const result = await query('DELETE FROM woredas WHERE id = ?', [id]);
        return result.affectedRows > 0;
    }

    static async deleteDepartment(id) {
        const result = await query('DELETE FROM departments WHERE id = ?', [id]);
        return result.affectedRows > 0;
    }

    static async getZoneById(id) {
        const results = await query('SELECT id, name, is_active FROM zones WHERE id = ?', [id]);
        return results[0] || null;
    }

    static async getWoredaById(id) {
        const results = await query('SELECT id, zone_id, name, is_active FROM woredas WHERE id = ?', [id]);
        return results[0] || null;
    }

    static async getDepartmentById(id) {
        const results = await query('SELECT id, zone_id, name, logo_url, is_active FROM departments WHERE id = ?', [id]);
        return results[0] || null;
    }

    static async updateDepartment(id, fields = {}) {
        const { name, logoUrl } = fields;
        const updates = [];
        const params = [];

        if (Object.prototype.hasOwnProperty.call(fields || {}, 'name')) {
            updates.push('name = ?');
            params.push(name);
        }
        if (Object.prototype.hasOwnProperty.call(fields || {}, 'logoUrl')) {
            updates.push('logo_url = ?');
            params.push(logoUrl);
        }

        if (updates.length === 0) return false;

        const result = await query(`UPDATE departments SET ${updates.join(', ')} WHERE id = ?`, [...params, id]);
        return result.affectedRows > 0;
    }
}

export class TemplateShare {
    static async shareTemplate({ templateId, sharedBy, targetZoneId, targetDepartmentId = null }) {
        const sql = `
            INSERT INTO template_shares (template_id, shared_by, target_zone_id, target_department_id)
            VALUES (?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE shared_by = VALUES(shared_by), created_at = CURRENT_TIMESTAMP
        `;
        await query(sql, [templateId, sharedBy, targetZoneId, targetDepartmentId]);
        logger.info(`Template ${templateId} shared by ${sharedBy} to zone ${targetZoneId}`);
        return true;
    }

    static async getByZoneAndDepartment(zoneId, departmentId = null, includeAllDepartments = false) {
        const params = [zoneId];
        let sql = `
            SELECT ts.id, ts.template_id, ts.target_zone_id, ts.target_department_id, ts.created_at,
                   ft.template_name, ft.description, ft.is_active, ft.is_default
            FROM template_shares ts
            INNER JOIN form_templates ft ON ft.id = ts.template_id
            WHERE ts.target_zone_id = ?
        `;

        if (includeAllDepartments) {
            // Zone-level visibility for zone_admin: see all shares in their zone.
        } else if (departmentId) {
            sql += ' AND (ts.target_department_id IS NULL OR ts.target_department_id = ?)';
            params.push(departmentId);
        } else {
            sql += ' AND ts.target_department_id IS NULL';
        }

        sql += ' ORDER BY ts.created_at DESC';
        return query(sql, params);
    }

    static async getByTemplateId(templateId) {
        const sql = `
            SELECT
                ts.id,
                ts.template_id,
                ts.target_zone_id,
                ts.target_department_id,
                ts.created_at,
                z.name AS zone_name,
                d.name AS department_name
            FROM template_shares ts
            INNER JOIN zones z ON z.id = ts.target_zone_id
            LEFT JOIN departments d ON d.id = ts.target_department_id
            WHERE ts.template_id = ?
            ORDER BY z.name ASC, d.name ASC, ts.created_at DESC
        `;
        return query(sql, [templateId]);
    }

    static async removeTemplateShare({ templateId, targetZoneId, targetDepartmentId = null }) {
        const sql = `
            DELETE FROM template_shares
            WHERE template_id = ? AND target_zone_id = ?
            AND (
                (target_department_id IS NULL AND ? IS NULL)
                OR target_department_id = ?
            )
        `;
        const result = await query(sql, [templateId, targetZoneId, targetDepartmentId, targetDepartmentId]);
        return result.affectedRows > 0;
    }
}

export default Organization;
