import express from 'express';
import multer from 'multer';
import { config } from '../config/env.js';
import * as uploadController from '../controllers/uploadController.js';
import { authenticate } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';

const router = express.Router();

// Configure multer for in-memory file uploads (serverless-safe).
const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
    const allowedTypes = [
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/vnd.ms-excel',
        'text/csv',
        'application/csv'
    ];

    if (allowedTypes.includes(file.mimetype) || file.originalname.endsWith('.csv')) {
        cb(null, true);
    } else {
        cb(new Error('Only Excel files (.xlsx, .xls) and CSV files (.csv) are allowed'), false);
    }
};

const upload = multer({
    storage,
    fileFilter,
    limits: {
        fileSize: config.upload.maxFileSize,
    },
});

// All routes require authentication
router.use(authenticate);

router.post('/bulk', upload.single('file'), uploadController.bulkUpload);
router.get('/jobs/:id', uploadController.getBulkUploadJobStatus);
router.get('/template', uploadController.downloadTemplate);

export default router;
