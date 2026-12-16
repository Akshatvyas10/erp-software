import express from 'express';
import authenticate from '../middlewares/authenticate.js';
import { requireRole } from '../middlewares/authorize.js';
import {
    getNotifications,
    sendOrScheduleNotification,
    retryNotification,
    deleteNotification,
} from '../controllers/notification.controller.js';

const router = express.Router();

router.get('/', authenticate, requireRole('admin', 'super_admin', 'teacher'), getNotifications);
router.post('/send', authenticate, requireRole('admin', 'super_admin', 'teacher'), sendOrScheduleNotification);
router.post('/:id/retry', authenticate, requireRole('admin', 'super_admin'), retryNotification);
router.delete('/:id', authenticate, requireRole('admin', 'super_admin'), deleteNotification);

export default router;
