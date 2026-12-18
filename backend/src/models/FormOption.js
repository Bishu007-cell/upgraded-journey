import { query } from '../config/database.js';
import logger from '../utils/logger.js';

export class FormOption {
    static async getByFieldName(fieldName) {
        const sql = `
            SELECT id, field_name, option_value, display_order, is_active
            FROM form_options
            WHERE field_name = ? AND is_active = TRUE
            ORDER BY display_order ASC, option_value ASC
        `;

        try {
            const results = await query(sql, [fieldName]);
            return results;
        } catch (error) {
            logger.error('Error fetching form options:', error);
            throw error;
        }
    }

    static async create(fieldName, optionValue, displayOrder = 0) {
        const sql = `
            INSERT INTO form_options (field_name, option_value, display_order)
            VALUES (?, ?, ?)
        `;

        try {
            const result = await query(sql, [fieldName, optionValue, displayOrder]);
            logger.info(`Form option created: ${fieldName} - ${optionValue}`);
            return result.insertId;
        } catch (error) {
            logger.error('Error creating form option:', error);
            throw error;
        }
    }

    static async update(id, data) {
        const sql = `
            UPDATE form_options
            SET option_value = ?, display_order = ?
            WHERE id = ?
        `;

        try {
            const result = await query(sql, [data.optionValue, data.displayOrder, id]);
            logger.info(`Form option updated: ${id}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error updating form option:', error);
            throw error;
        }
    }

    static async delete(id) {
        const sql = 'DELETE FROM form_options WHERE id = ?';

        try {
            const result = await query(sql, [id]);
            logger.info(`Form option deleted: ${id}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error deleting form option:', error);
            throw error;
        }
    }

    static async getAll() {
        const sql = `
            SELECT field_name, option_value, display_order, is_active
            FROM form_options
            WHERE is_active = TRUE
            ORDER BY field_name, display_order ASC
        `;

        try {
            const results = await query(sql);

            // Group by field name
            const grouped = {};
            results.forEach(row => {
                if (!grouped[row.field_name]) {
                    grouped[row.field_name] = [];
                }
                grouped[row.field_name].push(row.option_value);
            });

            return grouped;
        } catch (error) {
            logger.error('Error fetching all form options:', error);
            throw error;
        }
    }
}

export default FormOption;
