import { query } from '../config/database.js';
import logger from '../utils/logger.js';

export class FormField {
    static normalizeNumberConfig(rawValue) {
        if (!rawValue) return null;
        let parsed = rawValue;
        if (typeof rawValue === 'string') {
            try {
                parsed = JSON.parse(rawValue);
            } catch (_err) {
                return null;
            }
        }
        if (!parsed || typeof parsed !== 'object') return null;

        const suffix = typeof parsed.suffix === 'string' ? parsed.suffix.trim() : '';
        const ranges = Array.isArray(parsed.ranges)
            ? parsed.ranges
                .map((r) => ({
                    min: Number(r?.min),
                    max: Number(r?.max),
                }))
                .filter((r) => Number.isFinite(r.min) && Number.isFinite(r.max) && r.min <= r.max)
                .sort((a, b) => a.min - b.min)
            : [];

        if (!suffix && ranges.length === 0) return null;
        return { ...(suffix ? { suffix } : {}), ...(ranges.length ? { ranges } : {}) };
    }

    static async generateUniqueFieldName(baseName, templateId = null) {
        const normalizedBase = (baseName || 'field')
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '_')
            .replace(/^_+|_+$/g, '') || 'field';

        const scopedBase = templateId ? `${normalizedBase}_t${templateId}` : normalizedBase;

        const existing = await query(
            'SELECT field_name FROM form_fields WHERE field_name = ? OR field_name LIKE ?',
            [scopedBase, `${scopedBase}_%`]
        );

        if (existing.length === 0) {
            return scopedBase;
        }

        const existingNames = new Set(existing.map((row) => row.field_name));
        let suffix = 1;
        let candidate = `${scopedBase}_${suffix}`;

        while (existingNames.has(candidate)) {
            suffix += 1;
            candidate = `${scopedBase}_${suffix}`;
        }

