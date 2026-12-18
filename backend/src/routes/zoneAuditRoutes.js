import express from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import * as zoneAuditController from '../controllers/zoneAuditController.js';

const router = express.Router();

router.use(authenticate);
router.use(authorize('zone_admin', 'superadmin'));

router.get('/pending', zoneAuditController.getPendingSubmissions);
router.get('/approved', zoneAuditController.getApprovedSubmissions);
router.get('/rejected', zoneAuditController.getRejectedSubmissions);
router.post('/approve/:id', zoneAuditController.approveSubmission);
router.post('/reject/:id', zoneAuditController.rejectSubmission);
router.post('/approve-bulk', zoneAuditController.approveBulkSubmissions);
router.post('/reject-bulk', zoneAuditController.rejectBulkSubmissions);

export default router;
