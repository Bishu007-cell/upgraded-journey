import express from 'express';
import * as formOptionController from '../controllers/formOptionController.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

// All routes require authentication
router.use(authenticate);

// Get all options (grouped by field)
router.get('/', formOptionController.getAllOptions);

// Get options for specific field
router.get('/:fieldName', formOptionController.getOptions);

// Create new option
router.post('/', formOptionController.createOption);

// Update option
router.put('/:id', formOptionController.updateOption);

// Delete option
router.delete('/:id', formOptionController.deleteOption);

export default router;
