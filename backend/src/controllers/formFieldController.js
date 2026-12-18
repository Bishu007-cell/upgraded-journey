import { FormField } from '../models/FormField.js';
import { FormTemplate } from '../models/FormTemplate.js';
import { User } from '../models/User.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { AppError } from '../middleware/errorHandler.js';
import { getScopeFilter, ROLES } from '../utils/permissions.js';

export const getFields = async (req, res, next) => {
    try {
        const fields = await FormField.getAll(req.user.id, req.user.role);
        res.status(200).json({ success: true, data: fields });
    } catch (error) {
        next(error);
    }
};

export const getField = async (req, res, next) => {
    try {
        const field = await FormField.getById(req.params.id);
        if (!field) {
            throw new AppError('Field not found', 404);
        }
        res.status(200).json({ success: true, data: field });
    } catch (error) {
        next(error);
    }
};

export const createField = async (req, res, next) => {
    try {
        if (req.body.templateId) {
            const scope = getScopeFilter(req.user);
            const template = await FormTemplate.getById(req.body.templateId, req.user.id, req.user.role, scope);
            if (!template) {
                throw new AppError('Template not found', 404);
            }

            if (![ROLES.SUPERADMIN, ROLES.ADMIN].includes(req.user.role) && template.created_by) {
                const creator = await User.findById(template.created_by);
                if (creator && [ROLES.SUPERADMIN, ROLES.ADMIN].includes(creator.role)) {
                    throw new AppError('Zone and woreda admins cannot configure templates created by admin/superadmin', 403);
                }
            }
        }

        const scopedPayload = {
            ...req.body,
            zoneId: req.body.zoneId ?? req.user.zone_id ?? null,
            woredaId: req.body.woredaId ?? req.user.woreda_id ?? null,
            departmentId: req.body.departmentId ?? req.user.department_id ?? null,
        };
        const id = await FormField.create(scopedPayload, req.user.id, req.body.templateId);

        await ActivityLog.create({
            userId: req.user.id,
            action: 'CREATE_FIELD',
            resourceType: 'field',
            resourceId: id,
            resourceName: req.body.fieldLabel,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(201).json({ success: true, message: 'Field created successfully', data: { id } });
    } catch (error) {
        next(error);
    }
};

export const updateField = async (req, res, next) => {
    try {
        const updated = await FormField.update(req.params.id, req.body);
        if (!updated) {
            throw new AppError('Field not found or is a system field', 404);
        }

        await ActivityLog.create({
            userId: req.user.id,
            action: 'UPDATE_FIELD',
            resourceType: 'field',
            resourceId: req.params.id,
            resourceName: req.body.fieldLabel,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({ success: true, message: 'Field updated successfully' });
    } catch (error) {
        next(error);
    }
};

export const deleteField = async (req, res, next) => {
    try {
        const deleted = await FormField.delete(req.params.id, req.user.id, req.user.role);
        if (!deleted) {
            throw new AppError('Field not found or is a system field', 404);
        }

        // Fetch label before deleting
        const field = await FormField.getById(req.params.id);
        const fieldLabel = field?.field_label || 'Unknown';

        await ActivityLog.create({
            userId: req.user.id,
            action: 'DELETE_FIELD',
            resourceType: 'field',
            resourceId: req.params.id,
            resourceName: fieldLabel,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({ success: true, message: 'Field deleted successfully' });
    } catch (error) {
        next(error);
    }
};

export const deleteFieldOption = async (req, res, next) => {
    try {
        const deleted = await FormField.deleteOption(req.params.optionId);
        if (!deleted) {
            throw new AppError('Option not found', 404);
        }
        res.status(200).json({ success: true, message: 'Option deleted successfully' });
    } catch (error) {
        next(error);
    }
};
export const getBatchOptions = async (req, res, next) => {
    try {
        const { ids } = req.query;
        if (!ids) {
            return res.status(200).json({ success: true, data: {} });
        }

        const fieldIds = ids.split(',').map(id => parseInt(id)).filter(id => !isNaN(id));
        const options = await FormField.getBatchOptions(fieldIds);

        res.status(200).json({ success: true, data: options });
    } catch (error) {
        next(error);
    }
};
