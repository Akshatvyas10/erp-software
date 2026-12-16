'use strict';

import express from 'express';
import { z } from 'zod';
import authenticate from '../middlewares/authenticate.js';
import { requireRole } from '../middlewares/authorize.js';
import { success, error } from '../utils/apiResponse.js';
import {
    EXPORT_MODULE_KEYS,
    getSessionExportCounts,
    streamSessionExportZip,
} from '../services/sessionExport.service.js';

const router = express.Router();

router.use(authenticate, requireRole('admin', 'super_admin', 'principal', 'accountant'));

const countsQuerySchema = z.object({
    academicYearId: z.string().uuid('Invalid academicYearId'),
});

const downloadBodySchema = z.object({
    academicYearId: z.string().uuid('Invalid academicYearId'),
    modules: z
        .array(z.enum(EXPORT_MODULE_KEYS))
        .min(1, 'Select at least one module to export'),
});

router.get('/counts', async (req, res, next) => {
    try {
        const parsed = countsQuerySchema.safeParse({
            academicYearId: req.query.academicYearId || req.academicYearId,
        });
        if (!parsed.success) {
            return error(res, parsed.error.issues[0]?.message || 'Invalid academicYearId', 400);
        }
        const data = await getSessionExportCounts({ academicYearId: parsed.data.academicYearId });
        return success(res, data, 'Session export counts loaded');
    } catch (err) {
        return next(err);
    }
});

router.post('/download', async (req, res, next) => {
    try {
        const parsed = downloadBodySchema.safeParse({
            academicYearId: req.body?.academicYearId || req.academicYearId,
            modules: req.body?.modules,
        });
        if (!parsed.success) {
            return error(res, parsed.error.issues[0]?.message || 'Invalid export payload', 400);
        }
        await streamSessionExportZip({
            req,
            res,
            academicYearId: parsed.data.academicYearId,
            modules: parsed.data.modules,
        });
    } catch (err) {
        if (!res.headersSent) {
            return next(err);
        }
        res.end();
    }
});

export default router;
