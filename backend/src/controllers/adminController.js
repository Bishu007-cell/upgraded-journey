import { User } from '../models/User.js';
import { Organization } from '../models/Organization.js';
import { ActivityLog } from '../models/ActivityLog.js';
import { PdfService } from '../services/pdfService.js';
import { AppError } from '../middleware/errorHandler.js';
import bcrypt from 'bcryptjs';
import { ROLES } from '../utils/permissions.js';

const assignableRoles = [ROLES.ADMIN, ROLES.ZONE_ADMIN, ROLES.WOREDA_ADMIN, ROLES.USER];
const allRoles = [ROLES.SUPERADMIN, ...assignableRoles];

const normalizeNullableNumber = (value) => {
    if (value === undefined || value === null || value === '') return null;
    const parsed = Number(value);
    return Number.isNaN(parsed) ? null : parsed;
};

const sameNumericId = (a, b) => {
    const na = normalizeNullableNumber(a);
    const nb = normalizeNullableNumber(b);
    return na !== null && nb !== null && na === nb;
};

const validateRoleAssignments = async ({ actorRole, role, zoneId, woredaId, departmentId }) => {
    let normalizedZoneId = normalizeNullableNumber(zoneId);
    const normalizedWoredaId = normalizeNullableNumber(woredaId);
    const normalizedDepartmentId = normalizeNullableNumber(departmentId);

    if (role === ROLES.ZONE_ADMIN) {
        if (!normalizedZoneId) throw new AppError('zoneId is required for zone_admin', 400);
        if (normalizedWoredaId) throw new AppError('woredaId is not allowed for zone_admin', 400);
        if (normalizedDepartmentId) {
            const department = await Organization.getDepartmentById(normalizedDepartmentId);
            if (!department || !department.is_active) throw new AppError('Invalid or inactive departmentId', 400);
            if (!sameNumericId(department.zone_id, normalizedZoneId)) throw new AppError('departmentId does not belong to selected zoneId', 400);
        }
    }

    if (role === ROLES.WOREDA_ADMIN) {
        if (!normalizedZoneId || !normalizedWoredaId) {
            throw new AppError('zoneId and woredaId are required for woreda_admin', 400);
        }

        const woreda = await Organization.getWoredaById(normalizedWoredaId);
        if (!woreda || !woreda.is_active) throw new AppError('Invalid or inactive woredaId', 400);
        if (!sameNumericId(woreda.zone_id, normalizedZoneId)) throw new AppError('woredaId does not belong to selected zoneId', 400);

        if (normalizedDepartmentId) {
            const department = await Organization.getDepartmentById(normalizedDepartmentId);
            if (!department || !department.is_active) throw new AppError('Invalid or inactive departmentId', 400);
            if (!sameNumericId(department.zone_id, normalizedZoneId)) throw new AppError('departmentId does not belong to selected zoneId', 400);
        }
    }

    if (role === ROLES.USER) {
        if (!normalizedZoneId) throw new AppError('zoneId is required for user role', 400);
        if (normalizedWoredaId) throw new AppError('woredaId is not allowed for user role', 400);

        if (normalizedDepartmentId) {
            const department = await Organization.getDepartmentById(normalizedDepartmentId);
            if (!department || !department.is_active) throw new AppError('Invalid or inactive departmentId', 400);
            if (!sameNumericId(department.zone_id, normalizedZoneId)) throw new AppError('departmentId does not belong to selected zoneId', 400);
        }
    }

    if (role === ROLES.ADMIN) {
        if (normalizedWoredaId) {
            throw new AppError('woredaId is not allowed for admin', 400);
        }
        if ((normalizedZoneId || normalizedDepartmentId) && actorRole !== ROLES.SUPERADMIN) {
            throw new AppError('Only superadmin can assign admin to zone/department', 403);
        }
        if (normalizedDepartmentId) {
            const department = await Organization.getDepartmentById(normalizedDepartmentId);
            if (!department || !department.is_active) throw new AppError('Invalid or inactive departmentId', 400);
            if (normalizedZoneId && !sameNumericId(department.zone_id, normalizedZoneId)) {
                throw new AppError('departmentId does not belong to selected zoneId', 400);
            }
            if (!normalizedZoneId) {
                normalizedZoneId = normalizeNullableNumber(department.zone_id);
            }
        }
    }

    if (role === ROLES.SUPERADMIN) {
        if (normalizedZoneId || normalizedWoredaId || normalizedDepartmentId) {
            throw new AppError('superadmin cannot be assigned zone/woreda/department', 400);
        }
    }

    return {
        zoneId: normalizedZoneId,
        woredaId: normalizedWoredaId,
        departmentId: normalizedDepartmentId,
    };
};

