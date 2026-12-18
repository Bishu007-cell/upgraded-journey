import express from 'express';
import { authenticate, authorize } from '../middleware/auth.js';
import * as zoneReliabilityController from '../controllers/zoneReliabilityController.js';

const router = express.Router();

router.use(authenticate);
router.use(authorize('zone_admin', 'superadmin'));

router.get('/', zoneReliabilityController.getZoneReliability);
router.get('/cycles/monitoring', zoneReliabilityController.getApprovalCycleMonitoring);
router.get('/:woredaId', zoneReliabilityController.getZoneReliabilityByWoreda);

export default router;