        return candidate;
    }

    static async getAll(userId = null, userRole = null) {
        let sql = `
            SELECT id, field_name, field_label, field_type, description, number_config, is_system_field, created_by, template_id, zone_id, woreda_id, department_id
            FROM form_fields
        `;
        const params = [];

        // If not superadmin, only show system fields + user's own custom fields
        if (userId && userRole !== 'superadmin') {
            sql += ' WHERE (is_system_field = TRUE OR created_by = ?)';
            params.push(userId);
        } else if (userRole !== 'superadmin') {
            // If no userId provided but not superadmin, only show system fields
            sql += ' WHERE is_system_field = TRUE';
        }
        // Superadmin sees all fields (no WHERE clause)

        sql += ' ORDER BY is_system_field DESC, field_label ASC';

        try {
            const results = await query(sql, params);

            // Fetch options for dropdown fields
            for (const field of results) {
                field.number_config = this.normalizeNumberConfig(field.number_config);
                if (field.field_type === 'dropdown') {
                    field.options = await this.getFieldOptions(field.id);
                }
            }

            return results;
        } catch (error) {
            logger.error('Error fetching form fields:', error);
            throw error;
        }
    }

    static async getById(id) {
        const sql = 'SELECT * FROM form_fields WHERE id = ?';

        try {
            const results = await query(sql, [id]);
            const field = results[0] || null;

            if (field) {
                field.number_config = this.normalizeNumberConfig(field.number_config);
            }

            if (field && field.field_type === 'dropdown') {
                field.options = await this.getFieldOptions(field.id);
            }

            return field;
        } catch (error) {
            logger.error('Error fetching field by ID:', error);
            throw error;
        }
    }

    static async create(data, userId = null, templateId = null) {
        const sql = `
            INSERT INTO form_fields (field_name, field_label, field_type, description, number_config, is_system_field, created_by, template_id, zone_id, woreda_id, department_id)
            VALUES (?, ?, ?, ?, ?, FALSE, ?, ?, ?, ?, ?)
        `;

        try {
            // Generate a collision-safe field_name (global unique index exists on form_fields.field_name)
            const fieldName = await this.generateUniqueFieldName(data.fieldLabel, templateId);

            const normalizedNumberConfig = this.normalizeNumberConfig(data.numberConfig);
            const result = await query(sql, [
                fieldName,
                data.fieldLabel,
                data.fieldType,
                data.description || null,
                normalizedNumberConfig ? JSON.stringify(normalizedNumberConfig) : null,
                userId,
                templateId,
                data.zoneId || null,
                data.woredaId || null,
                data.departmentId || null
            ]);

            const fieldId = result.insertId;

            // Add options if dropdown
            if (data.fieldType === 'dropdown' && data.options && data.options.length > 0) {
                await this.addOptions(fieldId, data.options);
            }

            logger.info(`Form field created: ${data.fieldLabel} by user ${userId} for template ${templateId}`);
            return fieldId;
        } catch (error) {
            logger.error('Error creating form field:', error);
            throw error;
        }
    }

    static async update(id, data) {
        try {
            const params = [
                data.fieldLabel,
                data.fieldType,
                data.description || null,
                id
            ];
            let sql = `
                UPDATE form_fields
                SET field_label = ?, field_type = ?, description = ?
            `;

            if (Object.prototype.hasOwnProperty.call(data, 'numberConfig')) {
                const normalizedNumberConfig = this.normalizeNumberConfig(data.numberConfig);
                sql += ', number_config = ?';
                params.splice(3, 0, normalizedNumberConfig ? JSON.stringify(normalizedNumberConfig) : null);
            }

            sql += ' WHERE id = ? AND is_system_field = FALSE';
            const result = await query(sql, params);

            // Update options if dropdown
            if (data.fieldType === 'dropdown' && data.options) {
                // Delete existing options
                await query('DELETE FROM form_field_options WHERE form_field_id = ?', [id]);
                // Add new options
                if (data.options.length > 0) {
                    await this.addOptions(id, data.options);
                }
            }

            logger.info(`Form field updated: ${id}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error updating form field:', error);
            throw error;
        }
    }

    static async delete(id, userId = null, userRole = null) {
        let sql = 'DELETE FROM form_fields WHERE id = ? AND is_system_field = FALSE';
        const params = [id];

        // Non-superadmins can only delete their own custom fields
        if (userId && userRole !== 'superadmin') {
            sql += ' AND created_by = ?';
            params.push(userId);
        }

        try {
            const result = await query(sql, params);
            if (result.affectedRows === 0) {
                throw new Error('Field not found or access denied');
            }
            logger.info(`Form field deleted: ${id} by user ${userId}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error deleting form field:', error);
            throw error;
        }
    }

    static async getFieldOptions(fieldId) {
        const sql = `
            SELECT id, option_value, display_order
            FROM form_field_options
            WHERE form_field_id = ?
            ORDER BY display_order ASC, option_value ASC
        `;

        try {
            const results = await query(sql, [fieldId]);
            return results;
        } catch (error) {
            logger.error('Error fetching field options:', error);
            throw error;
        }
    }

    static async addOptions(fieldId, options) {
        const sql = `
            INSERT INTO form_field_options (form_field_id, option_value, display_order)
            VALUES (?, ?, ?)
        `;

        try {
            for (let i = 0; i < options.length; i++) {
                await query(sql, [fieldId, options[i], i]);
            }
            return true;
        } catch (error) {
            logger.error('Error adding field options:', error);
            throw error;
        }
    }

    static async deleteOption(optionId) {
        const sql = 'DELETE FROM form_field_options WHERE id = ?';

        try {
            const result = await query(sql, [optionId]);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error deleting field option:', error);
            throw error;
        }
    }
    static async getBatchOptions(fieldIds) {
        if (!fieldIds || fieldIds.length === 0) return {};

        const placeholders = fieldIds.map(() => '?').join(',');
        const sql = `
            SELECT form_field_id, id, option_value, display_order
            FROM form_field_options
            WHERE form_field_id IN (${placeholders})
            ORDER BY display_order ASC, option_value ASC
        `;

        try {
            const results = await query(sql, fieldIds);

            // Group by fieldId
            const grouped = {};
            results.forEach(opt => {
                if (!grouped[opt.form_field_id]) {
                    grouped[opt.form_field_id] = [];
                }
                grouped[opt.form_field_id].push({
                    id: opt.id,
                    option_value: opt.option_value,
                    display_order: opt.display_order
                });
            });
            return grouped;
        } catch (error) {
            logger.error('Error fetching batch field options:', error);
            throw error;
        }
    }
}

export default FormField;
