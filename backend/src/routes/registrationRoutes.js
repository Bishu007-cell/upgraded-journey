import express from 'express';
import { validate } from '../middleware/validator.js';
import { registrationSchema, updateRegistrationSchema, getRegistrations } from '../utils/validators.js';
import * as registrationController from '../controllers/registrationController.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

router.post(
    '/',
    validate(registrationSchema),
    registrationController.createRegistration
);

router.get(
    '/',
    validate(getRegistrations.query, 'query'),
    registrationController.getRegistrations
);

router.get('/statistics', registrationController.getStatistics);
router.get('/statistics/woreda-contributions', registrationController.getWoredaContributions);

router.get('/export/excel', registrationController.exportRegistrations);
router.get('/export/pdf', authenticate, registrationController.exportRegistrationsPdf);

router.get('/:id', registrationController.getRegistration);

router.put(
    '/:id',
    validate(updateRegistrationSchema),
    registrationController.updateRegistration
);

router.delete('/:id', registrationController.deleteRegistration);

router.post('/bulk-delete', registrationController.bulkDeleteRegistrations);
router.post('/:id/share', registrationController.shareRegistration);

export default router;
