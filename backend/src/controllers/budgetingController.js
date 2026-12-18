import { AppError } from '../middleware/errorHandler.js';
import { ROLES } from '../utils/permissions.js';
import { Budgeting } from '../models/Budgeting.js';
import { BudgetingService } from '../services/budgetingService.js';
import { createScoringModelJob, getScoringModelJob } from '../services/scoringModelJobService.js';

const requireScopedZoneDepartment = async (req) => {
    const zoneId = Number(req.user?.zone_id || 0);
    const departmentId = Number(req.user?.department_id || 0);
    if (zoneId && departmentId) {
        return { zoneId, departmentId, isGlobal: false };
    }

    if (req.user?.role !== ROLES.SUPERADMIN) {
        throw new AppError('User must be assigned to zone and department', 403);
    }

    const explicitZoneId = Number(req.body?.zoneId || req.query?.zoneId || 0);
    const explicitDepartmentId = Number(req.body?.departmentId || req.query?.departmentId || 0);
    if (explicitZoneId && explicitDepartmentId) {
        return { zoneId: explicitZoneId, departmentId: explicitDepartmentId, isGlobal: false };
    }

    const fiscalYearId = Number(req.body?.fiscalYearId || req.query?.fiscalYearId || 0);
    if (fiscalYearId > 0) {
        const scope = await Budgeting.getFiscalYearScope(fiscalYearId);
        if (scope?.zone_id && scope?.department_id) {
            return { zoneId: Number(scope.zone_id), departmentId: Number(scope.department_id), isGlobal: false };
        }
    }

    if ((req.path || '').includes('/group-budgets/')) {
        const groupBudgetId = Number(req.params?.id || req.query?.groupBudgetId || req.body?.groupBudgetId || 0);
        if (groupBudgetId > 0) {
            const scope = await Budgeting.getGroupBudgetScope(groupBudgetId);
            if (scope?.zone_id && scope?.department_id) {
                return { zoneId: Number(scope.zone_id), departmentId: Number(scope.department_id), isGlobal: false };
            }
        }
    }

    if ((req.path || '').includes('/allocations/')) {
        const allocationId = Number(req.params?.id || 0);
        if (allocationId > 0) {
            const scope = await Budgeting.getAllocationScope(allocationId);
            if (scope?.zone_id && scope?.department_id) {
                return { zoneId: Number(scope.zone_id), departmentId: Number(scope.department_id), isGlobal: false };
            }
        }
    }

    if ((req.path || '').includes('/fiscal-years/') && Number(req.params?.id || 0) > 0) {
        const scope = await Budgeting.getFiscalYearScope(Number(req.params.id));
        if (scope?.zone_id && scope?.department_id) {
            return { zoneId: Number(scope.zone_id), departmentId: Number(scope.department_id), isGlobal: false };
        }
    }

    return { zoneId: null, departmentId: null, isGlobal: true };
};

