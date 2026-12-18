import { Registration } from '../models/Registration.js';
import { AppError } from '../middleware/errorHandler.js';
import { config } from '../config/env.js';
import logger from '../utils/logger.js';

const resolveZoneAccess = (req, { requireZone = false } = {}) => {
    const role = req.user?.role;
    if (!['zone_admin', 'superadmin'].includes(role || '')) {
        throw new AppError('Only zone admin or superadmin can access audit endpoints', 403);
    }

    if (role === 'zone_admin') {
        if (!req.user?.zone_id) {
            throw new AppError('Zone admin is missing zone assignment', 403);
        }
        if (!req.user?.department_id) {
            throw new AppError('Zone admin is missing department assignment', 403);
        }
        return req.user.zone_id;
    }

    const zoneId = req.query.zoneId ? Number(req.query.zoneId) : null;
    if (requireZone && !zoneId) {
        throw new AppError('zoneId query parameter is required for this superadmin action', 400);
    }
    return zoneId;
};

const mapErrorToAppError = (error, fallbackMessage) => {
    const message = error?.message || fallbackMessage;
    if (message.toLowerCase().includes('not found')) return new AppError(message, 404);
    if (message.toLowerCase().includes('outside your zone')) return new AppError(message, 403);
    if (message.toLowerCase().includes('outside your department')) return new AppError(message, 403);
    if (message.toLowerCase().includes('only pending')) return new AppError(message, 409);
    if (message.toLowerCase().includes('required')) return new AppError(message, 400);
    return new AppError(message, 400);
};

const processInBatches = async (items = [], batchSize, worker) => {
    const results = [];
    for (let i = 0; i < items.length; i += batchSize) {
        const chunk = items.slice(i, i + batchSize);
        const settled = await Promise.allSettled(chunk.map((item) => worker(item)));
        results.push(...settled);
    }
    return results;
};

const canUseSqlBulkPath = () => (
    config.features?.enableZoneAuditSqlBulk
    && ['postgres', 'supabase'].includes(String(config.db?.provider || '').toLowerCase())
);

const getAuditListByStatus = async (req, res, next, status) => {
    try {
        const zoneId = resolveZoneAccess(req, { requireZone: false });
        const result = await Registration.getZoneAuditList({
            zoneId,
            departmentId: req.user?.role === 'zone_admin' ? (req.user.department_id || null) : (req.query.departmentId || null),
            status,
            page: req.query.page,
            limit: req.query.limit,
            woreda: req.query.woreda,
            woredaId: req.query.woredaId,
            startDate: req.query.startDate,
            endDate: req.query.endDate,
        });

        res.status(200).json({
            success: true,
            ...result,
        });
    } catch (error) {
        next(error);
    }
};

export const getPendingSubmissions = async (req, res, next) => {
    await getAuditListByStatus(req, res, next, ['PENDING', 'PARTIALLY_APPROVED']);
};

export const getApprovedSubmissions = async (req, res, next) => {
    await getAuditListByStatus(req, res, next, 'APPROVED');
};

export const getRejectedSubmissions = async (req, res, next) => {
    await getAuditListByStatus(req, res, next, 'REJECTED');
};

export const approveSubmission = async (req, res, next) => {
    try {
        const zoneId = resolveZoneAccess(req, { requireZone: false });
        await Registration.approveByZoneAdmin(
            req.params.id,
            req.user.id,
            zoneId,
            {
                allowAnyZone: req.user?.role === 'superadmin',
                actorDepartmentId: req.user?.role === 'zone_admin' ? (req.user.department_id || null) : null,
            }
        );
        res.status(200).json({ success: true, message: 'Submission approved successfully' });
    } catch (error) {
        next(mapErrorToAppError(error, 'Failed to approve submission'));
    }
};

export const rejectSubmission = async (req, res, next) => {
    try {
        const zoneId = resolveZoneAccess(req, { requireZone: false });
        const reason = String(req.body?.reason || '').trim();
        if (!reason) {
            throw new AppError('Rejection reason is required', 400);
        }

        await Registration.rejectByZoneAdmin(
            req.params.id,
            req.user.id,
            zoneId,
            reason,
            {
                allowAnyZone: req.user?.role === 'superadmin',
                actorDepartmentId: req.user?.role === 'zone_admin' ? (req.user.department_id || null) : null,
            }
        );
        res.status(200).json({ success: true, message: 'Submission rejected successfully' });
    } catch (error) {
        if (error instanceof AppError) {
            next(error);
            return;
        }
        next(mapErrorToAppError(error, 'Failed to reject submission'));
    }
};

