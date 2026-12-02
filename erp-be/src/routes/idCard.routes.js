'use strict';

import express from 'express';
import { z } from 'zod';
import authenticate from '../middlewares/authenticate.js';
import { requireRole } from '../middlewares/authorize.js';
import validateZod from '../middlewares/zodValidator.js';
import * as idCardController from '../controllers/idCard.controller.js';

const router = express.Router();

const auditQuerySchema = z.object({
    documentType: z.string().trim().max(60).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    page: z.coerce.number().int().min(1).optional(),
});

router.use(authenticate);

// Student / Parent self-service: View and download own ID card
router.get(
    '/my-card',
    requireRole('student', 'parent', 'guardian'),
    idCardController.getMyIdCard
);

router.get(
    '/my-card/pdf',
    requireRole('student', 'parent', 'guardian'),
    idCardController.downloadMyIdCardPdf
);

// Generate Student ID Cards (Single / Bulk from Classroom): Class Teacher, Department Incharge, Principal, Admin
router.post(
    '/students/generate',
    requireRole('admin', 'super_admin', 'principal', 'teacher'),
    validateZod({ body: idCardController.generateStudentCardsSchema }),
    idCardController.generateStudentIdCards
);

// Generate Teacher ID Cards: Principal, Admin
router.post(
    '/teachers/generate',
    requireRole('admin', 'super_admin', 'principal'),
    validateZod({ body: idCardController.generateTeacherCardsSchema }),
    idCardController.generateTeacherIdCards
);

// Document issuance audit logs
router.get(
    '/audit-logs',
    requireRole('admin', 'super_admin', 'principal'),
    validateZod({ query: auditQuerySchema }),
    idCardController.getIssuanceAuditLogs
);

export default router;
