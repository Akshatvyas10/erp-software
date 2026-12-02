import express from 'express';
import { z } from 'zod';
import authenticate from '../middlewares/authenticate.js';
import { requirePermission } from '../middlewares/authorize.js';
import validateZod from '../middlewares/zodValidator.js';
import * as controller from '../controllers/studentLeaveController.js';

const router = express.Router();

const idParam = z.object({ id: z.string().uuid('Invalid leave ID') });
const actionBody = z.object({
    action: z.enum(['APPROVED', 'REJECTED', 'APPROVE', 'REJECT']),
    decisionRemark: z.string().trim().max(1000).optional(),
    remark: z.string().trim().max(1000).optional(),
});
const applyBody = z.object({
    studentId: z.string().uuid().optional(),
    category: z.string().trim().min(1).max(60).optional(),
    fromDate: z.string().trim().min(1, 'fromDate is required'),
    toDate: z.string().trim().min(1, 'toDate is required'),
    totalDays: z.coerce.number().positive().max(365).optional(),
    reason: z.string().trim().min(3, 'Reason is required').max(2000),
    attachmentUrl: z.string().trim().max(500).optional().nullable(),
});

router.use(authenticate);

// Faculty & Admin: Review list & Approve/Reject
router.get(
    '/',
    requirePermission('student_leaves', 'read'),
    controller.getReviewableLeaves
);

router.post(
    '/:id/action',
    requirePermission('student_leaves', 'update'),
    validateZod({ params: idParam, body: actionBody }),
    controller.actionLeave
);

// Student / Parent: My history & Apply
router.get(
    '/my',
    requirePermission('student_leaves', 'read'),
    controller.getMyLeaves
);

router.post(
    '/apply',
    requirePermission('student_leaves', 'create'),
    validateZod({ body: applyBody }),
    controller.applyLeave
);

export default router;
