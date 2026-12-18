import { Registration } from '../models/Registration.js';
import { AppError } from '../middleware/errorHandler.js';

const resolveZoneAccess = (req) => {
    const role = req.user?.role;
    if (!['zone_admin', 'superadmin'].includes(role || '')) {
        throw new AppError('Only zone admin or superadmin can access reliability endpoints', 403);
    }

    if (role === 'zone_admin') {
        if (!req.user?.zone_id) {
            throw new AppError('Zone admin is missing zone assignment', 403);
        }
        return req.user.zone_id;
    }

    const zoneId = req.query.zoneId ? Number(req.query.zoneId) : null;
    if (!zoneId) {
        throw new AppError('zoneId query parameter is required for superadmin reliability queries', 400);
    }
    return zoneId;
};

const getConfidence = (score) => {
    if (score >= 90) return { level: 'HIGH_TRUST', label: 'High Trust', color: 'green' };
    if (score >= 70) return { level: 'MODERATE', label: 'Moderate', color: 'yellow' };
    if (score >= 50) return { level: 'RISK', label: 'Risk', color: 'orange' };
    return { level: 'CRITICAL', label: 'Critical', color: 'red' };
};

export const getZoneReliability = async (req, res, next) => {
    try {
        const zoneId = resolveZoneAccess(req);
        const rows = await Registration.getZoneReliability(zoneId);
        const data = rows.map((row) => ({
            ...row,
            confidence: getConfidence(row.finalScore ?? row.reliabilityScore),
            lowReliabilityAlert: (row.finalScore ?? row.reliabilityScore) < 60,
        }));

        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};

export const getZoneReliabilityByWoreda = async (req, res, next) => {
    try {
        const zoneId = resolveZoneAccess(req);
        const record = await Registration.getZoneReliabilityByWoreda(zoneId, req.params.woredaId);
        if (!record) {
            throw new AppError('Woreda reliability record not found', 404);
        }

        res.status(200).json({
            success: true,
            data: {
                ...record,
                confidence: getConfidence(record.finalScore ?? record.reliabilityScore),
                lowReliabilityAlert: (record.finalScore ?? record.reliabilityScore) < 60,
            },
        });
    } catch (error) {
        next(error);
    }
};

export const getApprovalCycleMonitoring = async (req, res, next) => {
    try {
        const zoneId = resolveZoneAccess(req);
        const data = await Registration.getZoneApprovalCycleMonitoringByTemplateGroup(zoneId);
        res.status(200).json({ success: true, data });
    } catch (error) {
        next(error);
    }
};