export const getUsers = async (req, res, next) => {
    try {
        const { page, limit, role, isActive, search } = req.query;
        const includeSuperadmin = req.user.role === ROLES.SUPERADMIN;
        const result = await User.getAll({
            page,
            limit,
            role,
            isActive,
            search,
            includeSuperadmin,
            viewerRole: req.user.role,
            viewerId: req.user.id,
            viewerZoneId: req.user.zone_id ?? null,
            viewerDepartmentId: req.user.department_id ?? null,
        });

        res.status(200).json({
            success: true,
            ...result
        });
    } catch (error) {
        next(error);
    }
};

export const getUser = async (req, res, next) => {
    try {
        const user = await User.findById(req.params.id);

        if (!user) {
            throw new AppError('User not found', 404);
        }
        if (req.user.role !== ROLES.SUPERADMIN && user.role === ROLES.SUPERADMIN) {
            throw new AppError('User not found', 404);
        }

        // Get user's activity logs
        const activityLogs = await ActivityLog.getByUserId(req.params.id, 10);

        res.status(200).json({
            success: true,
            data: {
                ...user,
                recentActivity: activityLogs.data
            }
        });
    } catch (error) {
        next(error);
    }
};

export const createUser = async (req, res, next) => {
    try {
        const { email, password, name, role = 'user', zoneId = null, woredaId = null, departmentId = null } = req.body;

        if (!allRoles.includes(role)) {
            throw new AppError('Invalid role', 400);
        }

        // Admin cannot create superadmin
        if (req.user.role === ROLES.ADMIN && role === ROLES.SUPERADMIN) {
            throw new AppError('Admin cannot create superadmin users', 403);
        }

        // Check if user exists
        const existingUser = await User.findByEmail(email);
        if (existingUser) {
            throw new AppError('User with this email already exists', 409);
        }

        // Hash password
        const passwordHash = await bcrypt.hash(password, 10);
        let scopedZoneId = zoneId;
        let scopedDepartmentId = departmentId;

        if (req.user.role === ROLES.ADMIN && [ROLES.ZONE_ADMIN, ROLES.WOREDA_ADMIN, ROLES.USER].includes(role)) {
            if (!req.user.department_id || !req.user.zone_id) {
                throw new AppError('Admin must have zone and department assignment to create scoped users', 403);
            }
            scopedZoneId = req.user.zone_id;
            scopedDepartmentId = req.user.department_id;
        }

        const validatedAssignments = await validateRoleAssignments({
            actorRole: req.user.role,
            role,
            zoneId: scopedZoneId,
            woredaId,
            departmentId: scopedDepartmentId,
        });

        // Create user
        const userId = await User.create({
            email,
            passwordHash,
            name,
            role,
            zoneId: validatedAssignments.zoneId,
            woredaId: validatedAssignments.woredaId,
            departmentId: validatedAssignments.departmentId,
            createdBy: req.user.id,
        });

        const user = await User.findById(userId);

        // Log activity
        await ActivityLog.create({
            userId: req.user.id,
            action: 'user_created',
            resourceType: 'user',
            resourceId: userId,
            resourceName: name,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(201).json({
            success: true,
            message: 'User created successfully',
            data: user
        });
    } catch (error) {
        next(error);
    }
};

export const updateUser = async (req, res, next) => {
    try {
        const { name, email, role, isActive, password, zoneId, woredaId, departmentId } = req.body;

        // Fetch existing user to compare changes
        const existingUser = await User.findById(req.params.id);
        if (!existingUser) {
            throw new AppError('User not found', 404);
        }

        if (req.user.role === ROLES.ADMIN && existingUser.role === ROLES.SUPERADMIN) {
            throw new AppError('Admin cannot modify superadmin users', 403);
        }
        if (role !== undefined && req.user.role !== ROLES.SUPERADMIN && role !== existingUser.role) {
            throw new AppError('Only superadmin can change user roles', 403);
        }

        if (role !== undefined && !allRoles.includes(role)) {
            throw new AppError('Invalid role', 400);
        }
        if (req.user.role === ROLES.ADMIN && role === ROLES.SUPERADMIN) {
            throw new AppError('Admin cannot assign superadmin role', 403);
        }

        const effectiveRole = role ?? existingUser.role;
        let nextZoneId = zoneId !== undefined ? zoneId : existingUser.zone_id;
        let nextDepartmentId = departmentId !== undefined ? departmentId : existingUser.department_id;

        if (req.user.role === ROLES.ADMIN && [ROLES.ZONE_ADMIN, ROLES.WOREDA_ADMIN, ROLES.USER].includes(effectiveRole)) {
            if (!req.user.department_id || !req.user.zone_id) {
                throw new AppError('Admin must have zone and department assignment to manage scoped users', 403);
            }
            nextZoneId = req.user.zone_id;
            nextDepartmentId = req.user.department_id;
        }

        const validatedAssignments = await validateRoleAssignments({
            actorRole: req.user.role,
            role: effectiveRole,
            zoneId: nextZoneId,
            woredaId: woredaId !== undefined ? woredaId : existingUser.woreda_id,
            departmentId: nextDepartmentId,
        });

        const updateData = { name, email, role, isActive };
        if (password) {
            updateData.passwordHash = await bcrypt.hash(password, 10);
        }
        updateData.zoneId = validatedAssignments.zoneId;
        updateData.woredaId = validatedAssignments.woredaId;
        updateData.departmentId = validatedAssignments.departmentId;

        const updated = await User.update(req.params.id, updateData);

        if (!updated) {
            throw new AppError('No changes made or update failed', 404);
        }

        // Calculate changes
        const changes = {};
        if (name && name !== existingUser.name) changes.name = { from: existingUser.name, to: name };
        if (email && email !== existingUser.email) changes.email = { from: existingUser.email, to: email };
        if (role && role !== existingUser.role) changes.role = { from: existingUser.role, to: role };
        if (isActive !== undefined && Boolean(isActive) !== Boolean(existingUser.is_active)) {
            changes.isActive = { from: existingUser.is_active, to: isActive };
        }
        if (password) changes.password = 'updated';

        // Log activity
        await ActivityLog.create({
            userId: req.user.id,
            action: 'user_updated',
            resourceType: 'user',
            resourceId: req.params.id,
            resourceName: existingUser.name,
            details: changes,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({
            success: true,
            message: 'User updated successfully'
        });
    } catch (error) {
        next(error);
    }
};

export const updateUserStatus = async (req, res, next) => {
    try {
        const { isActive } = req.body;
        // Fetch user for log
        const user = await User.findById(req.params.id);
        if (!user) throw new AppError('User not found', 404);
        if (req.user.role === ROLES.ADMIN && user.role === ROLES.SUPERADMIN) {
            throw new AppError('Admin cannot modify superadmin users', 403);
        }

        const updated = await User.updateStatus(req.params.id, isActive);

        if (!updated) {
            throw new AppError('Status update failed', 404);
        }

        // Log activity
        await ActivityLog.create({
            userId: req.user.id,
            action: isActive ? 'user_activated' : 'user_deactivated',
            resourceType: 'user',
            resourceId: req.params.id,
            resourceName: user.name,
            details: { isActive: { from: user.is_active, to: isActive } },
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({
            success: true,
            message: `User ${isActive ? 'activated' : 'deactivated'} successfully`
        });
    } catch (error) {
        next(error);
    }
};

export const updateUserRole = async (req, res, next) => {
    try {
        if (req.user.role !== ROLES.SUPERADMIN) {
            throw new AppError('Only superadmin can change user roles', 403);
        }
        const { role } = req.body;
        // Fetch user for log
        const user = await User.findById(req.params.id);
        if (!user) throw new AppError('User not found', 404);

        if (!allRoles.includes(role)) {
            throw new AppError('Invalid role', 400);
        }
        if (req.user.role === ROLES.ADMIN && role === ROLES.SUPERADMIN) {
            throw new AppError('Admin cannot assign superadmin role', 403);
        }

        const updated = await User.updateRole(req.params.id, role);

        if (!updated) {
            throw new AppError('Role update failed', 404);
        }

        // Log activity
        await ActivityLog.create({
            userId: req.user.id,
            action: 'user_role_updated',
            resourceType: 'user',
            resourceId: req.params.id,
            resourceName: user.name,
            details: { role: { from: user.role, to: role } },
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({
            success: true,
            message: 'User role updated successfully'
        });
    } catch (error) {
        next(error);
    }
};

export const deleteUser = async (req, res, next) => {
    try {
        const target = await User.findById(req.params.id);
        if (!target) {
            throw new AppError('User not found', 404);
        }
        if (req.user.role === ROLES.ADMIN && target.role === ROLES.SUPERADMIN) {
            throw new AppError('Admin cannot delete superadmin users', 403);
        }

        // Fetch name for log before delete
        const user = target;

        const deleted = await User.delete(req.params.id);

        if (!deleted) {
            throw new AppError('User not found', 404);
        }

        // Log activity
        await ActivityLog.create({
            userId: req.user.id,
            action: 'user_deleted',
            resourceType: 'user',
            resourceId: req.params.id,
            resourceName: user?.name,
            ipAddress: req.ip,
            userAgent: req.get('user-agent')
        });

        res.status(200).json({
            success: true,
            message: 'User deleted successfully'
        });
    } catch (error) {
        next(error);
    }
};

export const getUserStats = async (req, res, next) => {
    try {
        const stats = await User.getStats({
            viewerRole: req.user.role,
            viewerZoneId: req.user.zone_id ?? null,
            viewerDepartmentId: req.user.department_id ?? null,
        });

        res.status(200).json({
            success: true,
            data: stats
        });
    } catch (error) {
        next(error);
    }
};

export const getOrgUnits = async (req, res, next) => {
    try {
        const [zones, woredas, departments] = await Promise.all([
            Organization.listZones(),
            Organization.listWoredas(req.query.zoneId || null),
            Organization.listDepartments(req.query.zoneId || null),
        ]);

        res.status(200).json({
            success: true,
            data: { zones, woredas, departments },
        });
    } catch (error) {
        next(error);
    }
};

const requireSuperadmin = (req) => {
    if (req.user.role !== ROLES.SUPERADMIN) {
        throw new AppError('Superadmin access required for organization mutation', 403);
    }
};

const requireAdminOrSuperadmin = (req) => {
    if (![ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
        throw new AppError('Admin access required for this organization action', 403);
    }
};

export const createZone = async (req, res, next) => {
    try {
        requireSuperadmin(req);
        const { name } = req.body;
        if (!name) throw new AppError('Zone name is required', 400);
        const id = await Organization.createZone(name);
        res.status(201).json({ success: true, data: { id } });
    } catch (error) {
        next(error);
    }
};

export const createWoreda = async (req, res, next) => {
    try {
        requireAdminOrSuperadmin(req);
        const { zoneId, name } = req.body;
        if (!name) throw new AppError('name is required', 400);

        // Admin can create woreda, but if admin is scoped to a zone, force that zone.
        let targetZoneId = zoneId;
        if (req.user.role === ROLES.ADMIN && req.user.zone_id) {
            targetZoneId = req.user.zone_id;
        }

        if (!targetZoneId) throw new AppError('zoneId is required', 400);
        const id = await Organization.createWoreda(targetZoneId, name);
        res.status(201).json({ success: true, data: { id } });
    } catch (error) {
        next(error);
    }
};

export const createDepartment = async (req, res, next) => {
    try {
        requireSuperadmin(req);
        const { zoneId, name } = req.body;
        if (!zoneId || !name) throw new AppError('zoneId and name are required', 400);
        const id = await Organization.createDepartment(zoneId, name);
        res.status(201).json({ success: true, data: { id } });
    } catch (error) {
        next(error);
    }
};

export const deleteZone = async (req, res, next) => {
    try {
        requireSuperadmin(req);
        const deleted = await Organization.deleteZone(req.params.id);
        if (!deleted) throw new AppError('Zone not found', 404);
        res.status(200).json({ success: true, message: 'Zone deleted successfully' });
    } catch (error) {
        next(error);
    }
};

export const deleteWoreda = async (req, res, next) => {
    try {
        requireSuperadmin(req);
        const deleted = await Organization.deleteWoreda(req.params.id);
        if (!deleted) throw new AppError('Woreda not found', 404);
        res.status(200).json({ success: true, message: 'Woreda deleted successfully' });
    } catch (error) {
        next(error);
    }
};

export const deleteDepartment = async (req, res, next) => {
    try {
        requireSuperadmin(req);
        const deleted = await Organization.deleteDepartment(req.params.id);
        if (!deleted) throw new AppError('Department not found', 404);
        res.status(200).json({ success: true, message: 'Department deleted successfully' });
    } catch (error) {
        next(error);
    }
};

export const updateDepartment = async (req, res, next) => {
    try {
        requireSuperadmin(req);
        const { name } = req.body;
        const hasLogoUrl = Object.prototype.hasOwnProperty.call(req.body || {}, 'logoUrl');
        const logoUrl = hasLogoUrl ? req.body.logoUrl : undefined;

        if (name !== undefined && typeof name !== 'string') {
            throw new AppError('name must be a string', 400);
        }
        if (hasLogoUrl && logoUrl !== null && typeof logoUrl !== 'string') {
            throw new AppError('logoUrl must be a string or null', 400);
        }
        if (typeof logoUrl === 'string' && logoUrl.length > 400_000) {
            throw new AppError('logoUrl is too large', 400);
        }
        if (typeof logoUrl === 'string' && !(logoUrl.startsWith('data:image/') || /^https?:\/\//i.test(logoUrl))) {
            throw new AppError('logoUrl must be an image data URL or http(s) URL', 400);
        }

        const updated = await Organization.updateDepartment(req.params.id, {
            ...(name !== undefined ? { name: name.trim() } : {}),
            ...(hasLogoUrl ? { logoUrl } : {}),
        });
        if (!updated) throw new AppError('Department not found', 404);
        res.status(200).json({ success: true, message: 'Department updated successfully' });
    } catch (error) {
        next(error);
    }
};

export const getActivityLogs = async (req, res, next) => {
    try {
        const { page, limit, userId, action, startDate, endDate, search } = req.query;
        const result = await ActivityLog.getAll({
            page,
            limit,
            userId,
            action,
            startDate,
            endDate,
            search,
            viewerRole: req.user.role,
            viewerId: req.user.id,
            viewerZoneId: req.user.zone_id ?? null,
            viewerDepartmentId: req.user.department_id ?? null,
        });

        res.status(200).json({
            success: true,
            ...result
        });
    } catch (error) {
        next(error);
    }
};
export const exportActivityLogsPdf = async (req, res, next) => {
    try {
        const { userId, action, startDate, endDate, search } = req.query;
        const result = await ActivityLog.getAll({
            page: 1,
            limit: 10000,
            userId,
            action,
            startDate,
            endDate,
            search,
            viewerRole: req.user.role,
            viewerId: req.user.id,
            viewerZoneId: req.user.zone_id ?? null,
            viewerDepartmentId: req.user.department_id ?? null,
        });

        const headers = [
            { label: 'Date', property: 'created_at', width: 100 },
            { label: 'User', property: 'user_name', width: 80 },
            { label: 'Action', property: 'action', width: 100 },
            { label: 'Resource', property: 'resource_type', width: 80 },
            { label: 'Name', property: 'resource_name', width: 100 },
            { label: 'IP Address', property: 'ip_address', width: 80 },
        ];

        // Format data for PDF
        const data = result.data.map(log => ({
            ...log,
            created_at: new Date(log.created_at).toLocaleString(),
            action: log.action.split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '),
            resource_type: log.resource_type || '-',
            resource_name: log.resource_name || '-',
        }));

        const buffer = await PdfService.generateTableReport({
            title: 'System Activity Audit Report',
            subtitle: `Generated on ${new Date().toLocaleString()}`,
            headers,
            data
        });

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=activity_report_${Date.now()}.pdf`);
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};
