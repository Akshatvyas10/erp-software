'use strict';

import { Router } from 'express';
import { z } from 'zod';
import authenticate from '../middlewares/authenticate.js';
import { requireRole, requireRoleOrPermission } from '../middlewares/authorize.js';
import { preventHistoricalSessionWrite } from '../middlewares/sessionContext.js';
import validateZod from '../middlewares/zodValidator.js';
import * as academicYearController from '../controllers/academicYearController.js';

const router = Router();

const idParam = z.object({ id: z.string().uuid('Invalid academic year ID') });
const syncBody = z.object({
    sessionStartDate: z.string().trim().min(1, 'sessionStartDate is required'),
    sessionEndDate: z.string().trim().min(1, 'sessionEndDate is required'),
});
const updateYearBody = z.object({
    name: z.string().trim().min(1).max(60).optional(),
    startDate: z.string().trim().optional(),
    endDate: z.string().trim().optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
});

const createYearBody = z.object({
    name: z.string().trim().min(4).max(30),
    startDate: z.string().trim().optional(),
    endDate: z.string().trim().optional(),
    notes: z.string().trim().max(1000).optional().nullable(),
    activate: z.boolean().optional(),
    carryForwardClassrooms: z.boolean().optional(),
    sourceAcademicYearId: z.string().uuid().optional().nullable(),
});

const deleteYearBody = z.object({
    password: z.string().min(1, 'Password is required to delete an academic session'),
    confirmFinancialDeletion: z.boolean().optional(),
});

// Everyone authenticated can view academic years / current year
router.get('/', authenticate, academicYearController.getAllYears);
router.get('/current', authenticate, academicYearController.getCurrentYear);

router.post(
    '/',
    authenticate,
    preventHistoricalSessionWrite,
    requireRoleOrPermission(['admin', 'super_admin'], 'academic_session', 'create'),
    validateZod({ body: createYearBody }),
    academicYearController.createYear
);

// Management routes require admin/permission
router.post(
    '/sync-calendar',
    authenticate,
    preventHistoricalSessionWrite,
    requireRoleOrPermission(['admin', 'super_admin'], 'academic_session', 'create'),
    validateZod({ body: syncBody }),
    academicYearController.syncFromCalendar
);

router.post(
    '/:id/activate',
    authenticate,
    requireRoleOrPermission(['admin', 'super_admin'], 'academic_session', 'status_update'),
    validateZod({ params: idParam, body: z.object({ identifier: z.string().trim().min(1, 'User ID or Email is required'), password: z.string().min(1, 'Password is required') }) }),
    academicYearController.activateYear
);

router.patch(
    '/:id',
    authenticate,
    preventHistoricalSessionWrite,
    requireRoleOrPermission(['admin', 'super_admin'], 'academic_session', 'status_update'),
    validateZod({ params: idParam, body: updateYearBody }),
    academicYearController.updateYear
);

router.delete(
    '/:id',
    authenticate,
    preventHistoricalSessionWrite,
    requireRole('admin', 'super_admin'),
    validateZod({ params: idParam, body: deleteYearBody }),
    academicYearController.deleteYear
);

export default router;
