'use strict';

import express from 'express';
import { z } from 'zod';
import {
    getHomeworks,
    getHomeworkDetails,
    createHomework,
    updateHomework,
    deleteHomework,
    getHomeworkSubmissions,
    updateSubmission
} from '../controllers/homework.controller.js';
import authenticate from '../middlewares/authenticate.js';
import { requirePermission } from '../middlewares/authorize.js';
import validateZod from '../middlewares/zodValidator.js';

const router = express.Router();

const idParam = z.object({ id: z.string().uuid('Invalid UUID parameter') });

router.use(authenticate);

// Homework CRUD
router.get('/', requirePermission('homework', 'read'), getHomeworks);
router.post('/', requirePermission('homework', 'create'), createHomework);
router.get('/:id', requirePermission('homework', 'read'), validateZod({ params: idParam }), getHomeworkDetails);
router.put('/:id', requirePermission('homework', 'update'), validateZod({ params: idParam }), updateHomework);
router.delete('/:id', requirePermission('homework', 'delete'), validateZod({ params: idParam }), deleteHomework);

// Submissions
router.get('/:id/submissions', requirePermission('homework', 'read'), validateZod({ params: idParam }), getHomeworkSubmissions);
router.put('/submissions/:id', requirePermission('homework', 'update'), validateZod({ params: idParam }), updateSubmission);

export default router;
