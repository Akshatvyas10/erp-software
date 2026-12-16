import feeService from '../services/fee.service.js';
import { success } from '../utils/apiResponse.js';
import { assertStudentOwnership, getAccessibleStudentIdsForUser } from '../utils/studentOwnership.js';
import { resolveSessionId } from '../middlewares/sessionContext.js';
import { recordAuditLog } from '../services/audit.service.js';
import { parsePagination } from '../utils/pagination.js';
import { generateReceiptPdfStream } from '../utils/receiptPdf.js';
import { streamPdfResponse } from '../utils/pdfStreamHelper.js';
import logger from '../utils/logger.js';
import db from '../models/index.js';
const { SchoolConfig } = db;

// ─── Fee Heads ─────────────────────────────────────────────────────────────────
export const getFeeHeads = async (req, res, next) => {
    try {
        const { isActive, category } = req.query;
        const heads = await feeService.getFeeHeads({
            isActive: isActive !== undefined ? isActive === 'true' : undefined,
            category,
        });
        return success(res, heads, 'Fee heads fetched successfully');
    } catch (err) {
        next(err);
    }
};

export const createFeeHead = async (req, res, next) => {
    try {
        const head = await feeService.createFeeHead(req.body);
        await recordAuditLog({
            actorUserId: req.user?.id,
            action: 'FEE_HEAD_CREATED',
            entityType: 'FeeHead',
            entityId: head?.id || null,
            academicYearId: resolveSessionId(req),
            summary: { name: head?.name, code: head?.code, category: head?.category },
            req,
        });
        return success(res, head, 'Fee head created successfully', 201);
    } catch (err) {
        next(err);
    }
};

export const updateFeeHead = async (req, res, next) => {
    try {
        const head = await feeService.updateFeeHead(req.params.id, req.body);
        await recordAuditLog({
            actorUserId: req.user?.id,
            action: 'FEE_HEAD_UPDATED',
            entityType: 'FeeHead',
            entityId: req.params.id,
            academicYearId: resolveSessionId(req),
            summary: { name: head?.name, isRefundable: head?.isRefundable, isOptional: head?.isOptional },
            req,
        });
        return success(res, head, 'Fee head updated successfully');
    } catch (err) {
        next(err);
    }
};

export const deleteFeeHead = async (req, res, next) => {
    try {
        const result = await feeService.deleteFeeHead(req.params.id);
        await recordAuditLog({
            actorUserId: req.user?.id,
            action: 'FEE_HEAD_DELETED',
            entityType: 'FeeHead',
            entityId: req.params.id,
            academicYearId: resolveSessionId(req),
            summary: { message: result?.message },
            req,
        });
        return success(res, result, result.message);
    } catch (err) {
        next(err);
    }
};

// ─── Fee Structures ────────────────────────────────────────────────────────────
export const getFeeStructures = async (req, res, next) => {
    try {
        const { classroomId, quota, isActive } = req.query;
        const academicYearId = resolveSessionId(req);
        const structures = await feeService.getFeeStructures({
            academicYearId,
            classroomId,
            quota,
            isActive: isActive !== undefined ? isActive === 'true' : undefined,
        });
        return success(res, structures, 'Fee structures fetched successfully');
    } catch (err) {
        next(err);
    }
};

