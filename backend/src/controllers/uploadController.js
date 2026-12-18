import { ExcelService } from '../services/excelService.js';
import { Registration } from '../models/Registration.js';
import { AppError } from '../middleware/errorHandler.js';
import logger from '../utils/logger.js';
import xlsx from 'xlsx';
import { assertCanMutateData } from '../utils/permissions.js';
import { createUploadJob, getUploadJob } from '../services/uploadJobService.js';

const parseWorkbookFromUpload = (file) => {
    const name = String(file?.originalname || '').toLowerCase();
    const mimetype = String(file?.mimetype || '').toLowerCase();
    const isCsv = name.endsWith('.csv') || mimetype === 'text/csv' || mimetype === 'application/csv';

    if (!isCsv) {
        return xlsx.read(file.buffer, { type: 'buffer', raw: false, codepage: 65001 });
    }

    const buffer = file.buffer;
    const hasUtf16LeBom = buffer.length >= 2 && buffer[0] === 0xff && buffer[1] === 0xfe;
    const hasUtf16BeBom = buffer.length >= 2 && buffer[0] === 0xfe && buffer[1] === 0xff;
    const hasUtf8Bom = buffer.length >= 3 && buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf;

    let csvText;
    if (hasUtf16LeBom) {
        csvText = buffer.slice(2).toString('utf16le');
    } else if (hasUtf16BeBom) {
        const swapped = Buffer.from(buffer.slice(2));
        for (let i = 0; i + 1 < swapped.length; i += 2) {
            const a = swapped[i];
            swapped[i] = swapped[i + 1];
            swapped[i + 1] = a;
        }
        csvText = swapped.toString('utf16le');
    } else if (hasUtf8Bom) {
        csvText = buffer.slice(3).toString('utf8');
    } else {
        csvText = buffer.toString('utf8');
    }

    return xlsx.read(csvText, { type: 'string', raw: false, codepage: 65001 });
};

const toTemplateScope = (user) => ({
    zoneId: user.zone_id ?? null,
    woredaId: user.woreda_id ?? null,
    departmentId: user.department_id ?? null,
});

