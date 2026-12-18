import express from 'express';
import * as formTemplateController from '../controllers/formTemplateController.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validator.js';
import { createTemplateSchema } from '../utils/validators.js';

const router = express.Router();

router.use(authenticate);

// Template routes
router.get('/', formTemplateController.getTemplates);
router.get('/active', formTemplateController.getActiveTemplates);
router.get('/groups', formTemplateController.getTemplateGroups);
router.post('/groups', formTemplateController.createTemplateGroup);
router.put('/groups/:id', formTemplateController.updateTemplateGroup);
router.delete('/groups/:id', formTemplateController.deleteTemplateGroup);
router.get('/groups/:id/templates', formTemplateController.getGroupTemplates);
router.get('/export/group-templates', formTemplateController.exportGroupTemplateWorkbook);
router.get('/export/template', formTemplateController.exportTemplateWorkbook);
router.get('/shared/received', formTemplateController.getReceivedSharedTemplates);
router.get('/:id', formTemplateController.getTemplate);
router.post('/', validate(createTemplateSchema), formTemplateController.createTemplate);
router.put('/:id', formTemplateController.updateTemplate);
router.delete('/:id', formTemplateController.deleteTemplate);
router.post('/:id/set-default', formTemplateController.setDefaultTemplate);
router.post('/:id/share', formTemplateController.shareTemplate);
router.get('/:id/shares', formTemplateController.getTemplateShares);
router.delete('/:id/share', formTemplateController.removeTemplateShare);

// Field configuration routes
router.get('/:id/fields', formTemplateController.getTemplateFields);
router.put('/:id/fields/bulk', formTemplateController.bulkUpdateFieldConfig);
router.put('/:id/fields/:fieldId', formTemplateController.updateFieldConfig);
router.delete('/:id/fields/:fieldId', formTemplateController.removeFieldFromTemplate);
export default router;
