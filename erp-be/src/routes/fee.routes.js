import express from 'express';
import * as feeController from '../controllers/fee.controller.js';
import * as onlinePaymentController from '../controllers/onlinePayment.controller.js';
import authenticate from '../middlewares/authenticate.js';
import { requirePermission } from '../middlewares/authorize.js';
import validateZod from '../middlewares/zodValidator.js';
import {
    bulkClassInvoicePreviewSchema,
    bulkClassInvoiceSchema,
    collectPaymentSchema,
    feeHeadSchema,
    feeHeadUpdateSchema,
    feeStructureSchema,
    feeStructureUpdateSchema,
    singleInvoiceSchema,
    bulkFeeReminderSchema,
    feeReminderSettingsSchema,
    reversePaymentSchema,
    waiveFineSchema,
    requestRefundSchema,
    updateRefundStatusSchema,
    feeStructureStatusSchema,
    invoiceQuerySchema,
    defaultersQuerySchema,
    onlineCreateOrderSchema,
    onlineVerifyPaymentSchema,
} from '../schemas/fee.schema.js';

const router = express.Router();

// ─── Public Gateway Webhook (Authenticated via HMAC-SHA256 rawBody signature) ─
router.post('/online/webhook', onlinePaymentController.handleWebhook);

router.use(authenticate);

// ─── Financial Summary Stats ──────────────────────────────────────────────────
router.get(
    '/summary',
    requirePermission('fees', 'read'),
    feeController.getFeeSummaryStats
);

// ─── Fee Heads ────────────────────────────────────────────────────────────────
router.get(
    '/heads',
    requirePermission('fees', 'read'),
    feeController.getFeeHeads
);

router.post(
    '/heads',
    requirePermission('fees', 'manage'),
    validateZod({ body: feeHeadSchema }),
    feeController.createFeeHead
);

router.put(
    '/heads/:id',
    requirePermission('fees', 'manage'),
    validateZod({ body: feeHeadUpdateSchema }),
    feeController.updateFeeHead
);

router.delete(
    '/heads/:id',
    requirePermission('fees', 'delete'),
    feeController.deleteFeeHead
);

// ─── Fee Structures ───────────────────────────────────────────────────────────
router.get(
    '/structures',
    requirePermission('fees', 'read'),
    feeController.getFeeStructures
);

router.get(
    '/structures/:id',
    requirePermission('fees', 'read'),
    feeController.getFeeStructureById
);

router.post(
    '/structures',
    requirePermission('fees', 'manage'),
    validateZod({ body: feeStructureSchema }),
    feeController.createFeeStructure
);

router.put(
    '/structures/:id',
    requirePermission('fees', 'manage'),
    validateZod({ body: feeStructureUpdateSchema }),
    feeController.updateFeeStructure
);

router.patch(
    '/structures/:id/status',
    requirePermission('fees', 'manage'),
    validateZod({ body: feeStructureStatusSchema }),
    feeController.updateFeeStructureStatus
);

router.delete(
    '/structures/:id',
    requirePermission('fees', 'delete'),
    feeController.deleteFeeStructure
);

// ─── Student Invoices ─────────────────────────────────────────────────────────
router.get(
    '/invoices',
    requirePermission('fees', 'read'),
    validateZod({ query: invoiceQuerySchema }),
    feeController.getInvoices
);

router.get(
    '/invoices/:id',
    requirePermission('fees', 'read'),
    feeController.getInvoiceById
);

router.post(
    '/invoices/single',
    requirePermission('fees', 'create'),
    validateZod({ body: singleInvoiceSchema }),
    feeController.generateSingleInvoice
);

router.post(
    '/invoices/bulk-preview',
    requirePermission('fees', 'read'),
    validateZod({ body: bulkClassInvoicePreviewSchema }),
    feeController.previewBulkClassInvoices
);

router.post(
    '/invoices/bulk-class',
    requirePermission('fees', 'create'),
    validateZod({ body: bulkClassInvoiceSchema }),
    feeController.generateBulkClassInvoices
);