export const getFeeStructureById = async (req, res, next) => {
    try {
        const structure = await feeService.getFeeStructureById(req.params.id);
        return success(res, structure, 'Fee structure retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const createFeeStructure = async (req, res, next) => {
    try {
        const structure = await feeService.createFeeStructure(req.body, req.user.id);
        return success(res, structure, 'Fee structure created successfully', 201);
    } catch (err) {
        next(err);
    }
};

export const updateFeeStructure = async (req, res, next) => {
    try {
        const structure = await feeService.updateFeeStructure(req.params.id, req.body);
        return success(res, structure, 'Fee structure updated successfully');
    } catch (err) {
        next(err);
    }
};

export const updateFeeStructureStatus = async (req, res, next) => {
    try {
        const { status } = req.body;
        const structure = await feeService.updateFeeStructureStatus(req.params.id, status, req.user?.id);
        return success(res, structure, `Fee structure marked as ${status}`);
    } catch (err) {
        next(err);
    }
};

export const deleteFeeStructure = async (req, res, next) => {
    try {
        const result = await feeService.deleteFeeStructure(req.params.id, req.user?.id);
        return success(res, result, 'Fee structure deleted successfully');
    } catch (err) {
        next(err);
    }
};

// ─── Student Invoices ─────────────────────────────────────────────────────────
export const getInvoices = async (req, res, next) => {
    try {
        const { studentId, classroomId, status, search, page, limit } = req.query;
        const academicYearId = resolveSessionId(req);

        // Zero-IDOR guard: Assert ownership for student or parent
        const accessibleStudentIds = await getAccessibleStudentIdsForUser(req.user, req.userRoles);
        let finalStudentId = studentId;

        if (accessibleStudentIds !== null) {
            if (studentId) {
                await assertStudentOwnership(req.user, studentId, req.userRoles);
                finalStudentId = studentId;
            } else {
                finalStudentId = accessibleStudentIds[0] || '00000000-0000-0000-0000-000000000000';
            }
        }

        const data = await feeService.getInvoices({
            studentId: finalStudentId,
            classroomId,
            academicYearId,
            status,
            search,
            page,
            limit,
        });
        return res.status(200).json({
            success: true,
            message: 'Invoices fetched successfully',
            data: data.invoices,
            pagination: data.pagination,
        });
    } catch (err) {
        next(err);
    }
};

export const getInvoiceById = async (req, res, next) => {
    try {
        const invoice = await feeService.getInvoiceById(req.params.id);

        // IDOR check for student / parent
        await assertStudentOwnership(req.user, invoice.studentId, req.userRoles);

        return success(res, invoice, 'Invoice retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const generateSingleInvoice = async (req, res, next) => {
    try {
        const invoice = await feeService.generateSingleInvoice(req.body, req.user.id);
        await recordAuditLog({
            actorUserId: req.user.id,
            action: 'FEE_SINGLE_INVOICE_CREATED',
            entityType: 'StudentInvoice',
            entityId: invoice?.id || null,
            academicYearId: req.body?.academicYearId || resolveSessionId(req),
            summary: { invoiceNumber: invoice?.invoiceNumber, studentId: req.body?.studentId, totalAmount: invoice?.totalAmount },
            req,
        });
        return success(res, invoice, 'Invoice generated successfully', 201);
    } catch (err) {
        next(err);
    }
};

export const previewBulkClassInvoices = async (req, res, next) => {
    try {
        const preview = await feeService.previewBulkClassInvoices(req.body);
        return success(res, preview, 'Bulk class invoices preview generated successfully');
    } catch (err) {
        next(err);
    }
};

export const generateBulkClassInvoices = async (req, res, next) => {
    try {
        const result = await feeService.generateBulkClassInvoices(req.body, req.user.id);
        await recordAuditLog({
            actorUserId: req.user.id,
            action: 'FEE_BULK_INVOICES_CREATED',
            entityType: 'StudentInvoice',
            entityId: req.body?.classroomId || null,
            academicYearId: req.body?.academicYearId || resolveSessionId(req),
            summary: { classroomId: req.body?.classroomId, createdCount: result?.createdCount ?? result?.generatedCount },
            req,
        });
        return success(res, result, result.message, 201);
    } catch (err) {
        next(err);
    }
};

export const cancelInvoice = async (req, res, next) => {
    try {
        const invoice = await feeService.cancelInvoice({
            invoiceId: req.params.id,
            reason: req.body?.reason,
        });
        await recordAuditLog({
            actorUserId: req.user.id,
            action: 'FEE_INVOICE_CANCELLED',
            entityType: 'StudentInvoice',
            entityId: req.params.id,
            academicYearId: invoice?.academicYearId || resolveSessionId(req),
            summary: { invoiceNumber: invoice?.invoiceNumber, reason: req.body?.reason },
            req,
        });
        return success(res, invoice, 'Invoice cancelled successfully');
    } catch (err) {
        next(err);
    }
};

// ─── Fee Payments & Receipts ──────────────────────────────────────────────────
export const collectPayment = async (req, res, next) => {
    try {
        const payment = await feeService.collectPayment(req.body, req.user.id, req.user);
        await recordAuditLog({
            actorUserId: req.user.id,
            action: 'FEE_PAYMENT_COLLECTED',
            entityType: 'FeePayment',
            entityId: payment?.id || null,
            academicYearId: resolveSessionId(req),
            summary: {
                receiptNumber: payment?.receiptNumber,
                amountPaid: payment?.amountPaid,
                paymentMode: payment?.paymentMode,
            },
            req,
        });
        return success(res, payment, 'Payment recorded successfully', 201);
    } catch (err) {
        next(err);
    }
};

export const getReceiptById = async (req, res, next) => {
    try {
        const receipt = await feeService.getReceiptById(req.params.id);

        // IDOR check for student / parent
        await assertStudentOwnership(req.user, receipt.studentId, req.userRoles);

        return success(res, receipt, 'Receipt retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const downloadReceiptPdf = async (req, res, next) => {
    try {
        const { id } = req.params;
        const format = req.query.format === '80mm' ? '80mm' : 'A4';

        const receipt = await feeService.getReceiptById(id);

        // IDOR check for student / parent
        await assertStudentOwnership(req.user, receipt.studentId, req.userRoles);

        const schoolConfig = (await SchoolConfig.findOne()) || {};

        const docStream = generateReceiptPdfStream({
            receipt,
            schoolConfig,
            format,
        });

        streamPdfResponse(res, docStream, `Receipt_${receipt.receiptNumber || id}_${format}.pdf`, next);
    } catch (err) {
        next(err);
    }
};

// ─── Student Ledger & Summary ─────────────────────────────────────────────────
export const getStudentFeeLedger = async (req, res, next) => {
    try {
        let studentId = req.params.studentId;
        const academicYearId = resolveSessionId(req);

        // Zero-IDOR guard: Assert ownership for student or parent
        const accessibleStudentIds = await getAccessibleStudentIdsForUser(req.user, req.userRoles);
        if (accessibleStudentIds !== null) {
            if (studentId) {
                await assertStudentOwnership(req.user, studentId, req.userRoles);
            } else {
                studentId = accessibleStudentIds[0];
            }
        }

        const ledger = await feeService.getStudentFeeLedger(studentId, { academicYearId });
        return success(res, ledger, 'Student fee ledger retrieved successfully');
    } catch (err) {
        logger.error('getStudentFeeLedger failed', {
            message: err.message,
            pgCode: err.original?.code,
            studentId: req.params.studentId,
        });
        next(err);
    }
};

export const getFeeSummaryStats = async (req, res, next) => {
    try {
        const academicYearId = resolveSessionId(req);
        const stats = await feeService.getFeeSummaryStats({ academicYearId });
        return success(res, stats, 'Fee summary statistics retrieved successfully');
    } catch (err) {
        next(err);
    }
};

// ─── Fee Reminders Workflow ───────────────────────────────────────────────────
export const getEligibleReminderStudents = async (req, res, next) => {
    try {
        const { classroomId, periodKey, asOfDate } = req.query;
        const academicYearId = resolveSessionId(req);
        const students = await feeService.getEligibleReminderStudents({
            classroomId,
            periodKey,
            asOfDate,
            academicYearId,
        });
        return success(res, students, 'Eligible fee reminder students retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const sendBulkFeeReminders = async (req, res, next) => {
    try {
        const { studentIds, periodKey, dueDate, customNote } = req.body;
        const result = await feeService.sendBulkFeeReminders(
            { studentIds, periodKey, dueDate, customNote },
            req.user?.id
        );
        return success(res, result, 'Fee reminders dispatched successfully');
    } catch (err) {
        next(err);
    }
};

export const getFeeReminderLogs = async (req, res, next) => {
    try {
        const { studentId, periodKey, status, limit, offset } = req.query;

        // Zero-IDOR guard: Assert ownership for student or parent
        const accessibleStudentIds = await getAccessibleStudentIdsForUser(req.user, req.userRoles);
        let finalStudentId = studentId;

        if (accessibleStudentIds !== null) {
            if (studentId) {
                await assertStudentOwnership(req.user, studentId, req.userRoles);
                finalStudentId = studentId;
            } else {
                finalStudentId = accessibleStudentIds[0] || '00000000-0000-0000-0000-000000000000';
            }
        }

        const logs = await feeService.getFeeReminderLogs({
            studentId: finalStudentId,
            periodKey,
            status,
            limit,
            offset,
        });
        return success(res, logs, 'Fee reminder logs retrieved successfully');
    } catch (err) {
        logger.error('getFeeReminderLogs failed', {
            message: err.message,
            pgCode: err.original?.code,
        });
        next(err);
    }
};

export const getFeeReminderSettings = async (req, res, next) => {
    try {
        const settings = await feeService.getFeeReminderSettings();
        return success(res, settings, 'Fee reminder settings retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const updateFeeReminderSettings = async (req, res, next) => {
    try {
        const settings = await feeService.updateFeeReminderSettings(req.body);
        return success(res, settings, 'Fee reminder settings updated successfully');
    } catch (err) {
        next(err);
    }
};

export const triggerScheduledReminders = async (req, res, next) => {
    try {
        const result = await feeService.runScheduledFeeReminders();
        return success(res, result, 'Automated fee reminder run completed');
    } catch (err) {
        next(err);
    }
};

// ─── Phase 1: Defaulters, Reversals, Refunds, and Reports ────────────────────

export const getDefaulters = async (req, res, next) => {
    try {
        const { classroomId, agingBracket, minAmount, maxAmount, search, limit, offset } = req.query;
        const academicYearId = resolveSessionId(req);
        const defaulters = await feeService.getDefaulters({
            classroomId,
            academicYearId,
            agingBracket,
            minAmount,
            maxAmount,
            search,
            limit,
            offset,
        });

        logger.info(`[Defaulters Access] User ${req.user?.id || 'unknown'} queried fee defaulters (count: ${defaulters.items?.length || 0}/${defaulters.total || 0})`);

        return success(res, defaulters, 'Fee defaulters retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const reversePayment = async (req, res, next) => {
    try {
        const paymentId = req.params.id;
        const { reason, bouncePenaltyAmount } = req.body;
        const result = await feeService.reversePayment(
            { paymentId, reason, bouncePenaltyAmount },
            req.user.id
        );
        await recordAuditLog({
            actorUserId: req.user.id,
            action: 'FEE_PAYMENT_REVERSED',
            entityType: 'FeePayment',
            entityId: paymentId,
            academicYearId: resolveSessionId(req),
            summary: { reason, bouncePenaltyAmount },
            req,
        });
        return success(res, result, 'Payment reversed and invoice balance restored successfully');
    } catch (err) {
        next(err);
    }
};

export const getReversedPaymentsLog = async (req, res, next) => {
    try {
        const { limit, offset } = parsePagination(req.query, { defaultLimit: 50, maxLimit: 100 });
        const academicYearId = resolveSessionId(req);
        const logs = await feeService.getReversedPaymentsLog({ academicYearId, limit, offset });
        return success(res, logs, 'Reversed payments log retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const waiveLateFine = async (req, res, next) => {
    try {
        const invoiceId = req.params.id;
        const { waiveAmount, reason } = req.body;
        const result = await feeService.waiveLateFine(
            { invoiceId, waiveAmount, reason },
            req.user.id
        );
        await recordAuditLog({
            actorUserId: req.user.id,
            action: 'FEE_LATE_FINE_WAIVED',
            entityType: 'StudentInvoice',
            entityId: invoiceId,
            academicYearId: resolveSessionId(req),
            summary: { waiveAmount, reason },
            req,
        });
        return success(res, result, 'Late fine waived successfully');
    } catch (err) {
        next(err);
    }
};

export const requestRefund = async (req, res, next) => {
    try {
        const refund = await feeService.requestRefund(req.body, req.user.id);
        await recordAuditLog({
            actorUserId: req.user.id,
            action: 'FEE_REFUND_REQUESTED',
            entityType: 'FeeRefund',
            entityId: refund?.id || null,
            academicYearId: resolveSessionId(req),
            summary: { studentId: req.body?.studentId, amount: req.body?.amount, refundType: req.body?.refundType },
            req,
        });
        return success(res, refund, 'Fee refund voucher requested successfully');
    } catch (err) {
        next(err);
    }
};

export const updateRefundStatus = async (req, res, next) => {
    try {
        const refundId = req.params.id;
        const refund = await feeService.updateRefundStatus(
            { refundId, ...req.body },
            req.user.id
        );
        await recordAuditLog({
            actorUserId: req.user.id,
            action: 'FEE_REFUND_STATUS_UPDATED',
            entityType: 'FeeRefund',
            entityId: refundId,
            academicYearId: resolveSessionId(req),
            summary: { status: req.body?.status },
            req,
        });
        return success(res, refund, 'Fee refund status updated successfully');
    } catch (err) {
        next(err);
    }
};

export const getRefunds = async (req, res, next) => {
    try {
        const { status, studentId, limit, offset } = req.query;
        const refunds = await feeService.getRefunds({ status, studentId, limit, offset });
        return success(res, refunds, 'Fee refunds retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const getFinancialReports = async (req, res, next) => {
    try {
        const { startDate, endDate, classroomId } = req.query;
        const academicYearId = resolveSessionId(req);
        const reports = await feeService.getFinancialReports({ academicYearId, startDate, endDate, classroomId });
        return success(res, reports, 'Fee financial reports generated successfully');
    } catch (err) {
        next(err);
    }
};

export const getCounterHistory = async (req, res, next) => {
    try {
        const {
            startDate,
            endDate,
            collectedById,
            paymentMode,
            classroomId,
            search,
            includeReversed,
            limit,
            offset,
        } = req.query;

        const history = await feeService.getCounterHistory(
            {
                academicYearId: resolveSessionId(req),
                startDate,
                endDate,
                collectedById,
                paymentMode,
                classroomId,
                search,
                includeReversed,
                limit,
                offset,
            },
            req.user
        );

        return success(res, history, 'Counter collection history retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const getInstallmentCollectionTargets = async (req, res, next) => {
    try {
        const { classroomId, academicClassId } = req.query;
        const academicYearId = resolveSessionId(req);
        const targets = await feeService.getInstallmentCollectionTargets({
            academicYearId,
            classroomId,
            academicClassId,
        });
        return success(res, targets, 'Interval-wise collection targets retrieved successfully');
    } catch (err) {
        next(err);
    }
};

export const exportCollectionTargetsCsv = async (req, res, next) => {
    try {
        const { classroomId, academicClassId } = req.query;
        const academicYearId = resolveSessionId(req);

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader(
            'Content-Disposition',
            `attachment; filename="Collection_Targets_${new Date().toISOString().split('T')[0]}.csv"`
        );

        await feeService.streamCollectionTargetsCsv({
            academicYearId,
            classroomId,
            academicClassId,
            outputStream: res,
        });
    } catch (err) {
        next(err);
    }
};




