import { ActivityLog } from '../models/ActivityLog.js';
import { PdfService } from '../services/pdfService.js';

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