router.patch(
    '/invoices/:id/cancel',
    requirePermission('fees', 'adjust'),
    feeController.cancelInvoice
);

// ─── Fee Payments & Receipts ──────────────────────────────────────────────────
router.post(
    '/payments/collect',
    requirePermission('fees', 'collect'),
    validateZod({ body: collectPaymentSchema }),
    feeController.collectPayment
);

// ─── Online Payment Gateway Integration (Razorpay Standard) ──────────────────
router.post(
    '/online/create-order',
    requirePermission('fees', 'read'),
    validateZod({ body: onlineCreateOrderSchema }),
    onlinePaymentController.createPaymentOrder
);

router.post(
    '/online/verify-payment',
    requirePermission('fees', 'read'),
    validateZod({ body: onlineVerifyPaymentSchema }),
    onlinePaymentController.verifyPayment
);

router.get(
    '/receipts/:id',
    requirePermission('fees', 'read'),
    feeController.getReceiptById
);

router.get(
    '/receipts/:id/pdf',
    requirePermission('fees', 'read'),
    feeController.downloadReceiptPdf
);

// ─── Student Fee Ledger ───────────────────────────────────────────────────────
router.get(
    '/ledger/:studentId',
    requirePermission('fees', 'read'),
    feeController.getStudentFeeLedger
);

// ─── Fee Reminders Workflow ───────────────────────────────────────────────────
router.get(
    '/reminders/eligible',
    requirePermission('fees', 'read'),
    feeController.getEligibleReminderStudents
);

router.post(
    '/reminders/bulk-send',
    requirePermission('fees', 'manage'),
    validateZod({ body: bulkFeeReminderSchema }),
    feeController.sendBulkFeeReminders
);

router.get(
    '/reminders/logs',
    requirePermission('fees', 'read'),
    feeController.getFeeReminderLogs
);

router.get(
    '/reminder-settings',
    requirePermission('fees', 'read'),
    feeController.getFeeReminderSettings
);

router.put(
    '/reminder-settings',
    requirePermission('fees', 'manage'),
    validateZod({ body: feeReminderSettingsSchema }),
    feeController.updateFeeReminderSettings
);

router.post(
    '/reminders/trigger-scheduled',
    requirePermission('fees', 'manage'),
    feeController.triggerScheduledReminders
);

// ─── Phase 1: Defaulters, Reversals, Refunds, and Reports ────────────────────
router.get(
    '/defaulters',
    requirePermission('fees', 'read'),
    validateZod({ query: defaultersQuerySchema }),
    feeController.getDefaulters
);

router.post(
    '/payments/:id/reverse',
    requirePermission('fees', 'adjust'),
    validateZod({ body: reversePaymentSchema }),
    feeController.reversePayment
);

router.get(
    '/payments-reversals',
    requirePermission('fees', 'read'),
    feeController.getReversedPaymentsLog
);

router.post(
    '/invoices/:id/waive-fine',
    requirePermission('fees', 'adjust'),
    validateZod({ body: waiveFineSchema }),
    feeController.waiveLateFine
);

router.get(
    '/refunds',
    requirePermission('fees', 'read'),
    feeController.getRefunds
);

router.post(
    '/refunds',
    requirePermission('fees', 'refund'),
    validateZod({ body: requestRefundSchema }),
    feeController.requestRefund
);

router.patch(
    '/refunds/:id/status',
    requirePermission('fees', 'refund'),
    validateZod({ body: updateRefundStatusSchema }),
    feeController.updateRefundStatus
);

router.get(
    '/reports',
    requirePermission('fees', 'manage'),
    feeController.getFinancialReports
);

router.get(
    '/counter-history',
    requirePermission('fees', 'read'),
    feeController.getCounterHistory
);

// ─── Interval-Wise Collection Target Tracking ────────────────────────────────
router.get(
    '/collection-targets',
    requirePermission('fees', 'read'),
    feeController.getInstallmentCollectionTargets
);

router.get(
    '/collection-targets/export',
    requirePermission('fees', 'read'),
    feeController.exportCollectionTargetsCsv
);

export default router;

