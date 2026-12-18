import { FormTemplate } from '../models/FormTemplate.js';
import { Organization, TemplateShare } from '../models/Organization.js';
import { User } from '../models/User.js';
import { TemplateGroup } from '../models/TemplateGroup.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { AppError } from '../middleware/errorHandler.js';
import { getScopeFilter, ROLES } from '../utils/permissions.js';

const appendUniqueSheet = (xlsxLib, workbook, baseName, sheet) => {
    const safeBaseRaw = String(baseName || 'Template')
        .replace(/[:\\/?*\[\]]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    const safeBase = (safeBaseRaw || 'Template').slice(0, 31);
    let name = safeBase;
    let idx = 1;
    while (workbook.SheetNames.includes(name)) {
        const suffix = `_${idx}`;
        name = `${safeBase.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
        idx += 1;
    }
    xlsxLib.utils.book_append_sheet(workbook, sheet, name);
};

const assertCanConfigureTemplate = async (req, templateId) => {
    const scope = getScopeFilter(req.user);
    const template = await FormTemplate.getById(templateId, req.user.id, req.user.role, scope);
    if (!template) {
        throw new AppError('Template not found', 404);
    }

    if (![ROLES.SUPERADMIN, ROLES.ADMIN].includes(req.user.role) && template.created_by) {
        const creator = await User.findById(template.created_by);
        if (creator && [ROLES.SUPERADMIN, ROLES.ADMIN].includes(creator.role)) {
            throw new AppError('Zone and woreda admins cannot configure templates created by admin/superadmin', 403);
        }
    }

    return template;
};

const assertCanManageTemplateShares = async (req, templateId) => {
    if (![ROLES.WOREDA_ADMIN, ROLES.ZONE_ADMIN, ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
        throw new AppError('You do not have permission to manage template shares', 403);
    }

    const scope = getScopeFilter(req.user);
    const template = await FormTemplate.getById(templateId, req.user.id, req.user.role, scope);
    if (!template) {
        throw new AppError('Template not found', 404);
    }

    if ([ROLES.WOREDA_ADMIN, ROLES.ZONE_ADMIN].includes(req.user.role) && Number(template.created_by) !== Number(req.user.id)) {
        throw new AppError('You can only manage shares for templates you created', 403);
    }

    return template;
};

export const getTemplates = async (req, res, next) => {
    try {
        if (req.user.role === ROLES.ADMIN && (!req.user.zone_id || !req.user.department_id)) {
            throw new AppError('Admin must be assigned to both zone and department to view templates', 403);
        }
        if (req.user.role === ROLES.WOREDA_ADMIN && (!req.user.zone_id || !req.user.woreda_id || !req.user.department_id)) {
            throw new AppError('Woreda admin must be assigned to zone, woreda, and department to view templates', 403);
        }
        const scope = getScopeFilter(req.user);
        const userId = ['superadmin', 'admin'].includes(req.user.role)
            ? (req.query.createdBy ? Number(req.query.createdBy) : null)
            : req.user.id;
        const filters = {
            groupId: req.query.groupId ? Number(req.query.groupId) : null,
        };
        const templates = await FormTemplate.getAll(userId, req.user.role, scope, filters);
        res.status(200).json({ success: true, data: templates });
    } catch (error) {
        next(error);
    }
};

export const getActiveTemplates = async (req, res, next) => {
    try {
        if (req.user.role === ROLES.ADMIN && (!req.user.zone_id || !req.user.department_id)) {
            throw new AppError('Admin must be assigned to both zone and department to view templates', 403);
        }
        if (req.user.role === ROLES.WOREDA_ADMIN && (!req.user.zone_id || !req.user.woreda_id || !req.user.department_id)) {
            throw new AppError('Woreda admin must be assigned to zone, woreda, and department to view templates', 403);
        }
        const scope = getScopeFilter(req.user);
        const userId = ['superadmin', 'admin'].includes(req.user.role)
            ? (req.query.createdBy ? Number(req.query.createdBy) : null)
            : req.user.id;
        const filters = {
            groupId: req.query.groupId ? Number(req.query.groupId) : null,
        };
        const templates = await FormTemplate.getActive(userId, req.user.role, scope, filters);
        res.status(200).json({ success: true, data: templates });
    } catch (error) {
        next(error);
    }
};

export const getTemplate = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        const template = await FormTemplate.getById(req.params.id, req.user.id, req.user.role, scope);
        if (!template) {
            throw new AppError('Template not found', 404);
        }
        res.status(200).json({ success: true, data: template });
    } catch (error) {
        next(error);
    }
};

export const createTemplate = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        if (req.user.role === ROLES.ADMIN && (!req.user.zone_id || !req.user.department_id)) {
            throw new AppError('Admin must be assigned to both zone and department before creating templates', 403);
        }
        if (req.user.role === ROLES.WOREDA_ADMIN && (!req.user.zone_id || !req.user.woreda_id || !req.user.department_id)) {
            throw new AppError('Woreda admin must be assigned to zone, woreda, and department before creating templates', 403);
        }
        let zoneId = req.body.zoneId ? Number(req.body.zoneId) : null;
        let woredaId = req.body.woredaId ? Number(req.body.woredaId) : null;

        if ((zoneId && woredaId) || (!zoneId && !woredaId)) {
            throw new AppError('Select exactly one owner unit: either zone or woreda', 400);
        }

        if (req.user.role === ROLES.ZONE_ADMIN) {
            if (!req.user.zone_id) throw new AppError('Zone admin is missing zone assignment', 403);
            zoneId = req.user.zone_id;
            woredaId = null;
        } else if (req.user.role === ROLES.WOREDA_ADMIN) {
            if (!req.user.woreda_id) throw new AppError('Woreda admin is missing woreda assignment', 403);
            zoneId = req.user.zone_id || null;
            woredaId = req.user.woreda_id;
        } else if (![ROLES.SUPERADMIN, ROLES.ADMIN].includes(req.user.role)) {
            throw new AppError('Only admin roles can create templates', 403);
        }

        if (woredaId) {
            const woreda = await Organization.getWoredaById(woredaId);
            if (!woreda || !woreda.is_active) {
                throw new AppError('Selected woreda is invalid or inactive', 400);
            }
            if ([ROLES.SUPERADMIN, ROLES.ADMIN].includes(req.user.role)) {
                zoneId = woreda.zone_id;
            } else if (req.user.zone_id && req.user.zone_id !== woreda.zone_id) {
                throw new AppError('Selected woreda does not belong to your zone', 403);
            }
        }

        if (zoneId && !woredaId) {
            const zone = await Organization.getZoneById(zoneId);
            if (!zone || !zone.is_active) {
                throw new AppError('Selected zone is invalid or inactive', 400);
            }
            if (req.user.role === ROLES.ZONE_ADMIN && req.user.zone_id !== zoneId) {
                throw new AppError('You can only create templates for your assigned zone', 403);
            }
        }

        if ([ROLES.ADMIN, ROLES.ZONE_ADMIN].includes(req.user.role)) {
            const approvalFrequency = String(req.body.approvalFrequency || '').toUpperCase();
            const requiredApprovalsPerPeriod = Number(req.body.requiredApprovalsPerPeriod);
            if (!['ONCE', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(approvalFrequency)) {
                throw new AppError('approvalFrequency is required for admin/zone_admin and must be ONCE, WEEKLY, MONTHLY, or YEARLY', 400);
            }
            if (!Number.isInteger(requiredApprovalsPerPeriod) || requiredApprovalsPerPeriod < 1) {
                throw new AppError('requiredApprovalsPerPeriod is required for admin/zone_admin and must be a positive integer', 400);
            }
            req.body.approvalFrequency = approvalFrequency;
            req.body.requiredApprovalsPerPeriod = requiredApprovalsPerPeriod;
        } else {
            req.body.approvalFrequency = String(req.body.approvalFrequency || 'ONCE').toUpperCase();
            req.body.requiredApprovalsPerPeriod = Number(req.body.requiredApprovalsPerPeriod || 1);
        }

        const payload = {
            ...req.body,
            zoneId,
            woredaId,
            groupId: req.body.groupId ? Number(req.body.groupId) : null,
        };

        if (payload.groupId) {
            const group = await TemplateGroup.getById(payload.groupId, req.user.id, req.user.role, scope);
            if (!group) {
                throw new AppError('Selected group not found or not accessible', 400);
            }
            if (Number(group.created_by) !== Number(req.user.id) && ![ROLES.SUPERADMIN, ROLES.ADMIN].includes(req.user.role)) {
                throw new AppError('You can assign templates only to your own groups', 403);
            }
        }

        const duplicateInScope = await FormTemplate.findByNameInOwnerScope(req.body.templateName, {
            zoneId,
            woredaId,
            createdBy: req.user.id,
        });
        if (duplicateInScope) {
            throw new AppError('You already have a template with this name in this organization unit', 409);
        }

        const id = await FormTemplate.create(payload, req.user.id, scope);

        await ActivityLog.create({
            userId: req.user.id,
            action: 'CREATE_TEMPLATE',
            resourceType: 'template',
            resourceId: id,
            resourceName: req.body.templateName,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(201).json({ success: true, message: 'Template created successfully', data: { id } });
    } catch (error) {
        next(error);
    }
};

export const updateTemplate = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        if (req.body.groupId !== undefined && req.body.groupId !== null && String(req.body.groupId) !== '') {
            const groupId = Number(req.body.groupId);
            if (!Number.isFinite(groupId) || groupId <= 0) {
                throw new AppError('Invalid groupId', 400);
            }
            const group = await TemplateGroup.getById(groupId, req.user.id, req.user.role, scope);
            if (!group) {
                throw new AppError('Selected group not found or not accessible', 400);
            }
            if (Number(group.created_by) !== Number(req.user.id) && ![ROLES.SUPERADMIN, ROLES.ADMIN].includes(req.user.role)) {
                throw new AppError('You can assign templates only to your own groups', 403);
            }
        }
        const updated = await FormTemplate.update(req.params.id, req.body, req.user.id, req.user.role, scope);
        if (!updated) {
            throw new AppError('Template not found', 404);
        }

        await ActivityLog.create({
            userId: req.user.id,
            action: 'UPDATE_TEMPLATE',
            resourceType: 'template',
            resourceId: req.params.id,
            resourceName: req.body.templateName,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({ success: true, message: 'Template updated successfully' });
    } catch (error) {
        next(error);
    }
};

export const deleteTemplate = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        const template = await FormTemplate.getById(req.params.id, req.user.id, req.user.role, scope);
        if (!template) {
            throw new AppError('Template not found or cannot be deleted', 404);
        }

        if (![ROLES.SUPERADMIN, ROLES.ADMIN].includes(req.user.role) && template.created_by) {
            const creator = await User.findById(template.created_by);
            if (creator && [ROLES.SUPERADMIN, ROLES.ADMIN].includes(creator.role)) {
                throw new AppError('Zone and woreda admins cannot delete templates created by admin/superadmin', 403);
            }
        }

        const deleted = await FormTemplate.delete(req.params.id, req.user.id, req.user.role, scope);
        if (!deleted) {
            throw new AppError('Template not found or cannot be deleted', 404);
        }

        await ActivityLog.create({
            userId: req.user.id,
            action: 'DELETE_TEMPLATE',
            resourceType: 'template',
            resourceId: req.params.id,
            resourceName: template.template_name || 'Unknown',
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({ success: true, message: 'Template deleted successfully' });
    } catch (error) {
        next(error);
    }
};

export const removeFieldFromTemplate = async (req, res, next) => {
    try {
        const { id, fieldId } = req.params;
        await assertCanConfigureTemplate(req, id);
        await FormTemplate.removeFieldConfig(id, fieldId);

        res.status(200).json({ success: true, message: 'Field removed from template successfully' });
    } catch (error) {
        next(error);
    }
};

export const setDefaultTemplate = async (req, res, next) => {
    try {
        await FormTemplate.setDefault(req.params.id);

        const scope = getScopeFilter(req.user);
        const template = await FormTemplate.getById(req.params.id, req.user.id, req.user.role, scope);
        const templateName = template?.template_name || 'Unknown';

        await ActivityLog.create({
            userId: req.user.id,
            action: 'SET_DEFAULT_TEMPLATE',
            resourceType: 'template',
            resourceId: req.params.id,
            resourceName: templateName,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({ success: true, message: 'Default template set successfully' });
    } catch (error) {
        next(error);
    }
};

export const getTemplateFields = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        const fields = await FormTemplate.getFieldsConfig(req.params.id, req.user.id, req.user.role, scope);
        res.status(200).json({ success: true, data: fields });
    } catch (error) {
        next(error);
    }
};

export const updateFieldConfig = async (req, res, next) => {
    try {
        await assertCanConfigureTemplate(req, req.params.id);
        await FormTemplate.updateFieldConfig(req.params.id, req.params.fieldId, req.body);
        res.status(200).json({ success: true, message: 'Field configuration updated successfully' });
    } catch (error) {
        next(error);
    }
};

export const bulkUpdateFieldConfig = async (req, res, next) => {
    try {
        await assertCanConfigureTemplate(req, req.params.id);
        if (!req.body.fields || !Array.isArray(req.body.fields)) {
            throw new AppError('Field configuration must be an array', 400);
        }
        await FormTemplate.bulkUpdateFieldConfig(req.params.id, req.body.fields);
        res.status(200).json({ success: true, message: 'Bulk field configuration updated successfully' });
    } catch (error) {
        next(error);
    }
};

export const shareTemplate = async (req, res, next) => {
    try {
        if (![ROLES.WOREDA_ADMIN, ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only woreda/admin/superadmin can share templates', 403);
        }

        const scope = getScopeFilter(req.user);
        const template = await FormTemplate.getById(req.params.id, req.user.id, req.user.role, scope);
        if (!template) {
            throw new AppError('Template not found', 404);
        }

        if (req.user.role === ROLES.WOREDA_ADMIN && Number(template.created_by) !== Number(req.user.id)) {
            throw new AppError('Woreda admins can only share templates they created', 403);
        }

        const { targetZoneId, targetDepartmentId } = req.body;
        if (!targetZoneId) {
            throw new AppError('targetZoneId is required', 400);
        }

        await TemplateShare.shareTemplate({
            templateId: req.params.id,
            sharedBy: req.user.id,
            targetZoneId,
            targetDepartmentId: targetDepartmentId || null,
        });

        res.status(200).json({ success: true, message: 'Template shared successfully' });
    } catch (error) {
        next(error);
    }
};

export const getReceivedSharedTemplates = async (req, res, next) => {
    try {
        const zoneId = req.user.zone_id;
        if (!zoneId) {
            return res.status(200).json({ success: true, data: [] });
        }

        const includeAllDepartments = req.user.role === ROLES.ZONE_ADMIN;
        const templates = await TemplateShare.getByZoneAndDepartment(zoneId, req.user.department_id || null, includeAllDepartments);
        res.status(200).json({ success: true, data: templates });
    } catch (error) {
        next(error);
    }
};

export const getTemplateShares = async (req, res, next) => {
    try {
        await assertCanManageTemplateShares(req, req.params.id);
        const shares = await TemplateShare.getByTemplateId(req.params.id);
        res.status(200).json({ success: true, data: shares });
    } catch (error) {
        next(error);
    }
};

export const removeTemplateShare = async (req, res, next) => {
    try {
        await assertCanManageTemplateShares(req, req.params.id);
        const { targetZoneId, targetDepartmentId } = req.body;
        if (!targetZoneId) {
            throw new AppError('targetZoneId is required', 400);
        }

        const removed = await TemplateShare.removeTemplateShare({
            templateId: req.params.id,
            targetZoneId: Number(targetZoneId),
            targetDepartmentId: targetDepartmentId ? Number(targetDepartmentId) : null,
        });

        if (!removed) {
            throw new AppError('Template share not found', 404);
        }

        res.status(200).json({ success: true, message: 'Template share removed successfully' });
    } catch (error) {
        next(error);
    }
};

export const getTemplateGroups = async (req, res, next) => {
    try {
        if (req.user.role === ROLES.ADMIN && (!req.user.zone_id || !req.user.department_id)) {
            throw new AppError('Admin must be assigned to both zone and department to view template groups', 403);
        }
        if (req.user.role === ROLES.WOREDA_ADMIN && (!req.user.zone_id || !req.user.woreda_id || !req.user.department_id)) {
            throw new AppError('Woreda admin must be assigned to zone, woreda, and department to view template groups', 403);
        }
        const scope = getScopeFilter(req.user);
        const userId = ['superadmin', 'admin'].includes(req.user.role)
            ? (req.query.createdBy ? Number(req.query.createdBy) : null)
            : req.user.id;
        const groups = await TemplateGroup.getAll(userId, req.user.role, scope);
        res.status(200).json({ success: true, data: groups });
    } catch (error) {
        next(error);
    }
};

export const createTemplateGroup = async (req, res, next) => {
    try {
        if (req.user.role === ROLES.ADMIN && (!req.user.zone_id || !req.user.department_id)) {
            throw new AppError('Admin must be assigned to both zone and department before creating template groups', 403);
        }
        if (req.user.role === ROLES.WOREDA_ADMIN && (!req.user.zone_id || !req.user.woreda_id || !req.user.department_id)) {
            throw new AppError('Woreda admin must be assigned to zone, woreda, and department before creating template groups', 403);
        }
        const groupName = String(req.body.groupName || '').trim();
        if (!groupName) {
            throw new AppError('groupName is required', 400);
        }

        const duplicate = await TemplateGroup.existsNameInScope(groupName, req.user);
        if (duplicate) {
            throw new AppError('A template group with this name already exists in your scope', 409);
        }

        const id = await TemplateGroup.create(req.body, req.user);
        res.status(201).json({ success: true, data: { id }, message: 'Template group created successfully' });
    } catch (error) {
        next(error);
    }
};

export const updateTemplateGroup = async (req, res, next) => {
    try {
        const groupName = String(req.body.groupName || '').trim();
        if (!groupName) {
            throw new AppError('groupName is required', 400);
        }

        const updated = await TemplateGroup.update(req.params.id, req.body, req.user, req.user.role);
        if (!updated) {
            throw new AppError('Template group not found or access denied', 404);
        }
        res.status(200).json({ success: true, message: 'Template group updated successfully' });
    } catch (error) {
        next(error);
    }
};

export const deleteTemplateGroup = async (req, res, next) => {
    try {
        const deleted = await TemplateGroup.softDelete(req.params.id, req.user, req.user.role);
        if (!deleted) {
            throw new AppError('Template group not found or access denied', 404);
        }
        res.status(200).json({ success: true, message: 'Template group deleted successfully' });
    } catch (error) {
        next(error);
    }
};

export const getGroupTemplates = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        const group = await TemplateGroup.getById(req.params.id, req.user.id, req.user.role, scope);
        if (!group) {
            throw new AppError('Template group not found', 404);
        }
        const userId = ['superadmin', 'admin'].includes(req.user.role) ? null : req.user.id;
        const templates = await FormTemplate.getAll(userId, req.user.role, scope, { groupId: Number(req.params.id) });
        res.status(200).json({ success: true, data: templates });
    } catch (error) {
        next(error);
    }
};

export const exportGroupTemplateWorkbook = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        const groupId = Number(req.query.groupId);
        if (!Number.isFinite(groupId) || groupId <= 0) {
            throw new AppError('groupId is required', 400);
        }

        const userId = ['superadmin', 'admin'].includes(req.user.role) ? null : req.user.id;
        const templates = await FormTemplate.getAll(userId, req.user.role, scope, { groupId });
        if (!templates.length) {
            throw new AppError('No templates found in selected group', 404);
        }
        const group = await TemplateGroup.getById(groupId, req.user.id, req.user.role, scope);

        const xlsx = await import('xlsx');
        const xlsxLib = xlsx.default || xlsx;
        const workbook = xlsxLib.utils.book_new();

        for (const template of templates) {
            const fields = await FormTemplate.getFieldsConfig(template.id, req.user.id, req.user.role, scope);
            const activeFields = fields.filter((f) => f.is_active);
            if (!activeFields.length) continue;
            const headers = activeFields.map((f) => String(f.field_label || f.field_name));
            const sheetData = [headers];
            const sheet = xlsxLib.utils.aoa_to_sheet(sheetData);
            appendUniqueSheet(xlsxLib, workbook, template.template_name || `Template_${template.id}`, sheet);
        }

        if (workbook.SheetNames.length === 0) {
            throw new AppError('No active template fields found in selected group', 400);
        }

        const filenameSafeGroup = String(group?.group_name || `group_${groupId}`).replace(/[^a-zA-Z0-9_-]+/g, '_');
        const buffer = xlsxLib.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=${filenameSafeGroup}_templates.xlsx`);
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};

export const exportTemplateWorkbook = async (req, res, next) => {
    try {
        const scope = getScopeFilter(req.user);
        const templateId = Number(req.query.templateId);
        if (!Number.isFinite(templateId) || templateId <= 0) {
            throw new AppError('templateId is required', 400);
        }

        const template = await FormTemplate.getById(templateId, req.user.id, req.user.role, scope);
        if (!template) {
            throw new AppError('Template not found', 404);
        }

        const fields = await FormTemplate.getFieldsConfig(templateId, req.user.id, req.user.role, scope);
        const activeFields = fields.filter((f) => f.is_active);
        if (!activeFields.length) {
            throw new AppError('No active fields found for selected template', 400);
        }

        const xlsx = await import('xlsx');
        const xlsxLib = xlsx.default || xlsx;
        const workbook = xlsxLib.utils.book_new();
        const headers = activeFields.map((f) => String(f.field_label || f.field_name));
        const worksheet = xlsxLib.utils.aoa_to_sheet([headers]);
        appendUniqueSheet(xlsxLib, workbook, template.template_name || `Template_${templateId}`, worksheet);

        const filenameSafeTemplate = String(template.template_name || 'template').replace(/[^a-zA-Z0-9_-]+/g, '_');
        const buffer = xlsxLib.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        res.setHeader('Content-Disposition', `attachment; filename=${filenameSafeTemplate}_template.xlsx`);
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};
