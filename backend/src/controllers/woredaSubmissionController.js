import { Registration } from '../models/Registration.js';
import { AppError } from '../middleware/errorHandler.js';

const isSuperAdmin = (req) => req.user?.role === 'superadmin';

const assertWoredaReadAccess = (req) => {
    if (!['woreda_admin', 'superadmin'].includes(req.user?.role || '')) {
        throw new AppError('Only woreda admin or superadmin can access this resource', 403);
    }
    if (req.user?.role === 'woreda_admin' && !req.user?.woreda_id) {
        throw new AppError('Woreda admin is missing woreda assignment', 403);
    }
};

const assertWoredaWriteAccess = (req) => {
    assertWoredaReadAccess(req);
    if (isSuperAdmin(req)) {
        throw new AppError('Superadmin has read-only access to woreda submissions', 403);
    }
};

const mapError = (error, fallback = 'Request failed') => {
    const message = error?.message || fallback;
    if (message.toLowerCase().includes('not found')) return new AppError(message, 404);
    if (message.toLowerCase().includes('only draft')) return new AppError(message, 409);
    if (message.toLowerCase().includes('only rejected')) return new AppError(message, 409);
    if (message.toLowerCase().includes('required')) return new AppError(message, 400);
    return new AppError(message, 400);
};

export const createSubmission = async (req, res, next) => {
    try {
        assertWoredaWriteAccess(req);
        const id = await Registration.createWoredaSubmission({
            templateId: req.body.templateId,
            title: req.body.title,
            data: req.body.data || {},
            attachments: req.body.attachments || [],
            auditStatus: req.body.saveAsDraft ? 'DRAFT' : 'PENDING',
        }, req.user);

        res.status(201).json({ success: true, message: 'Submission created successfully', data: { id } });
    } catch (error) {
        next(mapError(error, 'Failed to create submission'));
    }
};

export const updateDraftSubmission = async (req, res, next) => {
    try {
        assertWoredaWriteAccess(req);
        const updated = await Registration.updateWoredaDraft(
            req.params.id,
            {
                title: req.body.title,
                data: req.body.data || {},
                attachments: req.body.attachments || [],
            },
            req.user
        );

        if (!updated) throw new AppError('Draft submission not updated', 400);
        res.status(200).json({ success: true, message: 'Draft updated successfully' });
    } catch (error) {
        if (error instanceof AppError) return next(error);
        next(mapError(error, 'Failed to update draft'));
    }
};

export const getSubmissions = async (req, res, next) => {
    try {
        assertWoredaReadAccess(req);
        const result = await Registration.getWoredaSubmissions({
            page: req.query.page,
            limit: req.query.limit,
            status: req.query.status || 'ALL',
            search: req.query.search || '',
            zoneId: req.query.zoneId || null,
            woredaId: req.query.woredaId || null,
        }, req.user);

        res.status(200).json({ success: true, ...result });
    } catch (error) {
        next(mapError(error, 'Failed to load submissions'));
    }
};

export const getSubmissionById = async (req, res, next) => {
    try {
        assertWoredaReadAccess(req);
        const submission = await Registration.getWoredaSubmissionById(req.params.id, req.user);
        if (!submission) throw new AppError('Submission not found', 404);

        res.status(200).json({ success: true, data: submission });
    } catch (error) {
        if (error instanceof AppError) return next(error);
        next(mapError(error, 'Failed to load submission'));
    }
};

export const resubmitSubmission = async (req, res, next) => {
    try {
        assertWoredaWriteAccess(req);
        const id = await Registration.resubmitRejected(
            req.params.id,
            {
                title: req.body.title,
                data: req.body.data || {},
                attachments: req.body.attachments || [],
            },
            req.user
        );

        res.status(200).json({ success: true, message: 'Submission resubmitted successfully', data: { id } });
    } catch (error) {
        next(mapError(error, 'Failed to resubmit submission'));
    }
};