export const approveBulkSubmissions = async (req, res, next) => {
    try {
        const startedAt = Date.now();
        const zoneId = resolveZoneAccess(req, { requireZone: false });
        const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0) : [];
        if (ids.length === 0) {
            throw new AppError('ids array is required', 400);
        }

        const useSqlBulk = canUseSqlBulkPath();
        if (useSqlBulk) {
            const { approvedCount, skippedCount } = await Registration.bulkApproveByZoneAdminSql(
                ids,
                req.user.id,
                zoneId,
                {
                    allowAnyZone: req.user?.role === 'superadmin',
                    actorDepartmentId: req.user?.role === 'zone_admin' ? (req.user.department_id || null) : null,
                }
            );

            res.status(200).json({
                success: true,
                message: `Approved ${approvedCount} submission(s)` + (skippedCount ? `, ${skippedCount} skipped` : ''),
                count: approvedCount,
                skippedCount,
                failed: [],
                path: 'sql_bulk',
            });
            logger.info({
                actorId: req.user?.id,
                zoneId,
                idsCount: ids.length,
                approvedCount,
                skippedCount,
                path: 'sql_bulk',
                durationMs: Date.now() - startedAt,
            }, 'zone_audit_bulk_approve completed');
            return;
        }

        const settled = await processInBatches(ids, 12, (id) => Registration.approveByZoneAdmin(id, req.user.id, zoneId, {
            allowAnyZone: req.user?.role === 'superadmin',
            actorDepartmentId: req.user?.role === 'zone_admin' ? (req.user.department_id || null) : null,
        }));
        const failed = settled.map((r, idx) => ({ r, id: ids[idx] }))
            .filter(({ r }) => r.status === 'rejected')
            .map(({ id, r }) => ({ id, error: r.reason?.message || 'Unknown error' }));
        const successCount = ids.length - failed.length;

        res.status(200).json({
            success: true,
            message: `Approved ${successCount} submission(s)` + (failed.length ? `, ${failed.length} failed` : ''),
            count: successCount,
            failed,
            path: 'legacy_batch',
        });
        logger.info({
            actorId: req.user?.id,
            zoneId,
            idsCount: ids.length,
            approvedCount: successCount,
            failedCount: failed.length,
            path: 'legacy_batch',
            durationMs: Date.now() - startedAt,
        }, 'zone_audit_bulk_approve completed');
    } catch (error) {
        if (error instanceof AppError) {
            next(error);
            return;
        }
        next(mapErrorToAppError(error, 'Failed to bulk approve submissions'));
    }
};

export const rejectBulkSubmissions = async (req, res, next) => {
    try {
        const startedAt = Date.now();
        const zoneId = resolveZoneAccess(req, { requireZone: false });
        const ids = Array.isArray(req.body?.ids) ? req.body.ids.map((id) => Number(id)).filter((id) => Number.isInteger(id) && id > 0) : [];
        const reason = String(req.body?.reason || '').trim();
        if (ids.length === 0) {
            throw new AppError('ids array is required', 400);
        }
        if (!reason) {
            throw new AppError('Rejection reason is required', 400);
        }

        const useSqlBulk = canUseSqlBulkPath();
        if (useSqlBulk) {
            const { rejectedCount, skippedCount } = await Registration.bulkRejectByZoneAdminSql(
                ids,
                req.user.id,
                zoneId,
                reason,
                {
                    allowAnyZone: req.user?.role === 'superadmin',
                    actorDepartmentId: req.user?.role === 'zone_admin' ? (req.user.department_id || null) : null,
                }
            );

            res.status(200).json({
                success: true,
                message: `Rejected ${rejectedCount} submission(s)` + (skippedCount ? `, ${skippedCount} skipped` : ''),
                count: rejectedCount,
                skippedCount,
                failed: [],
                path: 'sql_bulk',
            });
            logger.info({
                actorId: req.user?.id,
                zoneId,
                idsCount: ids.length,
                rejectedCount,
                skippedCount,
                path: 'sql_bulk',
                durationMs: Date.now() - startedAt,
            }, 'zone_audit_bulk_reject completed');
            return;
        }

        const settled = await processInBatches(ids, 12, (id) => Registration.rejectByZoneAdmin(id, req.user.id, zoneId, reason, {
            allowAnyZone: req.user?.role === 'superadmin',
            actorDepartmentId: req.user?.role === 'zone_admin' ? (req.user.department_id || null) : null,
        }));
        const failed = settled.map((r, idx) => ({ r, id: ids[idx] }))
            .filter(({ r }) => r.status === 'rejected')
            .map(({ id, r }) => ({ id, error: r.reason?.message || 'Unknown error' }));
        const successCount = ids.length - failed.length;

        res.status(200).json({
            success: true,
            message: `Rejected ${successCount} submission(s)` + (failed.length ? `, ${failed.length} failed` : ''),
            count: successCount,
            failed,
            path: 'legacy_batch',
        });
        logger.info({
            actorId: req.user?.id,
            zoneId,
            idsCount: ids.length,
            rejectedCount: successCount,
            failedCount: failed.length,
            path: 'legacy_batch',
            durationMs: Date.now() - startedAt,
        }, 'zone_audit_bulk_reject completed');
    } catch (error) {
        if (error instanceof AppError) {
            next(error);
            return;
        }
        next(mapErrorToAppError(error, 'Failed to bulk reject submissions'));
    }
};