const normalizeSheetBaseName = (name) => String(name || '')
    .replace(/[:\\/?*\[\]]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const buildTemplateSheetNameMap = (templates = []) => {
    const used = new Set();
    const map = new Map();

    templates.forEach((template) => {
        const rawBase = normalizeSheetBaseName(template.template_name || `Template_${template.id}`) || `Template_${template.id}`;
        let sheetName = rawBase.slice(0, 31);
        let idx = 1;
        while (used.has(sheetName)) {
            const suffix = `_${idx}`;
            sheetName = `${rawBase.slice(0, Math.max(1, 31 - suffix.length))}${suffix}`;
            idx += 1;
        }
        used.add(sheetName);
        map.set(String(sheetName).toLowerCase(), template);
        map.set(String(template.template_name || '').trim().toLowerCase(), template);
    });

    return map;
};

const transformSheetRowsToRecords = (rows = [], templateId, labelToNameMap = {}) => {
    return rows.map((row) => {
        const record = { templateId: Number(templateId) };
        Object.keys(row || {}).forEach((label) => {
            const fieldName = labelToNameMap[label] || label;
            record[fieldName] = row[label];
        });
        return record;
    });
};

const buildSheetStats = (rowMeta = [], result = {}) => {
    const statsMap = new Map();

    rowMeta.forEach((meta, index) => {
        const key = String(meta?.sheetName || 'Sheet1');
        if (!statsMap.has(key)) {
            statsMap.set(key, { sheetName: key, total: 0, processed: 0, duplicates: 0, failed: 0 });
        }
        const stat = statsMap.get(key);
        stat.total += 1;
        // default optimistic status; corrected below by duplicate/error rows
        stat.processed += 1;
    });

    const markStatus = (entries = [], field) => {
        entries.forEach((entry) => {
            const row = Number(entry?.row || 0);
            if (!Number.isFinite(row) || row <= 0) return;
            const idx = row - 1;
            const meta = rowMeta[idx];
            if (!meta) return;
            const key = String(meta.sheetName || 'Sheet1');
            const stat = statsMap.get(key);
            if (!stat) return;
            stat.processed = Math.max(0, stat.processed - 1);
            stat[field] += 1;
        });
    };

    markStatus(result?.duplicateEntries || [], 'duplicates');
    markStatus(result?.errors || [], 'failed');

    return Array.from(statsMap.values());
};

const processBulkUpload = async ({ file, body, user }) => {
    if (!file) throw new AppError('No file uploaded', 400);
    if (!file.buffer || !Buffer.isBuffer(file.buffer)) {
        throw new AppError('Uploaded file payload is invalid', 400);
    }

    const templateId = body.templateId ? Number(body.templateId) : null;
    const groupId = body.groupId ? Number(body.groupId) : null;
    if (!templateId && !groupId) {
        throw new AppError('Template ID or Group ID is required', 400);
    }
    if (templateId && (!Number.isFinite(templateId) || templateId <= 0)) {
        throw new AppError('Invalid templateId', 400);
    }
    if (groupId && (!Number.isFinite(groupId) || groupId <= 0)) {
        throw new AppError('Invalid groupId', 400);
    }

    const { FormTemplate } = await import('../models/FormTemplate.js');
    const scope = toTemplateScope(user);
    const workbook = parseWorkbookFromUpload(file);
    let transformedData = [];
    let rowMeta = [];

    if (templateId) {
        const fields = await FormTemplate.getFieldsConfig(templateId, user.id, user.role, scope);
        const labelToNameMap = {};
        fields.forEach((field) => {
            labelToNameMap[field.field_label] = field.field_name;
        });

        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const rawData = xlsx.utils.sheet_to_json(worksheet);
        logger.info(`Parsed uploaded workbook for template ${templateId}, rows: ${rawData.length}`);

        if (!rawData || rawData.length === 0) {
            throw new AppError('Excel file is empty', 400);
        }
        transformedData = transformSheetRowsToRecords(rawData, templateId, labelToNameMap);
        rowMeta = rawData.map((_, idx) => ({ sheetName, rowNumber: idx + 1 }));
    } else {
        const isCsv = String(file?.originalname || '').toLowerCase().endsWith('.csv')
            || String(file?.mimetype || '').toLowerCase().includes('csv');
        if (isCsv) {
            throw new AppError('CSV is only supported when a specific template is selected', 400);
        }

        const userId = ['superadmin', 'admin'].includes(user.role) ? null : user.id;
        const templates = await FormTemplate.getAll(userId, user.role, scope, { groupId });
        if (!templates.length) {
            throw new AppError('No templates found in selected group', 404);
        }

        const templateSheetMap = buildTemplateSheetNameMap(templates);
        let processedSheets = 0;

        for (const sheetName of workbook.SheetNames) {
            const sheetTemplate = templateSheetMap.get(String(sheetName).trim().toLowerCase());
            if (!sheetTemplate) continue;

            const fields = await FormTemplate.getFieldsConfig(sheetTemplate.id, user.id, user.role, scope);
            const labelToNameMap = {};
            fields.forEach((field) => {
                labelToNameMap[field.field_label] = field.field_name;
            });

            const worksheet = workbook.Sheets[sheetName];
            const rawData = xlsx.utils.sheet_to_json(worksheet);
            if (!rawData || rawData.length === 0) continue;

            transformedData.push(...transformSheetRowsToRecords(rawData, sheetTemplate.id, labelToNameMap));
            rowMeta.push(...rawData.map((_, idx) => ({ sheetName, rowNumber: idx + 1, templateId: sheetTemplate.id })));
            processedSheets += 1;
        }

        if (processedSheets === 0 || transformedData.length === 0) {
            throw new AppError('No matching template sheets with data were found in the uploaded workbook', 400);
        }
        logger.info(`Parsed grouped workbook for group ${groupId}, sheets: ${processedSheets}, rows: ${transformedData.length}`);
    }

    const result = await Registration.bulkCreate(transformedData, user);
    const sheetStats = buildSheetStats(rowMeta, result);

    logger.info(`Bulk upload completed: ${result.processed} processed, ${result.duplicates} duplicates, ${result.failed} failed`);
    return {
        total: transformedData.length,
        processed: result.processed,
        duplicates: result.duplicates,
        failed: result.failed,
        sheetStats,
        errors: result.errors.slice(0, 10),
        duplicateEntries: result.duplicateEntries.slice(0, 10),
    };
};

export const bulkUpload = async (req, res, next) => {
    try {
        assertCanMutateData(req);
        const asyncMode = req.body?.async === 'true' || req.body?.async === true || String(req.query?.async || '') === '1';
        if (!asyncMode) {
            const summary = await processBulkUpload({ file: req.file, body: req.body, user: req.user });
            return res.status(200).json({
                success: true,
                message: 'Bulk upload completed',
                summary,
            });
        }

        const fileClone = {
            originalname: req.file?.originalname,
            mimetype: req.file?.mimetype,
            buffer: Buffer.from(req.file?.buffer || Buffer.alloc(0)),
        };
        const bodyClone = {
            templateId: req.body?.templateId || null,
            groupId: req.body?.groupId || null,
        };
        const userClone = {
            id: req.user?.id,
            role: req.user?.role,
            zone_id: req.user?.zone_id,
            woreda_id: req.user?.woreda_id,
            department_id: req.user?.department_id,
        };

        const jobId = createUploadJob(() => processBulkUpload({ file: fileClone, body: bodyClone, user: userClone }));
        return res.status(202).json({
            success: true,
            message: 'Bulk upload queued',
            data: { jobId, status: 'PENDING' },
        });
    } catch (error) {
        next(error);
    }
};

export const getBulkUploadJobStatus = async (req, res, next) => {
    try {
        const job = getUploadJob(String(req.params.id || ''));
        if (!job) throw new AppError('Upload job not found', 404);
        res.status(200).json({
            success: true,
            data: {
                id: job.id,
                status: job.status,
                summary: job.result || null,
                error: job.error || null,
            },
        });
    } catch (error) {
        next(error);
    }
};

export const downloadTemplate = async (req, res, next) => {
    try {
        const workbook = ExcelService.generateTemplate();

        // Set headers for file download
        res.setHeader(
            'Content-Type',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader(
            'Content-Disposition',
            'attachment; filename=registration_template.xlsx'
        );

        // Write to response
        const buffer = xlsx.write(workbook, { type: 'buffer', bookType: 'xlsx' });
        res.send(buffer);
    } catch (error) {
        next(error);
    }
};