export const createFiscalYear = async (req, res, next) => {
    try {
        if (![ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only admin/superadmin can create fiscal years', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) {
            throw new AppError('Superadmin must provide zoneId and departmentId to create fiscal year', 400);
        }
        const id = await Budgeting.createFiscalYear({
            zoneId,
            departmentId,
            name: req.body.name,
            startDate: req.body.startDate,
            endDate: req.body.endDate,
            createdBy: req.user.id,
        });
        res.status(201).json({ success: true, data: { id } });
    } catch (error) {
        next(error);
    }
};

export const listFiscalYears = async (req, res, next) => {
    try {
        const { zoneId, departmentId, isGlobal } = await requireScopedZoneDepartment(req);
        const rows = isGlobal
            ? await Budgeting.listFiscalYearsAll()
            : await Budgeting.listFiscalYears({ zoneId, departmentId });
        res.status(200).json({ success: true, data: rows });
    } catch (error) {
        next(error);
    }
};

export const activateFiscalYear = async (req, res, next) => {
    try {
        if (![ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only admin/superadmin can activate fiscal years', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for fiscal year activation', 400);
        const id = await Budgeting.setFiscalYearActive({
            fiscalYearId: Number(req.params.id),
            zoneId,
            departmentId,
            isActive: true,
        });
        if (!id) throw new AppError('Fiscal year not found', 404);
        res.status(200).json({ success: true, message: 'Fiscal year activated' });
    } catch (error) {
        next(error);
    }
};

export const upsertZonalBudget = async (req, res, next) => {
    try {
        if (![ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only admin/superadmin can set zonal budget', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for zonal budget', 400);
        const id = await Budgeting.upsertZonalBudget({
            fiscalYearId: Number(req.body.fiscalYearId),
            zoneId,
            departmentId,
            totalAmount: req.body.totalAmount,
            createdBy: req.user.id,
        });
        res.status(200).json({ success: true, data: { id } });
    } catch (error) {
        next(error);
    }
};

export const getZonalBudget = async (req, res, next) => {
    try {
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for zonal budget', 400);
        const fiscalYearId = Number(req.query.fiscalYearId);
        if (!fiscalYearId) throw new AppError('fiscalYearId is required', 400);
        const row = await Budgeting.getZonalBudget({ fiscalYearId, zoneId, departmentId });
        res.status(200).json({ success: true, data: row || null });
    } catch (error) {
        next(error);
    }
};

export const upsertGroupBudget = async (req, res, next) => {
    try {
        if (![ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only admin/superadmin can allocate group budgets', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for group budget allocation', 400);
        const zonalBudget = await Budgeting.getZonalBudget({
            fiscalYearId: Number(req.body.fiscalYearId),
            zoneId,
            departmentId,
        });
        if (!zonalBudget) throw new AppError('Zonal budget is required first', 404);

        const id = await Budgeting.upsertGroupBudget({
            zonalBudgetId: zonalBudget.id,
            fiscalYearId: Number(req.body.fiscalYearId),
            groupId: Number(req.body.groupId),
            zoneId,
            departmentId,
            allocatedAmount: req.body.allocatedAmount,
            createdBy: req.user.id,
        });

        res.status(200).json({ success: true, data: { id } });
    } catch (error) {
        next(error);
    }
};

export const listGroupBudgets = async (req, res, next) => {
    try {
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for group budget listing', 400);
        const rows = await Budgeting.listGroupBudgets({
            fiscalYearId: Number(req.query.fiscalYearId),
            zoneId,
            departmentId,
        });
        res.status(200).json({ success: true, data: rows });
    } catch (error) {
        next(error);
    }
};

export const createScoringModel = async (req, res, next) => {
    try {
        if (![ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only admin/superadmin can configure scoring models', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for scoring model', 400);

        const runSave = async () => {
            const model = await Budgeting.createScoringModel({
                fiscalYearId: Number(req.body.fiscalYearId),
                groupId: Number(req.body.groupId),
                zoneId,
                departmentId,
                name: req.body.name,
                createdBy: req.user.id,
            });
            if (!model?.id) {
                throw new AppError('Failed to create scoring model', 500);
            }
            await Budgeting.replaceScoringRules(model.id, Array.isArray(req.body.rules) ? req.body.rules : []);
            if (req.body.activate === true) {
                await Budgeting.activateScoringModel(model.id, {
                    fiscalYearId: Number(req.body.fiscalYearId),
                    groupId: Number(req.body.groupId),
                });
            }
            return model;
        };

        const asyncMode = req.body?.async === true || String(req.query?.async || '') === '1';
        if (asyncMode) {
            const jobId = createScoringModelJob(runSave);
            return res.status(202).json({
                success: true,
                data: { jobId, status: 'PENDING' },
                message: 'Scoring model save queued',
            });
        }

        const model = await runSave();
        res.status(201).json({ success: true, data: model });
    } catch (error) {
        next(error);
    }
};

export const getScoringModelJobStatus = async (req, res, next) => {
    try {
        if (![ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only admin/superadmin can view scoring model job status', 403);
        }
        const job = getScoringModelJob(String(req.params.id || ''));
        if (!job) throw new AppError('Job not found', 404);
        res.status(200).json({
            success: true,
            data: {
                id: job.id,
                status: job.status,
                result: job.result,
                error: job.error,
            },
        });
    } catch (error) {
        next(error);
    }
};

export const calculateGroupAllocation = async (req, res, next) => {
    try {
        if (![ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only admin/superadmin can run calculations', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for calculation', 400);
        const groupBudget = await Budgeting.getGroupBudgetById(Number(req.params.id), { zoneId, departmentId });
        if (!groupBudget) throw new AppError('Group budget not found', 404);
        const scoringModel = await Budgeting.getActiveScoringModel({
            fiscalYearId: groupBudget.fiscal_year_id,
            groupId: groupBudget.group_id,
            zoneId,
            departmentId,
        });
        const result = await BudgetingService.calculateGroupBudget({
            groupBudget,
            scoringModel,
            triggeredBy: req.user.id,
        });
        res.status(200).json({ success: true, data: result });
    } catch (error) {
        next(error);
    }
};

export const listAllocations = async (req, res, next) => {
    try {
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for allocations', 400);
        const groupBudgetId = Number(req.query.groupBudgetId);
        if (!groupBudgetId) throw new AppError('groupBudgetId is required', 400);
        const rows = await Budgeting.listAllocations(groupBudgetId, { zoneId, departmentId });

        if (req.user.role === ROLES.WOREDA_ADMIN) {
            const woredaId = Number(req.user.woreda_id || 0);
            return res.status(200).json({ success: true, data: rows.filter((r) => Number(r.woreda_id) === woredaId) });
        }

        res.status(200).json({ success: true, data: rows });
    } catch (error) {
        next(error);
    }
};

export const approveAllocation = async (req, res, next) => {
    try {
        if (![ROLES.ZONE_ADMIN, ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only zone admin/admin/superadmin can approve allocations', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for allocation approval', 400);
        const id = await Budgeting.approveAllocation(Number(req.params.id), {
            approvedAmount: Number(req.body.approvedAmount),
            reason: req.body.reason || null,
            approverId: req.user.id,
            zoneId,
            departmentId,
            allowCrossScope: [ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role),
        });
        if (!id) throw new AppError('Allocation not found', 404);
        res.status(200).json({ success: true, message: 'Allocation approved' });
    } catch (error) {
        next(error);
    }
};

export const rejectAllocation = async (req, res, next) => {
    try {
        if (![ROLES.ZONE_ADMIN, ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only zone admin/admin/superadmin can reject allocations', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for allocation rejection', 400);
        const id = await Budgeting.rejectAllocation(Number(req.params.id), {
            reason: req.body.reason || null,
            approverId: req.user.id,
            zoneId,
            departmentId,
            allowCrossScope: [ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role),
        });
        if (!id) throw new AppError('Allocation not found', 404);
        res.status(200).json({ success: true, message: 'Allocation rejected' });
    } catch (error) {
        next(error);
    }
};

export const lockGroupBudget = async (req, res, next) => {
    try {
        if (![ROLES.ZONE_ADMIN, ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only zone admin/admin/superadmin can lock group budgets', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for lock', 400);
        const id = await Budgeting.lockGroupBudget(Number(req.params.id), {
            zoneId,
            departmentId,
            approverId: req.user.id,
        });
        if (!id) throw new AppError('Group budget not found', 404);
        res.status(200).json({ success: true, message: 'Group budget locked' });
    } catch (error) {
        next(error);
    }
};

export const unlockGroupBudget = async (req, res, next) => {
    try {
        if (![ROLES.ZONE_ADMIN, ROLES.ADMIN, ROLES.SUPERADMIN].includes(req.user.role)) {
            throw new AppError('Only zone admin/admin/superadmin can unlock group budgets', 403);
        }
        const { zoneId, departmentId } = await requireScopedZoneDepartment(req);
        if (!zoneId || !departmentId) throw new AppError('Scope resolution failed for unlock', 400);
        const id = await Budgeting.unlockGroupBudget(Number(req.params.id), { zoneId, departmentId });
        if (!id) throw new AppError('Group budget not found', 404);
        res.status(200).json({ success: true, message: 'Group budget unlocked' });
    } catch (error) {
        next(error);
    }
};
