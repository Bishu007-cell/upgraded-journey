import express from 'express';
import * as adminController from '../controllers/adminController.js';
import { authenticate } from '../middleware/auth.js';

const router = express.Router();

// All admin routes require authentication
router.use(authenticate);

// Admin+ middleware
const requireAdminAccess = (req, res, next) => {
    if (!['superadmin', 'admin'].includes(req.user.role)) {
        return res.status(403).json({
            success: false,
            error: {
                message: 'Admin access required',
                code: 'FORBIDDEN'
            }
        });
    }
    next();
};

router.use(requireAdminAccess);

// User Management Routes
router.get('/users', adminController.getUsers);
router.get('/users/stats', adminController.getUserStats);
router.get('/users/:id', adminController.getUser);
router.post('/users', adminController.createUser);
router.put('/users/:id', adminController.updateUser);
router.put('/users/:id/status', adminController.updateUserStatus);
router.put('/users/:id/role', adminController.updateUserRole);
router.delete('/users/:id', adminController.deleteUser);

// Organization Units
router.get('/org/units', adminController.getOrgUnits);
router.post('/org/zones', adminController.createZone);
router.post('/org/woredas', adminController.createWoreda);
router.post('/org/departments', adminController.createDepartment);
router.put('/org/departments/:id', adminController.updateDepartment);
router.delete('/org/zones/:id', adminController.deleteZone);
router.delete('/org/woredas/:id', adminController.deleteWoreda);
router.delete('/org/departments/:id', adminController.deleteDepartment);

// Activity Logs Routes
router.get('/activity', adminController.getActivityLogs);
router.get('/activity/export/pdf', adminController.exportActivityLogsPdf);

export default router;
