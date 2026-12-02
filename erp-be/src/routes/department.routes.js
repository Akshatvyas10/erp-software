'use strict';

import express from 'express';
import { z } from 'zod';
import * as departmentController from '../controllers/departmentController.js';
import authenticate from '../middlewares/authenticate.js';
import { requirePermission } from '../middlewares/authorize.js';
import attachTenantContext from '../middlewares/tenantContext.js';
import validateZod from '../middlewares/zodValidator.js';

const router = express.Router();

const idParam = z.object({ id: z.string().uuid('Invalid department ID') });
const departmentBody = z.object({
    name: z.string().trim().min(1, 'Department name is required').max(120),
    headId: z.string().uuid().optional().nullable(),
    inchargeId: z.string().uuid().optional().nullable(),
});

router.use(authenticate, attachTenantContext);

router.get('/', requirePermission('departments', 'read'), departmentController.listDepartments);
router.post('/', requirePermission('teachers', 'create'), validateZod({ body: departmentBody }), departmentController.createDepartment);
router.put('/:id', requirePermission('teachers', 'update'), validateZod({ params: idParam, body: departmentBody.partial() }), departmentController.updateDepartment);
router.delete('/:id', requirePermission('teachers', 'delete'), validateZod({ params: idParam }), departmentController.deleteDepartment);

export default router;
