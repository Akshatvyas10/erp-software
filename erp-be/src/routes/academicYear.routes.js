'use strict';

import { Router } from 'express';
import { z } from 'zod';
import authenticate from '../middlewares/authenticate.js';
import { requireRole } from '../middlewares/authorize.js';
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
    notes: z.string().trim().max(1000).optional().nullable(),
});

const createYearBody = z.object({
    name: z.string().trim().min(4).max(30),
    startDate: z.string().trim().min(1),
    endDate: z.string().trim().min(1),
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
    requireRole('admin', 'super_admin'),
    validateZod({ body: createYearBody }),
    academicYearController.createYear
);

// Management routes require admin role
router.post(
    '/sync-calendar',
    authenticate,
    requireRole('admin', 'super_admin'),
    validateZod({ body: syncBody }),
    academicYearController.syncFromCalendar
);

router.post(
    '/:id/activate',
    authenticate,
    requireRole('admin', 'super_admin'),
    validateZod({ params: idParam }),
    academicYearController.activateYear
);

router.patch(
    '/:id',
    authenticate,
    requireRole('admin', 'super_admin'),
    validateZod({ params: idParam, body: updateYearBody }),
    academicYearController.updateYear
);

router.delete(
    '/:id',
    authenticate,
    requireRole('admin', 'super_admin'),
    validateZod({ params: idParam, body: deleteYearBody }),
    academicYearController.deleteYear
);

export default router;
