'use strict';

import express from 'express';
import { z } from 'zod';
import * as C from '../controllers/subjectController.js';
import authenticate from '../middlewares/authenticate.js';
import { requirePermission } from '../middlewares/authorize.js';
import attachTenantContext from '../middlewares/tenantContext.js';
import validateZod from '../middlewares/zodValidator.js';

const router = express.Router();

router.use(authenticate, attachTenantContext);

const idParamSchema = z.object({ id: z.string().uuid('id must be a valid UUID') });
const subjectTypeEnum = z.enum(['THEORY', 'PRACTICAL', 'LAB', 'ELECTIVE']);

const createSubjectSchema = z.object({
    code: z.string().trim().min(1).max(30).optional(),
    name: z.string().trim().min(1, 'Subject name is required').max(120),
    type: subjectTypeEnum,
    description: z.string().trim().max(1000).optional().nullable(),
    isActive: z.boolean().optional(),
});

const updateSubjectSchema = createSubjectSchema.partial();

router.get(
    '/',
    requirePermission('subjects', 'read'),
    C.getAllSubjects
);

router.get(
    '/:id',
    requirePermission('subjects', 'read'),
    validateZod({ params: idParamSchema }),
    C.getSubjectById
);

router.post(
    '/',
    requirePermission('subjects', 'create'),
    validateZod({ body: createSubjectSchema }),
    C.createSubject
);

router.put(
    '/:id',
    requirePermission('subjects', 'update'),
    validateZod({ params: idParamSchema, body: updateSubjectSchema }),
    C.updateSubject
);

router.delete(
    '/:id',
    requirePermission('subjects', 'delete'),
    validateZod({ params: idParamSchema }),
    C.deleteSubject
);

export default router;
