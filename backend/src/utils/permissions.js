import { AppError } from '../middleware/errorHandler.js';

export const ROLES = {
    SUPERADMIN: 'superadmin',
    ADMIN: 'admin',
    ZONE_ADMIN: 'zone_admin',
    WOREDA_ADMIN: 'woreda_admin',
    USER: 'user',
};

export const canMutateData = (role) => {
    return role !== ROLES.ADMIN;
};

export const assertCanMutateData = (req) => {
    if (!canMutateData(req.user?.role)) {
        throw new AppError('Admin is read-only for registration data manipulation', 403);
    }
};

export const getScopeFilter = (user) => {
    const role = user?.role;

    if (!user || role === ROLES.SUPERADMIN) {
        return { allowAll: true };
    }

    if (role === ROLES.ADMIN) {
        if (user.department_id && user.zone_id) {
            return {
                role,
                userId: user.id,
                zoneId: user.zone_id || null,
                departmentId: user.department_id || null,
            };
        }
        // Unscoped admin must never get global visibility.
        return { role, userId: user.id, zoneId: null, departmentId: null };
    }

    if (role === ROLES.ZONE_ADMIN) {
        return {
            role,
            userId: user.id,
            zoneId: user.zone_id || null,
            departmentId: user.department_id || null
        };
    }

    if (role === ROLES.WOREDA_ADMIN) {
        return {
            role,
            userId: user.id,
            zoneId: user.zone_id || null,
            woredaId: user.woreda_id || null,
            departmentId: user.department_id || null
        };
    }

    return { role, userId: user.id, createdBy: user.id };
};
