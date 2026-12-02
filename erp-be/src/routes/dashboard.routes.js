'use strict';

import express from 'express';
import { z } from 'zod';
import authenticate from '../middlewares/authenticate.js';
import { requireRole } from '../middlewares/authorize.js';
import attachTenantContext from '../middlewares/tenantContext.js';
import validateZod from '../middlewares/zodValidator.js';
import * as dashboardController from '../controllers/dashboardController.js';

const router = express.Router();

const statsQuerySchema = z.object({
    academicYearId: z.string().uuid('academicYearId must be a valid UUID').optional(),
});

router.use(authenticate, attachTenantContext);

/**
 * GET /api/dashboard/stats
 * Restricted to institutional staff/admin roles; students & parents use /api/portal/*.
 */
router.get(
    '/stats',
    requireRole('super_admin', 'admin', 'principal', 'teacher', 'accountant', 'staff'),
    validateZod({ query: statsQuerySchema }),
    dashboardController.getStats
);

export default router;
