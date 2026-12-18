import express from 'express';
import { authenticate } from '../middleware/auth.js';
import * as budgetingController from '../controllers/budgetingController.js';

const router = express.Router();

router.use(authenticate);

router.post('/fiscal-years', budgetingController.createFiscalYear);
router.get('/fiscal-years', budgetingController.listFiscalYears);
router.post('/fiscal-years/:id/activate', budgetingController.activateFiscalYear);

router.post('/zonal-budgets', budgetingController.upsertZonalBudget);
router.get('/zonal-budgets', budgetingController.getZonalBudget);
router.post('/group-budgets', budgetingController.upsertGroupBudget);
router.get('/group-budgets', budgetingController.listGroupBudgets);

router.post('/scoring-models', budgetingController.createScoringModel);
router.get('/scoring-model-jobs/:id', budgetingController.getScoringModelJobStatus);
router.post('/group-budgets/:id/calculate', budgetingController.calculateGroupAllocation);
router.post('/group-budgets/:id/lock', budgetingController.lockGroupBudget);
router.post('/group-budgets/:id/unlock', budgetingController.unlockGroupBudget);

router.get('/allocations', budgetingController.listAllocations);
router.post('/allocations/:id/approve', budgetingController.approveAllocation);
router.post('/allocations/:id/reject', budgetingController.rejectAllocation);

export default router;
