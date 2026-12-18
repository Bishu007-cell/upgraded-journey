import express from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import * as woredaSubmissionController from '../controllers/woredaSubmissionController.js';

const router = express.Router();

router.use(authenticate);
router.use(authorize('woreda_admin', 'superadmin'));

router.post('/submission', woredaSubmissionController.createSubmission);
router.put('/submission/:id', woredaSubmissionController.updateDraftSubmission);
router.get('/submissions', woredaSubmissionController.getSubmissions);
router.get('/submission/:id', woredaSubmissionController.getSubmissionById);
router.post('/resubmit/:id', woredaSubmissionController.resubmitSubmission);

export default router;
