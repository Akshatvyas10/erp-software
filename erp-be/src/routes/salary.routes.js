'use strict';

import express from 'express';
const router = express.Router();
import { body, param, query } from 'express-validator';
import * as salaryController from '../controllers/salaryController.js';
const { previewSalary, generateSalarySlip, getTeacherSalarySlips,
    getSalarySlip, updatePaymentStatus, bulkPaySalarySlips, listAllSalarySlips, emailSalarySlip,
    getStatutoryConfig, updateStatutoryConfig, exportNeftSheet,
    getSalaryRevisions, addSalaryRevision } = salaryController;
import authenticate from '../middlewares/authenticate.js';
import { requirePermission } from '../middlewares/authorize.js';
import validate from '../middlewares/validate.js';

router.use(authenticate);

// List all slips — admin/manage (teachers scoped to own in controller)
router.get('/', requirePermission('salary', 'read'), listAllSalarySlips);

// Statutory deductions config & Bank NEFT export
router.get('/statutory-config', requirePermission('salary', 'read'), getStatutoryConfig);
router.put('/statutory-config', requirePermission('salary', 'manage'), updateStatutoryConfig);
router.get('/neft-export', requirePermission('salary', 'manage'), exportNeftSheet);

// Salary revisions / increments
router.get('/revisions', requirePermission('salary', 'read'), getSalaryRevisions);
router.post('/:teacherId/revisions',
    [
        param('teacherId').isUUID(),
        body('newBasicSalary').isFloat({ gt: 0 }),
        body('newAllowances').optional({ nullable: true }).isFloat({ min: 0 }),
        body('newFixedDeductions').optional({ nullable: true }).isFloat({ min: 0 }),
        body('effectiveMonth').isInt({ min: 1, max: 12 }),
        body('effectiveYear').isInt({ min: 2000, max: 2100 }),
        body('reason').optional({ nullable: true }).isString().trim().isLength({ min: 1, max: 120 }),
        body('remarks').optional({ nullable: true }).isString().trim().isLength({ max: 500 }),
    ],
    validate,
    requirePermission('salary', 'manage'),
    addSalaryRevision
);

// Single slip (for printing - verified ownership/admin)
router.get('/slip/:slipId', [param('slipId').isUUID()], validate, requirePermission('salary', 'read'), getSalarySlip);

// Email salary slip PDF via BullMQ
router.post('/slip/:slipId/email', [param('slipId').isUUID()], validate, requirePermission('salary', 'manage'), emailSalarySlip);

// Per-teacher slips (verified ownership/admin)
router.get('/:teacherId',
    [param('teacherId').isUUID()], validate,
    requirePermission('salary', 'read'),
    getTeacherSalarySlips
);

// Preview before generating
router.get('/:teacherId/preview',
    [param('teacherId').isUUID(), query('month').isInt({ min: 1, max: 12 }), query('year').isInt({ min: 2000 })],
    validate,
    requirePermission('salary', 'manage'),
    previewSalary
);

// Generate / recalculate
router.post('/:teacherId/generate',
    [
        param('teacherId').isUUID(),
        body('month').isInt({ min: 1, max: 12 }),
        body('year').isInt({ min: 2000 }),
    ],
    validate,
    requirePermission('salary', 'manage'),
    generateSalarySlip
);

// Bulk mark salary slips as paid
router.post('/bulk-pay',
    [
        body('slipIds').isArray({ min: 1, max: 200 }),
        body('slipIds.*').isUUID(),
        body('schoolAccountNumber').optional({ nullable: true }).isString().trim().isLength({ max: 35 }),
        body('paymentDate').optional({ nullable: true }).isISO8601(),
        body('paymentRemarks').optional({ nullable: true }).isString().trim().isLength({ max: 300 }),
    ],
    validate,
    requirePermission('salary', 'manage'),
    bulkPaySalarySlips
);

// Update payment status
router.patch('/slip/:slipId/status',
    [
        param('slipId').isUUID(),
        body('status').isIn(['pending', 'paid', 'on_hold']),
        body('schoolAccountNumber').optional({ nullable: true }).isString().trim().isLength({ max: 35 }),
        body('paymentDate').optional({ nullable: true }).isISO8601(),
        body('paymentRemarks').optional({ nullable: true }).isString().trim().isLength({ max: 300 }),
    ],
    validate,
    requirePermission('salary', 'manage'),
    updatePaymentStatus
);

export default router;
