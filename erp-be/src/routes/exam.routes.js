'use strict';

import express from 'express';
import { z } from 'zod';
import authenticate from '../middlewares/authenticate.js';
import { requirePermission } from '../middlewares/authorize.js';
import validateZod from '../middlewares/zodValidator.js';
import * as examController from '../controllers/examController.js';

const router = express.Router();

const idParam = z.object({ id: z.string().uuid('Invalid UUID parameter') });
const createScheduleBody = z.object({
    name: z.string().trim().min(1, 'Schedule name is required').max(150),
    type: z.string().trim().min(1).max(60),
    classroomId: z.string().uuid('classroomId must be a valid UUID'),
});
const updateScheduleBody = z.object({
    name: z.string().trim().min(1).max(150).optional(),
    type: z.string().trim().min(1).max(60).optional(),
});
const autoGenerateBody = z.object({
    classroomId: z.string().uuid().optional(),
    includeUnitTests: z.boolean().optional(),
    includeMajorExams: z.boolean().optional(),
    overwriteDrafts: z.boolean().optional(),
    academicYear: z.string().trim().max(30).optional(),
});
const createExamBody = z.object({
    examScheduleId: z.string().uuid('examScheduleId must be a valid UUID'),
    classroomId: z.string().uuid('classroomId must be a valid UUID'),
    subjectId: z.string().uuid('subjectId must be a valid UUID'),
    date: z.string().trim().min(1, 'Exam date is required'),
    maxMarks: z.coerce.number().positive().max(1000),
    status: z.enum(['DRAFT', 'PUBLISHED', 'COMPLETED', 'CANCELLED']).optional(),
});
const updateExamBody = createExamBody.partial();
const upsertResultsBody = z.object({
    results: z.array(z.object({
        studentId: z.string().uuid(),
        marksObtained: z.coerce.number().min(0).max(1000).nullable().optional(),
        isAbsent: z.boolean().optional(),
        remarks: z.string().trim().max(500).optional().nullable(),
    })).min(1, 'At least one result entry is required'),
});

router.use(authenticate);

// Viewing exams, schedules, and published results
router.get('/', requirePermission('exams', 'read'), examController.listExams);
router.get('/schedules', requirePermission('exams', 'read'), examController.listSchedules);
router.get('/schedules/:id/results-matrix', requirePermission('exams', 'read'), validateZod({ params: idParam }), examController.getScheduleMatrix);
router.get('/:id/results', requirePermission('exams', 'read'), validateZod({ params: idParam }), examController.getResults);

// Exam schedule management & automation
router.get('/schedules/preview', requirePermission('exams', 'manage'), examController.previewAutoSchedule);
router.post('/schedules/auto-generate', requirePermission('exams', 'manage'), validateZod({ body: autoGenerateBody }), examController.autoGenerateSchedules);
router.post('/schedules/:id/publish', requirePermission('exams', 'manage'), validateZod({ params: idParam }), examController.publishSchedule);

router.post('/schedules', requirePermission('exams', 'create'), validateZod({ body: createScheduleBody }), examController.createSchedule);
router.put('/schedules/:id', requirePermission('exams', 'update'), validateZod({ params: idParam, body: updateScheduleBody }), examController.updateSchedule);
router.delete('/schedules/:id', requirePermission('exams', 'manage'), validateZod({ params: idParam }), examController.deleteSchedule);

// Exam catalog & marks entry
router.post('/', requirePermission('exams', 'create'), validateZod({ body: createExamBody }), examController.createExam);
router.put('/:id', requirePermission('exams', 'update'), validateZod({ params: idParam, body: updateExamBody }), examController.updateExam);
router.delete('/:id', requirePermission('exams', 'manage'), validateZod({ params: idParam }), examController.deleteExam);
router.post('/:id/results', requirePermission('exams', 'update'), validateZod({ params: idParam, body: upsertResultsBody }), examController.upsertResults);
router.post('/:id/publish', requirePermission('exams', 'manage'), validateZod({ params: idParam }), examController.publishResults);

export default router;
