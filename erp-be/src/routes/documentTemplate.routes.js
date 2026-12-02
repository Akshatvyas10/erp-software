'use strict';

import express from 'express';
import { z } from 'zod';
import authenticate from '../middlewares/authenticate.js';
import { requireRole } from '../middlewares/authorize.js';
import validateZod from '../middlewares/zodValidator.js';
import * as documentTemplateController from '../controllers/documentTemplate.controller.js';

const router = express.Router();

const idParam = z.object({ id: z.string().uuid('Invalid template ID') });

router.use(authenticate);

router.get(
    '/',
    requireRole('admin', 'super_admin', 'teacher', 'principal'),
    documentTemplateController.getTemplates
);

router.get(
    '/:id',
    requireRole('admin', 'super_admin', 'teacher', 'principal'),
    validateZod({ params: idParam }),
    documentTemplateController.getTemplateById
);

router.post(
    '/',
    requireRole('admin', 'super_admin', 'principal'),
    validateZod({ body: documentTemplateController.createTemplateSchema }),
    documentTemplateController.createTemplate
);

router.put(
    '/:id',
    requireRole('admin', 'super_admin', 'principal'),
    validateZod({ params: idParam, body: documentTemplateController.updateTemplateSchema }),
    documentTemplateController.updateTemplate
);

router.post(
    '/:id/duplicate',
    requireRole('admin', 'super_admin', 'principal'),
    validateZod({ params: idParam }),
    documentTemplateController.duplicateTemplate
);

router.patch(
    '/:id/set-default',
    requireRole('admin', 'super_admin', 'principal'),
    validateZod({ params: idParam }),
    documentTemplateController.setDefaultTemplate
);

router.delete(
    '/:id',
    requireRole('admin', 'super_admin', 'principal'),
    validateZod({ params: idParam }),
    documentTemplateController.deleteTemplate
);

export default router;
