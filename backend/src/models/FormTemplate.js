import { query } from '../config/database.js';
import { config } from '../config/env.js';
import logger from '../utils/logger.js';

export class FormTemplate {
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
                .map((r) => ({ min: Number(r?.min), max: Number(r?.max) }))
                .filter((r) => Number.isFinite(r.min) && Number.isFinite(r.max) && r.min <= r.max)
                .sort((a, b) => a.min - b.min)
            : [];
        if (!suffix && ranges.length === 0) return null;
        return { ...(suffix ? { suffix } : {}), ...(ranges.length ? { ranges } : {}) };
    }

    static async getAll(userId = null, userRole = null, scope = {}, filters = {}) {
        const sharedWithAggregation = config.db.provider === 'supabase' || config.db.provider === 'postgres'
            ? `
                    STRING_AGG(
                        CASE
                            WHEN ts.target_department_id IS NOT NULL THEN CONCAT(zs.name, ' / ', ds.name)
                            ELSE zs.name
                        END,
                        ', '
                    ) AS shared_with
            `
            : `
                    GROUP_CONCAT(
                        DISTINCT CASE
                            WHEN ts.target_department_id IS NOT NULL THEN CONCAT(zs.name, ' / ', ds.name)
                            ELSE zs.name
                        END
                        ORDER BY zs.name, ds.name
                        SEPARATOR ', '
                    ) AS shared_with
            `;

        let sql = `
            SELECT 
                ft.id, ft.template_name, ft.description, ft.is_active, ft.is_default, ft.include_system_fields, ft.created_at,
                ft.approval_frequency, ft.required_approvals_per_period,
                ft.form_type_id, ft.group_id, tg.group_name,
                ft.zone_id, ft.woreda_id, ft.created_by, u.name AS created_by_name, u.role AS created_by_role, d.name AS creator_department_name, z.name AS zone_name, w.name AS woreda_name,
                COALESCE(sm.shared_count, 0) AS shared_count, sm.shared_with
            FROM form_templates ft
            LEFT JOIN template_groups tg ON tg.id = ft.group_id
            LEFT JOIN users u ON u.id = ft.created_by
            LEFT JOIN departments d ON d.id = u.department_id
            LEFT JOIN zones z ON z.id = ft.zone_id
            LEFT JOIN woredas w ON w.id = ft.woreda_id
            LEFT JOIN (
                SELECT
                    ts.template_id,
                    COUNT(*) AS shared_count,
                    ${sharedWithAggregation}
                FROM template_shares ts
                INNER JOIN zones zs ON zs.id = ts.target_zone_id
                LEFT JOIN departments ds ON ds.id = ts.target_department_id
                GROUP BY ts.template_id
            ) sm ON sm.template_id = ft.id
            WHERE 1=1
        `;
        const params = [];

        if (userRole === 'superadmin') {
            if (userId) {
                sql += ' AND ft.created_by = ?';
                params.push(userId);
            }
        } else if (userRole === 'admin') {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ` AND ft.zone_id = ? AND EXISTS (
                    SELECT 1 FROM users cu
                    WHERE cu.id = ft.created_by AND cu.department_id = ?
                )`;
                params.push(scope.zoneId, scope.departmentId);
            }
        } else if (scope?.woredaId) {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ` AND (
                    (
                        ft.zone_id = ?
                        AND (
                            ft.woreda_id = ?
                            OR ft.woreda_id IS NULL
                        )
                        AND EXISTS (
                            SELECT 1
                            FROM users cu
                            WHERE cu.id = ft.created_by
                              AND cu.department_id = ?
                        )
                    )
                    OR ft.id IN (
                        SELECT template_id
                        FROM template_shares
                        WHERE target_zone_id = ?
                          AND target_department_id = ?
                    )
                )`;
                params.push(scope.zoneId, scope.woredaId, scope.departmentId, scope.zoneId, scope.departmentId);
            }
        } else if (scope?.zoneId) {
            sql += ' AND (ft.created_by = ? OR (ft.zone_id = ?';
            params.push(userId, scope.zoneId);
            if (scope?.departmentId) {
                sql += ` AND EXISTS (
                    SELECT 1
                    FROM users cu
                    WHERE cu.id = ft.created_by
                      AND (cu.department_id = ? OR cu.department_id IS NULL)
                )`;
                params.push(scope.departmentId);
            }
            sql += ') OR ft.id IN (SELECT template_id FROM template_shares WHERE target_zone_id = ?';
            params.push(scope.zoneId);
            if (userRole === 'zone_admin') {
                // Zone admins should see all templates shared to their zone, including department-targeted shares.
            } else if (scope?.departmentId) {
                sql += ' AND (target_department_id IS NULL OR target_department_id = ?)';
                params.push(scope.departmentId);
            } else {
                sql += ' AND target_department_id IS NULL';
            }
            sql += '))';
        } else if (userId) {
            sql += ' AND ft.created_by = ?';
            params.push(userId);
        }
        if (filters?.groupId) {
            sql += ' AND ft.group_id = ?';
            params.push(Number(filters.groupId));
        }

        sql += ' ORDER BY ft.is_default DESC, ft.template_name ASC';

        try {
            const results = await query(sql, params);
            return results;
        } catch (error) {
            const missingTemplateShares =
                (config.db.provider === 'supabase' || config.db.provider === 'postgres')
                && error?.code === '42P01'
                && String(error?.message || '').includes('template_shares');
            const missingTemplateGroups =
                (config.db.provider === 'supabase' || config.db.provider === 'postgres')
                && error?.code === '42P01'
                && String(error?.message || '').includes('template_groups');

            if (missingTemplateShares || missingTemplateGroups) {
                logger.warn('template_shares/template_groups table not found in postgres mode; returning templates without share/group metadata.');
                let fallbackSql = `
                    SELECT 
                        ft.id, ft.template_name, ft.description, ft.is_active, ft.is_default, ft.include_system_fields, ft.created_at,
                        ft.approval_frequency, ft.required_approvals_per_period,
                        ft.form_type_id, ft.group_id, NULL AS group_name,
                        ft.zone_id, ft.woreda_id, ft.created_by, u.name AS created_by_name, u.role AS created_by_role, d.name AS creator_department_name, z.name AS zone_name, w.name AS woreda_name,
                        0 AS shared_count, NULL AS shared_with
                    FROM form_templates ft
                    LEFT JOIN users u ON u.id = ft.created_by
                    LEFT JOIN departments d ON d.id = u.department_id
                    LEFT JOIN zones z ON z.id = ft.zone_id
                    LEFT JOIN woredas w ON w.id = ft.woreda_id
                    WHERE 1=1
                `;
                const fallbackParams = [];

                if (userRole === 'superadmin') {
                    if (userId) {
                        fallbackSql += ' AND ft.created_by = ?';
                        fallbackParams.push(userId);
                    }
                } else if (userRole === 'admin') {
                    if (!scope?.zoneId || !scope?.departmentId) {
                        fallbackSql += ' AND 1=0';
                    } else {
                        fallbackSql += ` AND ft.zone_id = ? AND EXISTS (
                            SELECT 1 FROM users cu
                            WHERE cu.id = ft.created_by AND cu.department_id = ?
                        )`;
                        fallbackParams.push(scope.zoneId, scope.departmentId);
                    }
                } else if (scope?.woredaId) {
                    if (!scope?.zoneId || !scope?.departmentId) {
                        fallbackSql += ' AND 1=0';
                    } else {
                        fallbackSql += ` AND ft.zone_id = ?
                            AND (ft.woreda_id = ? OR ft.woreda_id IS NULL)
                            AND EXISTS (
                                SELECT 1
                                FROM users cu
                                WHERE cu.id = ft.created_by
                                  AND cu.department_id = ?
                            )`;
                        fallbackParams.push(scope.zoneId, scope.woredaId, scope.departmentId);
                    }
                } else if (scope?.zoneId) {
                    fallbackSql += ' AND (ft.created_by = ? OR (ft.zone_id = ?';
                    fallbackParams.push(userId, scope.zoneId);
                    if (scope?.departmentId) {
                        fallbackSql += ` AND EXISTS (
                            SELECT 1
                            FROM users cu
                            WHERE cu.id = ft.created_by
                              AND (cu.department_id = ? OR cu.department_id IS NULL)
                        )`;
                        fallbackParams.push(scope.departmentId);
                    }
                    fallbackSql += '))';
                } else if (userId) {
                    fallbackSql += ' AND ft.created_by = ?';
                    fallbackParams.push(userId);
                }
                if (filters?.groupId) {
                    fallbackSql += ' AND ft.group_id = ?';
                    fallbackParams.push(Number(filters.groupId));
                }

                fallbackSql += ' ORDER BY ft.is_default DESC, ft.template_name ASC';
                return await query(fallbackSql, fallbackParams);
            }

            logger.error('Error fetching form templates:', error);
            throw error;
        }
    }

    static async getActive(userId = null, userRole = null, scope = {}, filters = {}) {
        let sql = `
            SELECT ft.id, ft.template_name, ft.description, ft.is_default, ft.zone_id, ft.woreda_id, ft.approval_frequency, ft.required_approvals_per_period, ft.form_type_id, ft.group_id, tg.group_name, z.name AS zone_name, w.name AS woreda_name
            FROM form_templates ft
            LEFT JOIN template_groups tg ON tg.id = ft.group_id
            LEFT JOIN zones z ON z.id = ft.zone_id
            LEFT JOIN woredas w ON w.id = ft.woreda_id
            WHERE ft.is_active = TRUE
        `;
        const params = [];

        if (userRole === 'superadmin') {
            if (userId) {
                sql += ' AND ft.created_by = ?';
                params.push(userId);
            }
        } else if (userRole === 'admin') {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ` AND ft.zone_id = ? AND EXISTS (
                    SELECT 1 FROM users cu
                    WHERE cu.id = ft.created_by AND cu.department_id = ?
                )`;
                params.push(scope.zoneId, scope.departmentId);
            }
        } else if (scope?.woredaId) {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ` AND (
                    (
                        ft.zone_id = ?
                        AND (
                            ft.woreda_id = ?
                            OR ft.woreda_id IS NULL
                        )
                        AND EXISTS (
                            SELECT 1
                            FROM users cu
                            WHERE cu.id = ft.created_by
                              AND cu.department_id = ?
                        )
                    )
                    OR ft.id IN (
                        SELECT template_id
                        FROM template_shares
                        WHERE target_zone_id = ?
                          AND target_department_id = ?
                    )
                )`;
                params.push(scope.zoneId, scope.woredaId, scope.departmentId, scope.zoneId, scope.departmentId);
            }
        } else if (scope?.zoneId) {
            sql += ' AND (ft.created_by = ? OR (ft.zone_id = ?';
            params.push(userId, scope.zoneId);
            if (scope?.departmentId) {
                sql += ` AND EXISTS (
                    SELECT 1
                    FROM users cu
                    WHERE cu.id = ft.created_by
                      AND (cu.department_id = ? OR cu.department_id IS NULL)
                )`;
                params.push(scope.departmentId);
            }
            sql += ')';
            sql += ` OR ft.id IN (
                SELECT template_id
                FROM template_shares
                WHERE target_zone_id = ?
            `;
            params.push(scope.zoneId);
            if (userRole === 'zone_admin') {
                // Zone admins should see all templates shared to their zone, including department-targeted shares.
            } else if (scope?.departmentId) {
                sql += ' AND (target_department_id IS NULL OR target_department_id = ?)';
                params.push(scope.departmentId);
            } else {
                sql += ' AND target_department_id IS NULL';
            }
            sql += '))';
        } else if (userId) {
            sql += ' AND ft.created_by = ?';
            params.push(userId);
        }
        if (filters?.groupId) {
            sql += ' AND ft.group_id = ?';
            params.push(Number(filters.groupId));
        }

        sql += ' ORDER BY ft.is_default DESC, ft.template_name ASC';

        try {
            const results = await query(sql, params);
            return results;
        } catch (error) {
            const missingTemplateGroups =
                (config.db.provider === 'supabase' || config.db.provider === 'postgres')
                && error?.code === '42P01'
                && String(error?.message || '').includes('template_groups');
            if (missingTemplateGroups) {
                const fallbackSql = sql
                    .replace('ft.group_id, tg.group_name,', 'ft.group_id, NULL AS group_name,')
                    .replace('LEFT JOIN template_groups tg ON tg.id = ft.group_id', '');
                return await query(fallbackSql, params);
            }
            logger.error('Error fetching active templates:', error);
            throw error;
        }
    }

    static async getById(id, userId = null, userRole = null, scope = {}) {
        let sql = `
            SELECT ft.*, tg.group_name, z.name AS zone_name, w.name AS woreda_name
            FROM form_templates ft
            LEFT JOIN template_groups tg ON tg.id = ft.group_id
            LEFT JOIN zones z ON z.id = ft.zone_id
            LEFT JOIN woredas w ON w.id = ft.woreda_id
            WHERE ft.id = ?
        `;
        const params = [id];

        if (userRole === 'superadmin') {
            // no restriction
        } else if (userRole === 'admin') {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ` AND ft.zone_id = ? AND EXISTS (
                    SELECT 1 FROM users cu
                    WHERE cu.id = ft.created_by AND cu.department_id = ?
                )`;
                params.push(scope.zoneId, scope.departmentId);
            }
        } else if (scope?.woredaId) {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ` AND (
                    (
                        ft.zone_id = ?
                        AND (
                            ft.woreda_id = ?
                            OR ft.woreda_id IS NULL
                        )
                        AND EXISTS (
                            SELECT 1
                            FROM users cu
                            WHERE cu.id = ft.created_by
                              AND cu.department_id = ?
                        )
                    )
                    OR ft.id IN (
                        SELECT template_id
                        FROM template_shares
                        WHERE target_zone_id = ?
                          AND target_department_id = ?
                    )
                )`;
                params.push(scope.zoneId, scope.woredaId, scope.departmentId, scope.zoneId, scope.departmentId);
            }
        } else if (scope?.zoneId) {
            sql += ' AND (ft.created_by = ? OR (ft.zone_id = ?';
            params.push(userId, scope.zoneId);
            if (scope?.departmentId) {
                sql += ` AND EXISTS (
                    SELECT 1
                    FROM users cu
                    WHERE cu.id = ft.created_by
                      AND (cu.department_id = ? OR cu.department_id IS NULL)
                )`;
                params.push(scope.departmentId);
            }
            sql += ') OR ft.id IN (SELECT template_id FROM template_shares WHERE target_zone_id = ?';
            params.push(scope.zoneId);
            if (userRole === 'zone_admin') {
                // Zone admins should see all templates shared to their zone, including department-targeted shares.
            } else if (scope?.departmentId) {
                sql += ' AND (target_department_id IS NULL OR target_department_id = ?)';
                params.push(scope.departmentId);
            } else {
                sql += ' AND target_department_id IS NULL';
            }
            sql += '))';
        } else if (userId) {
            sql += ' AND ft.created_by = ?';
            params.push(userId);
        }

        try {
            const results = await query(sql, params);
            return results[0] || null;
        } catch (error) {
            const missingTemplateGroups =
                (config.db.provider === 'supabase' || config.db.provider === 'postgres')
                && error?.code === '42P01'
                && String(error?.message || '').includes('template_groups');
            if (missingTemplateGroups) {
                const fallbackSql = sql
                    .replace('SELECT ft.*, tg.group_name, z.name AS zone_name, w.name AS woreda_name', 'SELECT ft.*, NULL AS group_name, z.name AS zone_name, w.name AS woreda_name')
                    .replace('LEFT JOIN template_groups tg ON tg.id = ft.group_id', '');
                const rows = await query(fallbackSql, params);
                return rows[0] || null;
            }
            logger.error('Error fetching template by ID:', error);
            throw error;
        }
    }

    static async create(data, userId, scope = {}) {
        const sql = `
            INSERT INTO form_templates (
                template_name, description, is_active, include_system_fields, approval_frequency, required_approvals_per_period, form_type_id, created_by, zone_id, woreda_id, group_id
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        try {
            const zoneId = data.zoneId !== undefined ? (data.zoneId || null) : (scope.zoneId || null);
            const woredaId = data.woredaId !== undefined ? (data.woredaId || null) : (scope.woredaId || null);
            const reviewFrequency = data.approvalFrequency || 'MONTHLY';
            const requiredApprovals = Number(data.requiredApprovalsPerPeriod || 1);

            const formTypeResult = await query(
                `INSERT INTO form_types (name, description, required_approvals_per_month, review_frequency, multi_stage)
                 VALUES (?, ?, ?, ?, ?)`,
                [
                    data.templateName,
                    data.description || null,
                    requiredApprovals,
                    reviewFrequency,
                    false,
                ]
            );

            const formTypeId = formTypeResult.insertId;

            const result = await query(sql, [
                data.templateName,
                data.description || null,
                data.isActive !== undefined ? data.isActive : true,
                data.includeSystemFields !== undefined ? data.includeSystemFields : true,
                reviewFrequency,
                requiredApprovals,
                formTypeId,
                userId,
                zoneId,
                woredaId,
                data.groupId || null
            ]);

            const newTemplateId = result.insertId;
            logger.info(`Form template created: ${data.templateName}`);

            // Copy custom fields from source template if specified
            if (data.copyCustomFieldsFrom) {
                await this.copyCustomFieldsFromTemplate(newTemplateId, data.copyCustomFieldsFrom);
                logger.info(`Copied custom fields from template ${data.copyCustomFieldsFrom} to ${newTemplateId}`);
            }

            return newTemplateId;
        } catch (error) {
            logger.error('Error creating form template:', error);
            throw error;
        }
    }

    static async findByNameInOwnerScope(templateName, { zoneId = null, woredaId = null, createdBy = null } = {}) {
        const isPostgres = config.db?.provider === 'supabase' || config.db?.provider === 'postgres';
        const sql = isPostgres
            ? `
                SELECT id, template_name, zone_id, woreda_id, created_by
                FROM form_templates
                WHERE LOWER(template_name) = LOWER(?)
                  AND zone_id IS NOT DISTINCT FROM ?
                  AND woreda_id IS NOT DISTINCT FROM ?
                  AND created_by IS NOT DISTINCT FROM ?
                LIMIT 1
            `
            : `
                SELECT id, template_name, zone_id, woreda_id, created_by
                FROM form_templates
                WHERE LOWER(template_name) = LOWER(?)
                  AND (zone_id <=> ?)
                  AND (woreda_id <=> ?)
                  AND (created_by <=> ?)
                LIMIT 1
            `;
        const rows = await query(sql, [String(templateName || '').trim(), zoneId, woredaId, createdBy]);
        return rows[0] || null;
    }

    static async copyCustomFieldsFromTemplate(targetTemplateId, sourceTemplateId) {
        try {
            // Get all custom field configurations from source template
            const sql = `
                SELECT tfc.field_id, tfc.is_active, tfc.is_required, tfc.is_filterable, tfc.is_statistical, tfc.statistics_mode, tfc.visualization_type, tfc.display_order
                FROM template_field_config tfc
                INNER JOIN form_fields f ON tfc.field_id = f.id
                WHERE tfc.template_id = ? AND f.is_system_field = FALSE
                ORDER BY tfc.display_order ASC
            `;

            const fieldConfigs = await query(sql, [sourceTemplateId]);

            // Copy each field configuration to the new template
            if (fieldConfigs.length > 0) {
                const insertSql = `
                    INSERT INTO template_field_config (template_id, field_id, is_active, is_required, is_filterable, is_statistical, statistics_mode, visualization_type, display_order)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `;

                for (const config of fieldConfigs) {
                    await query(insertSql, [
                        targetTemplateId,
                        config.field_id,
                        config.is_active,
                        config.is_required,
                        config.is_filterable,
                        config.is_statistical ?? true,
                        config.statistics_mode || 'avg',
                        config.visualization_type || 'bar',
                        config.display_order
                    ]);
                }
            }

            return true;
        } catch (error) {
            logger.error('Error copying custom fields:', error);
            throw error;
        }
    }

    static async update(id, data, userId = null, userRole = null, scope = {}) {
        let sql = `
            UPDATE form_templates
            SET template_name = ?, description = ?, is_active = ?
        `;
        const params = [data.templateName, data.description || null, data.isActive];

        if (data.approvalFrequency) {
            sql += ', approval_frequency = ?';
            params.push(String(data.approvalFrequency).toUpperCase());
        }
        if (data.requiredApprovalsPerPeriod !== undefined && data.requiredApprovalsPerPeriod !== null) {
            sql += ', required_approvals_per_period = ?';
            params.push(Math.max(1, Number(data.requiredApprovalsPerPeriod) || 1));
        }
        if (data.groupId !== undefined) {
            const parsedGroupId = data.groupId === null || data.groupId === '' ? null : Number(data.groupId);
            sql += ', group_id = ?';
            params.push(Number.isFinite(parsedGroupId) ? parsedGroupId : null);
        }

        sql += ' WHERE id = ?';
        params.push(id);

        // Filter by user for data isolation
        if (userRole === 'superadmin') {
            // unrestricted
        } else if (userRole === 'admin') {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ` AND zone_id = ? AND EXISTS (
                    SELECT 1 FROM users cu
                    WHERE cu.id = created_by AND cu.department_id = ?
                )`;
                params.push(scope.zoneId, scope.departmentId);
            }
        } else if (scope?.woredaId) {
            sql += ' AND (created_by = ? OR (zone_id = ? AND woreda_id = ?))';
            params.push(userId, scope.zoneId || null, scope.woredaId);
        } else if (scope?.zoneId) {
            sql += ' AND (created_by = ? OR (zone_id = ? AND woreda_id IS NULL))';
            params.push(userId, scope.zoneId);
        } else if (userId) {
            sql += ' AND created_by = ?';
            params.push(userId);
        }

        try {
            const result = await query(sql, params);
            if (result.affectedRows === 0) {
                throw new Error('Template not found or access denied');
            }
            logger.info(`Form template updated: ${id}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error updating form template:', error);
            throw error;
        }
    }

    static async delete(id, userId = null, userRole = null, scope = {}) {
        // Only check for existing registrations if not superadmin
        if (userRole !== 'superadmin') {
            const checkSql = 'SELECT COUNT(*) as count FROM registrations WHERE template_id = ?';
            const checkResult = await query(checkSql, [id]);

            if (checkResult[0].count > 0) {
                throw new Error('Cannot delete template with existing registrations');
            }
        }

        let sql = 'DELETE FROM form_templates WHERE id = ? AND is_default = FALSE';
        const params = [id];

        if (userRole === 'admin') {
            if (!scope?.zoneId || !scope?.departmentId) {
                sql += ' AND 1=0';
            } else {
                sql += ` AND zone_id = ? AND EXISTS (
                    SELECT 1 FROM users cu
                    WHERE cu.id = created_by AND cu.department_id = ?
                )`;
                params.push(scope.zoneId, scope.departmentId);
            }
        } else if (userRole !== 'superadmin') {
            if (scope?.woredaId) {
                sql += ' AND (created_by = ? OR (zone_id = ? AND (woreda_id = ? OR woreda_id IS NULL)))';
                params.push(userId, scope.zoneId || null, scope.woredaId);
            } else if (scope?.zoneId) {
                sql += ' AND (created_by = ? OR (zone_id = ? AND woreda_id IS NULL))';
                params.push(userId, scope.zoneId);
            } else if (userId) {
                sql += ' AND created_by = ?';
                params.push(userId);
            }
        }

        try {
            const result = await query(sql, params);
            if (result.affectedRows === 0) {
                throw new Error('Template not found or access denied');
            }
            logger.info(`Form template deleted: ${id} by user ${userId}`);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error deleting form template:', error);
            throw error;
        }
    }

    static async setDefault(id) {
        try {
            // Remove default from all templates
            await query('UPDATE form_templates SET is_default = FALSE');
            // Set new default
            await query('UPDATE form_templates SET is_default = TRUE WHERE id = ?', [id]);
            logger.info(`Default template set to: ${id}`);
            return true;
        } catch (error) {
            logger.error('Error setting default template:', error);
            throw error;
        }
    }

    static async getFieldsConfig(templateId, userId = null, userRole = null, scope = {}) {
        // First, get the template to check if it includes system fields
        const templateSql = 'SELECT include_system_fields FROM form_templates WHERE id = ?';
        const templateResult = await query(templateSql, [templateId]);
        const includeSystemFields = templateResult[0]?.include_system_fields === 1 || templateResult[0]?.include_system_fields === true;

        let sql = `
            SELECT 
                f.id,
                f.field_name,
                f.field_label,
                f.field_type,
                f.description,
                f.number_config,
                f.is_system_field,
                f.created_by,
                f.template_id,
                COALESCE(tfc.is_active, TRUE) as is_active,
                COALESCE(tfc.is_required, FALSE) as is_required,
                COALESCE(tfc.is_filterable, FALSE) as is_filterable,
                COALESCE(tfc.is_statistical, TRUE) as is_statistical,
                COALESCE(tfc.statistics_mode, 'avg') as statistics_mode,
                COALESCE(
                    tfc.visualization_type,
                    CASE
                        WHEN f.field_type = 'number' THEN 'bar'
                        WHEN f.field_type = 'text' AND f.field_name = 'education_place' THEN 'progress'
                        WHEN f.field_name = 'sex' THEN 'pie'
                        ELSE 'bar'
                    END
                ) as visualization_type,
                tfc.display_order
            FROM form_fields f
            LEFT JOIN template_field_config tfc ON f.id = tfc.field_id AND tfc.template_id = ?
            WHERE (f.is_system_field = TRUE OR f.template_id = ? OR tfc.field_id IS NOT NULL)
        `;
        const params = [templateId, templateId];

        // Filter out system fields if template doesn't include them
        if (!includeSystemFields) {
            sql += ' AND f.is_system_field = FALSE';
        }

        // For templates a user can access, expose all fields in that template.
        // Mutation restrictions (configure/delete) are enforced in controllers.

        sql += ' ORDER BY f.is_system_field DESC, tfc.display_order ASC, f.field_label ASC';

        try {
            const results = await query(sql, params);
            results.forEach((row) => {
                row.number_config = this.normalizeNumberConfig(row.number_config);
            });
            return results;
        } catch (error) {
            logger.error('Error fetching template fields config:', error);
            throw error;
        }
    }

    static async removeFieldConfig(templateId, fieldId) {
        const sql = 'DELETE FROM template_field_config WHERE template_id = ? AND field_id = ?';
        try {
            const result = await query(sql, [templateId, fieldId]);
            return result.affectedRows > 0;
        } catch (error) {
            logger.error('Error removing field from template:', error);
            throw error;
        }
    }

    static async updateFieldConfig(templateId, fieldId, fieldConfig) {
        const sql = (config.db?.provider === 'supabase' || config.db?.provider === 'postgres')
            ? `
                INSERT INTO template_field_config (template_id, field_id, is_active, is_required, is_filterable, is_statistical, statistics_mode, visualization_type, display_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (template_id, field_id) DO UPDATE SET
                    is_active = EXCLUDED.is_active,
                    is_required = EXCLUDED.is_required,
                    is_filterable = EXCLUDED.is_filterable,
                    is_statistical = EXCLUDED.is_statistical,
                    statistics_mode = EXCLUDED.statistics_mode,
                    visualization_type = EXCLUDED.visualization_type,
                    display_order = EXCLUDED.display_order
            `
            : `
                INSERT INTO template_field_config (template_id, field_id, is_active, is_required, is_filterable, is_statistical, statistics_mode, visualization_type, display_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE 
                    is_active = VALUES(is_active),
                    is_required = VALUES(is_required),
                    is_filterable = VALUES(is_filterable),
                    is_statistical = VALUES(is_statistical),
                    statistics_mode = VALUES(statistics_mode),
                    visualization_type = VALUES(visualization_type),
                    display_order = VALUES(display_order)
            `;

        try {
            await query(sql, [
                templateId,
                fieldId,
                !!fieldConfig.isActive,
                !!fieldConfig.isRequired,
                !!fieldConfig.isFilterable,
                fieldConfig.isStatistical !== undefined ? !!fieldConfig.isStatistical : true,
                fieldConfig.statisticsMode || 'avg',
                fieldConfig.visualizationType || 'bar',
                fieldConfig.displayOrder || 0
            ]);
            logger.info(`Field config updated for template ${templateId}, field ${fieldId}`);
            return true;
        } catch (error) {
            logger.error('Error updating field config:', error);
            throw error;
        }
    }

    static async bulkUpdateFieldConfig(templateId, configs) {
        const sql = (config.db?.provider === 'supabase' || config.db?.provider === 'postgres')
            ? `
                INSERT INTO template_field_config (template_id, field_id, is_active, is_required, is_filterable, is_statistical, statistics_mode, visualization_type, display_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (template_id, field_id) DO UPDATE SET
                    is_active = EXCLUDED.is_active,
                    is_required = EXCLUDED.is_required,
                    is_filterable = EXCLUDED.is_filterable,
                    is_statistical = EXCLUDED.is_statistical,
                    statistics_mode = EXCLUDED.statistics_mode,
                    visualization_type = EXCLUDED.visualization_type,
                    display_order = EXCLUDED.display_order
            `
            : `
                INSERT INTO template_field_config (template_id, field_id, is_active, is_required, is_filterable, is_statistical, statistics_mode, visualization_type, display_order)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE 
                    is_active = VALUES(is_active),
                    is_required = VALUES(is_required),
                    is_filterable = VALUES(is_filterable),
                    is_statistical = VALUES(is_statistical),
                    statistics_mode = VALUES(statistics_mode),
                    visualization_type = VALUES(visualization_type),
                    display_order = VALUES(display_order)
            `;

        try {
            // We can use a single query with multiple values for better performance
            // but for simplicity and reliability with the current query helper, 
            // we'll run them sequentially or in parallel batches.
            await Promise.all(configs.map(config =>
                query(sql, [
                    templateId,
                    config.fieldId,
                    !!config.isActive,
                    !!config.isRequired,
                    !!config.isFilterable,
                    config.isStatistical !== undefined ? !!config.isStatistical : true,
                    config.statisticsMode || 'avg',
                    config.visualizationType || 'bar',
                    config.displayOrder || 0
                ])
            ));

            logger.info(`Bulk field config updated for template ${templateId}`);
            return true;
        } catch (error) {
            logger.error('Error in bulk update field config:', error);
            throw error;
        }
    }
}

export default FormTemplate;
