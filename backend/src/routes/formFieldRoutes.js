import express from 'express';
import * as formFieldController from '../controllers/formFieldController.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

router.use(authenticate);

router.get('/', formFieldController.getFields);
router.get('/batch/options', formFieldController.getBatchOptions);
router.get('/:id', formFieldController.getField);
router.post('/', formFieldController.createField);
router.put('/:id', formFieldController.updateField);
router.delete('/:id', formFieldController.deleteField);
router.delete('/options/:optionId', formFieldController.deleteFieldOption);

export default router;
