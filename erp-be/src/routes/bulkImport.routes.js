'use strict';

import express from 'express';
import { body, param } from 'express-validator';
import authenticate from '../middlewares/authenticate.js';
import { requireRole } from '../middlewares/authorize.js';
import validate from '../middlewares/validate.js';
import { preventHistoricalSessionWrite } from '../middlewares/sessionContext.js';
import { success, error } from '../utils/apiResponse.js';
import { executeBulkImport, getImportTemplateCsv } from '../services/bulkImport.service.js';

const router = express.Router();

router.use(authenticate);

router.get(
    '/template/:importType',
    [param('importType').isIn(['students', 'teachers', 'opening_fees'])],
    validate,
    requireRole('admin', 'super_admin', 'hr', 'accountant'),
    (req, res, next) => {
        try {
            const csv = getImportTemplateCsv(req.params.importType);
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="${req.params.importType}_template.csv"`);
            return res.status(200).send(csv);
        } catch (err) {
            if (err.statusCode) return error(res, err.message, err.statusCode);
            next(err);
        }
    }
);

router.post(
    '/:importType',
    [
        param('importType').isIn(['students', 'teachers', 'opening_fees']),
        body('csvText').isString().notEmpty().withMessage('CSV content is required'),
        body('dryRun').optional().isBoolean(),
    ],
    validate,
    requireRole('admin', 'super_admin', 'hr', 'accountant'),
    (req, res, next) => {
        if (req.body.dryRun === false) {
            return preventHistoricalSessionWrite(req, res, next);
        }
        return next();
    },
    async (req, res, next) => {
        try {
            const result = await executeBulkImport({
                req,
                importType: req.params.importType,
                csvText: req.body.csvText,
                dryRun: req.body.dryRun !== false,
                academicYearId: req.academicYearId || null,
            });
            return success(res, result, result.dryRun ? 'Dry-run validation completed' : `Imported ${result.importedCount} record(s)`);
        } catch (err) {
            if (err.statusCode) return error(res, err.message, err.statusCode);
            next(err);
        }
    }
);

export default router;
