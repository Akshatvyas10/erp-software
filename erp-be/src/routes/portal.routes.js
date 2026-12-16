'use strict';

import express from 'express';
import { z } from 'zod';
import authenticate from '../middlewares/authenticate.js';
import { requireRole } from '../middlewares/authorize.js';
import attachTenantContext from '../middlewares/tenantContext.js';
import validateZod from '../middlewares/zodValidator.js';
import { preventHistoricalSessionWrite } from '../middlewares/sessionContext.js';
import * as portalController from '../controllers/studentPortalController.js';

const router = express.Router();

const idParamSchema = z.object({ id: z.string().uuid('Valid ID is required') });

const submitHomeworkSchema = z.object({
    submissionText: z.string().trim().max(5000).optional(),
    attachmentUrl: z.string().trim().max(500).optional().nullable(),
});

const applyLeaveSchema = z.object({
    category: z.string().trim().min(1).max(60).optional(),
    fromDate: z.string().trim().min(1, 'fromDate is required'),
    toDate: z.string().trim().min(1, 'toDate is required'),
    totalDays: z.coerce.number().positive().max(365).optional(),
    reason: z.string().trim().min(3, 'Reason is required').max(2000),
    attachmentUrl: z.string().trim().max(500).optional().nullable(),
});

const submitCorrectionSchema = z.object({
    changes: z.record(z.string(), z.string().trim().min(1).max(500)).refine(
        (obj) => Object.keys(obj).length > 0 && Object.keys(obj).length <= 5,
        { message: 'Between 1 and 5 field changes must be provided' }
    ),
    reason: z.string().trim().min(5, 'Reason must be at least 5 characters').max(2000),
    supportingDocumentUrl: z.string().trim().max(500).optional().nullable(),
    academicYearId: z.string().uuid().optional().nullable(),
});

router.use(
    authenticate,
    attachTenantContext,
    requireRole('student', 'parent', 'guardian', 'admin', 'super_admin')
);

// Parent Multi-Child Endpoint
router.get('/parent/children', portalController.getParentChildren);

// Student/Guardian Portal Endpoints
router.get('/student/me', portalController.getMyPortalProfile);
router.get('/student/timetable', portalController.getMyTimetable);
router.get('/student/attendance', portalController.getMyAttendance);
router.get('/student/homework', portalController.getMyHomework);
router.post(
    '/student/homework/:id/submit',
    validateZod({ params: idParamSchema, body: submitHomeworkSchema }),
    portalController.submitMyHomework
);
router.get('/student/exam-results', portalController.getMyExamResults);
router.get('/student/leaves', portalController.getMyLeaves);
router.post(
    '/student/leaves',
    validateZod({ body: applyLeaveSchema }),
    portalController.applyMyLeave
);
router.get('/student/remarks', portalController.getMyClassroomRemarks);
router.get('/student/updates', portalController.getMyUpdatesFeed);
router.get('/student/id-card', portalController.getMyIdCard);
router.get('/student/id-card/pdf', portalController.downloadMyIdCardPdf);

// Student Profile Correction & Data Sync Endpoints
router.get('/student/profile-corrections/config', portalController.getMyCorrectionConfig);
router.get('/student/profile-corrections', portalController.getMyCorrectionHistory);
router.post(
    '/student/profile-corrections',
    preventHistoricalSessionWrite,
    validateZod({ body: submitCorrectionSchema }),
    portalController.submitMyCorrectionRequest
);

export default router;
