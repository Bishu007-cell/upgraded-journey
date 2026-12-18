import express from 'express';
import { authenticate } from '../middleware/auth.js';
import * as organizationController from '../controllers/organizationController.js';

const router = express.Router();

router.use(authenticate);
router.get('/units', organizationController.getUnits);

export default router;

