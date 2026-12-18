import { Organization } from '../models/Organization.js';

export const getUnits = async (req, res, next) => {
    try {
        const requestedZoneId = req.query.zoneId ? Number(req.query.zoneId) : null;
        const userZoneId = req.user?.zone_id ? Number(req.user.zone_id) : null;
        const isSuperAdmin = req.user?.role === 'superadmin';
        if (!isSuperAdmin && requestedZoneId && userZoneId && requestedZoneId !== userZoneId) {
            return res.status(200).json({
                success: true,
                data: { zones: await Organization.listZones(), woredas: [], departments: [] },
            });
        }

        const zoneId = isSuperAdmin
            ? (requestedZoneId || null)
            : (userZoneId || null);
        const canSeeWoredas = Boolean(zoneId) && (isSuperAdmin || Boolean(userZoneId));
        const zonesPromise = Organization.listZones();
        const [zones, woredas, departments] = await Promise.all([
            zonesPromise,
            canSeeWoredas ? Organization.listWoredas(zoneId) : Promise.resolve([]),
            canSeeWoredas ? Organization.listDepartments(zoneId) : Promise.resolve([]),
        ]);

        res.status(200).json({
            success: true,
            data: { zones, woredas, departments },
        });
    } catch (error) {
        next(error);
    }
};
