'use strict';

import { Op } from 'sequelize';
import PDFDocument from 'pdfkit';
import db from '../models/index.js';
const { Teacher, SalarySlip, TeacherAttendance, User, SchoolConfig } = db;
import { success, error } from '../utils/apiResponse.js';
import { sendSalarySlipEmail } from '../services/email.service.js';
import { notifySalarySlip } from '../services/notification.service.js';
import { calculateSalary } from '../utils/salaryCalc.js';
import {
    previewTeacherSalary,
    generateTeacherSalarySlip,
    updateSlipPaymentStatus,
    bulkMarkSlipsPaid,
    getStatutoryConfig as fetchStatutoryConfig,
    updateStatutoryConfig as saveStatutoryConfig,
    exportBankNeftCsv,
    listSalaryRevisions,
    createSalaryRevision,
} from '../services/salary.service.js';

// ─── helpers ─────────────────────────────────────────────────────────────────

const teacherFields = ['id', 'teacherId', 'employeeNumber', 'department', 'designation',
    'salaryType', 'fixedMonthlySalary', 'hourlyRate', 'dailyWorkingHours',
    'bankName', 'accountNumber', 'ifscCode'];

const accountFields = ['id', 'userId', 'firstName', 'lastName', 'email'];

const isPrivilegedSalaryUser = (req) => {
    const rolesLower = (req.userRoles || []).map(r => String(r).toLowerCase());
    return rolesLower.some(r => ['admin', 'super_admin', 'hr', 'principal'].includes(r));
};

const canAccessTeacherSalary = (req, teacherId) => {
    if (isPrivilegedSalaryUser(req)) return true;
    const userTeacherId = req.user?.teacherId || req.user?.teacherProfile?.id;
    return Boolean(userTeacherId && userTeacherId === teacherId);
};

// ─── GET /api/salary/:teacherId/preview?month=&year= ─────────────────────────
/**
 * Preview salary calculation without saving — used before generating the slip.
 */
const previewSalary = async (req, res, next) => {
    try {
        const { teacherId } = req.params;

        if (!canAccessTeacherSalary(req, teacherId)) {
            return error(res, 'Forbidden: You can only preview your own salary details.', 403);
        }

        const month = parseInt(req.query.month);
        const year = parseInt(req.query.year);

        if (!month || !year || month < 1 || month > 12) {
            return error(res, 'Valid month (1-12) and year are required', 422);
        }

        const data = await previewTeacherSalary({ teacherId, month, year });
        return success(res, data);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ─── POST /api/salary/:teacherId/generate ────────────────────────────────────
/**
 * Generate (create or recalculate) a salary slip for a month/year.
 */
const generateSalarySlip = async (req, res, next) => {
    try {
        const { teacherId } = req.params;
        const { month, year, otherDeductions = 0, remarks = '' } = req.body;

        if (!month || !year) return error(res, 'month and year are required', 422);

        const { slip, created } = await generateTeacherSalarySlip({
            req,
            teacherId,
            month,
            year,
            otherDeductions,
            remarks,
        });

        return success(res, { slip }, created ? 'Salary slip generated' : 'Salary slip updated', 201);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ─── GET /api/salary/:teacherId ───────────────────────────────────────────────
/**
 * All salary slips for a teacher.
 */
const getTeacherSalarySlips = async (req, res, next) => {
    try {
        const { teacherId } = req.params;

        if (!canAccessTeacherSalary(req, teacherId)) {
            return error(res, 'Forbidden: You can only view your own salary slips.', 403);
        }

        const slips = await SalarySlip.findAll({
            where: { teacherId },
            order: [['year', 'DESC'], ['month', 'DESC']],
        });
        return success(res, { slips });
    } catch (err) { next(err); }
};

// ─── GET /api/salary/slip/:slipId ─────────────────────────────────────────────
/**
 * Single salary slip with full teacher details (for printing).
 */
const getSalarySlip = async (req, res, next) => {
    try {
        const slip = await SalarySlip.findByPk(req.params.slipId, {
            include: [{
                model: Teacher,
                as: 'teacher',
                attributes: [...teacherFields, 'phone', 'qualification'],
                include: [{ model: User, as: 'account', attributes: accountFields }],
            }],
        });
        if (!slip) return error(res, 'Salary slip not found', 404);

        if (!canAccessTeacherSalary(req, slip.teacherId)) {
            return error(res, 'Forbidden: You can only view your own salary slip.', 403);
        }

        return success(res, { slip });
    } catch (err) { next(err); }
};

// ─── PATCH /api/salary/slip/:slipId/status ────────────────────────────────────
const updatePaymentStatus = async (req, res, next) => {
    try {
        const { status, paymentDate, schoolAccountNumber, paymentRemarks } = req.body;
        const slip = await updateSlipPaymentStatus({
            req,
            slipId: req.params.slipId,
            status,
            paymentDate,
            schoolAccountNumber,
            paymentRemarks,
        });
        return success(res, { slip }, 'Payment status updated');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ─── GET /api/salary ──────────────────────────────────────────────────────────
/**
 * List all salary slips (optionally filter by month/year).
 */
const listAllSalarySlips = async (req, res, next) => {
    try {
        const where = {};
        if (req.query.month) where.month = parseInt(req.query.month);
        if (req.query.year) where.year = parseInt(req.query.year);
        if (req.query.status) where.paymentStatus = req.query.status;

        // If not privileged, scope strictly to the authenticated teacher's slips
        if (!isPrivilegedSalaryUser(req)) {
            const userTeacherId = req.user?.teacherId || req.user?.teacherProfile?.id;
            if (!userTeacherId) {
                return error(res, 'Forbidden: Teacher profile not found for this account.', 403);
            }
            where.teacherId = userTeacherId;
        }

        const slips = await SalarySlip.findAll({
            where,
            include: [{
                model: Teacher,
                as: 'teacher',
                attributes: teacherFields,
                include: [{ model: User, as: 'account', attributes: accountFields }],
            }],
            order: [['year', 'DESC'], ['month', 'DESC'], ['createdAt', 'DESC']],
        });
        return success(res, { slips });
    } catch (err) { next(err); }
};

const buildSalarySlipPdfBuffer = (slip, schoolName = 'School ERP') =>
    new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: 'A4', margin: 48 });
        const chunks = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        const teacher = slip.teacher || {};
        const acc = teacher.account || {};
        const teacherName = `${acc.firstName || ''} ${acc.lastName || ''}`.trim() || 'Teacher';

        doc.fontSize(18).font('Helvetica-Bold').text(schoolName, { align: 'center' });
        doc.moveDown(0.2);
        doc.fontSize(12).font('Helvetica').fillColor('#475569').text(`Official Salary Slip — ${slip.month}/${slip.year}`, { align: 'center' });
        doc.moveDown(1);

        doc.fillColor('#0F172A').fontSize(11).font('Helvetica-Bold').text('Employee Details');
        doc.moveTo(48, doc.y + 4).lineTo(547, doc.y + 4).strokeColor('#CBD5E1').stroke();
        doc.moveDown(0.6);

        doc.font('Helvetica').fontSize(10);
        doc.text(`Name: ${teacherName}    |    Email: ${acc.email || 'N/A'}`);
        doc.text(`Teacher ID: ${teacher.teacherId || 'N/A'}    |    Employee No: ${teacher.employeeNumber || 'N/A'}`);
        doc.text(`Department: ${teacher.department || 'General'}    |    Designation: ${teacher.designation || 'Teacher'}`);
        doc.text(`Bank: ${slip.bankName || teacher.bankName || 'N/A'} (${teacher.bankBranch || 'N/A'})    |    A/C: ${slip.accountNumber || teacher.accountNumber || 'N/A'}    |    IFSC: ${slip.ifscCode || teacher.ifscCode || 'N/A'}`);
        doc.text(`Payment Status: ${String(slip.paymentStatus || 'pending').toUpperCase()}${slip.paymentDate ? `    |    Payment Date: ${slip.paymentDate}` : ''}`);
        if (slip.paidFromAccount?.bankName) {
            doc.text(`Paid From (School A/C): ${slip.paidFromAccount.bankName} (${slip.paidFromAccount.maskedAccountNumber || '****'}) | IFSC: ${slip.paidFromAccount.ifscCode || 'N/A'}`);
        }
        doc.moveDown(1);

        doc.font('Helvetica-Bold').fontSize(11).text('Attendance Summary');
        doc.moveTo(48, doc.y + 4).lineTo(547, doc.y + 4).strokeColor('#CBD5E1').stroke();
        doc.moveDown(0.6);

        doc.font('Helvetica').fontSize(10);
        doc.text(`Working Days: ${slip.totalWorkingDays ?? 0}   |   Present: ${slip.presentDays ?? 0}   |   Half Days: ${slip.halfDays ?? 0}   |   Leave: ${slip.leaveDays ?? 0}   |   Absent: ${slip.absentDays ?? 0}`);
        doc.moveDown(1);

        doc.font('Helvetica-Bold').fontSize(11).text('Earnings vs. Deductions Breakdown');
        doc.moveTo(48, doc.y + 4).lineTo(547, doc.y + 4).strokeColor('#CBD5E1').stroke();
        doc.moveDown(0.6);

        const topY = doc.y;
        doc.font('Helvetica-Bold').fontSize(10).text('EARNINGS', 48, topY);
        doc.text('DEDUCTIONS', 310, topY);
        doc.moveDown(0.4);

        const rowStartY = doc.y;
        doc.font('Helvetica').fontSize(9.5);
        doc.text(`Basic / Base Salary: Rs. ${Number(slip.basicSalary || slip.grossSalary || 0).toFixed(2)}`, 48, rowStartY);
        doc.text(`Gross Earnings: Rs. ${Number(slip.grossSalary || 0).toFixed(2)}`, 48, rowStartY + 16);

        const dedLines = [
            `Absent Deduction: Rs. ${Number(slip.absentDeduction || 0).toFixed(2)}`,
            `Unpaid Leave Deduction: Rs. ${Number(slip.unpaidLeaveDeduction || 0).toFixed(2)}`,
            `Provident Fund (PF): Rs. ${Number(slip.pfDeduction || 0).toFixed(2)}`,
            `ESI: Rs. ${Number(slip.esiDeduction || 0).toFixed(2)}`,
            `Professional Tax (PT): Rs. ${Number(slip.professionalTax || 0).toFixed(2)}`,
            `TDS: Rs. ${Number(slip.tdsDeduction || 0).toFixed(2)}`,
            `Other Deductions: Rs. ${Number(slip.otherDeductions || 0).toFixed(2)}`,
        ];
        dedLines.forEach((line, idx) => {
            doc.text(line, 310, rowStartY + idx * 15);
        });

        doc.y = rowStartY + dedLines.length * 15 + 10;
        doc.moveTo(48, doc.y).lineTo(547, doc.y).strokeColor('#CBD5E1').stroke();
        doc.moveDown(0.6);

        doc.font('Helvetica-Bold').fontSize(10).fillColor('#DC2626')
            .text(`Total Deductions: Rs. ${Number(slip.totalDeductions || 0).toFixed(2)}`, 310);
        doc.moveDown(0.3);
        doc.font('Helvetica-Bold').fontSize(12).fillColor('#059669')
            .text(`Net Payable: Rs. ${Number(slip.netSalary || 0).toFixed(2)}`, 48);

        doc.moveDown(2);
        doc.fillColor('#64748B').font('Helvetica').fontSize(9).text('This is a computer-generated salary slip and does not require a physical signature.', { align: 'center' });
        doc.end();
    });

// ─── POST /api/salary/slip/:slipId/email ──────────────────────────────────────
const emailSalarySlip = async (req, res, next) => {
    try {
        const slip = await SalarySlip.findByPk(req.params.slipId, {
            include: [{
                model: Teacher,
                as: 'teacher',
                attributes: teacherFields,
                include: [{ model: User, as: 'account', attributes: accountFields }],
            }],
        });
        if (!slip) return error(res, 'Salary slip not found', 404);
        if (!canAccessTeacherSalary(req, slip.teacherId)) {
            return error(res, 'Forbidden: You can only email your own salary slip.', 403);
        }

        const acc = slip.teacher?.account;
        const teacherEmail = acc?.email;
        if (!teacherEmail) {
            return error(res, 'Teacher does not have a valid email address on file', 400);
        }

        const schoolCfg = await SchoolConfig.findOne({ attributes: ['schoolName'] });
        const pdfBuffer = await buildSalarySlipPdfBuffer(slip, schoolCfg?.schoolName || 'School ERP');
        const teacherName = `${acc.firstName || ''} ${acc.lastName || ''}`.trim() || 'Teacher';

        const teacher = slip.teacher || {};
        await sendSalarySlipEmail({
            teacherEmail,
            teacherName,
            teacherId: teacher.teacherId || '—',
            employeeNumber: teacher.employeeNumber || '—',
            designation: teacher.designation || 'Faculty',
            department: teacher.department || 'General',
            bankName: slip.bankName || teacher.bankName || '—',
            bankBranch: teacher.bankBranch || '—',
            accountNumber: slip.accountNumber || teacher.accountNumber || '—',
            ifscCode: slip.ifscCode || teacher.ifscCode || '—',
            paymentStatus: String(slip.paymentStatus || 'pending').toUpperCase(),
            paymentDate: slip.paymentDate || null,
            paidFromAccount: slip.paidFromAccount || null,
            totalWorkingDays: slip.totalWorkingDays ?? 0,
            presentDays: slip.presentDays ?? 0,
            halfDays: slip.halfDays ?? 0,
            leaveDays: slip.leaveDays ?? 0,
            absentDays: slip.absentDays ?? 0,
            absentDeduction: slip.absentDeduction ?? 0,
            unpaidLeaveDeduction: slip.unpaidLeaveDeduction ?? 0,
            pfDeduction: slip.pfDeduction ?? 0,
            esiDeduction: slip.esiDeduction ?? 0,
            professionalTax: slip.professionalTax ?? 0,
            tdsDeduction: slip.tdsDeduction ?? 0,
            otherDeductions: slip.otherDeductions ?? 0,
            month: slip.month,
            year: slip.year,
            netSalary: slip.netSalary,
            grossSalary: slip.grossSalary,
            totalDeductions: slip.totalDeductions,
            pdfBase64: pdfBuffer.toString('base64'),
        });

        // Also dispatch SMS alert (if enabled in SchoolConfig) via notification service
        const teacherPhone = slip.teacher?.phone || acc?.phone || null;
        if (teacherPhone) {
            await notifySalarySlip({
                teacherEmail: null,
                teacherPhone,
                teacherName,
                month: slip.month,
                year: slip.year,
                netSalary: slip.netSalary,
            });
        }

        return success(res, { queued: true, email: teacherEmail }, 'Salary slip email queued successfully');
    } catch (err) { next(err); }
};

const getStatutoryConfig = async (req, res, next) => {
    try {
        const config = await fetchStatutoryConfig();
        return success(res, config, 'Statutory deduction configuration fetched');
    } catch (err) { next(err); }
};

const updateStatutoryConfig = async (req, res, next) => {
    try {
        const config = await saveStatutoryConfig({ req, settings: req.body });
        return success(res, config, 'Statutory deduction configuration updated');
    } catch (err) { next(err); }
};

const exportNeftSheet = async (req, res, next) => {
    try {
        const { month, year } = req.query;
        const csv = await exportBankNeftCsv({ month, year });
        const fileName = `salary_neft_${year || 'all'}_${month ? String(month).padStart(2, '0') : 'all'}.csv`;
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
        return res.status(200).send(csv);
    } catch (err) { next(err); }
};

const bulkPaySalarySlips = async (req, res, next) => {
    try {
        const { slipIds, paymentDate, schoolAccountNumber, paymentRemarks } = req.body;
        const result = await bulkMarkSlipsPaid({
            req,
            slipIds,
            paymentDate,
            schoolAccountNumber,
            paymentRemarks,
        });
        return success(res, result, `Marked ${result.paidCount} salary slip(s) as Paid`);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

const getSalaryRevisions = async (req, res, next) => {
    try {
        const { teacherId } = req.query;
        if (!isPrivilegedSalaryUser(req)) {
            const userTeacherId = req.user?.teacherId || req.user?.teacherProfile?.id;
            if (!userTeacherId) {
                return error(res, 'Forbidden: Teacher profile not found for this account.', 403);
            }
            const revisions = await listSalaryRevisions({ teacherId: userTeacherId });
            return success(res, { revisions });
        }
        const revisions = await listSalaryRevisions({ teacherId: teacherId || null });
        return success(res, { revisions });
    } catch (err) { next(err); }
};

const addSalaryRevision = async (req, res, next) => {
    try {
        const {
            newBasicSalary,
            newAllowances,
            newFixedDeductions,
            effectiveMonth,
            effectiveYear,
            reason,
            remarks,
        } = req.body;

        const revision = await createSalaryRevision({
            req,
            teacherId: req.params.teacherId,
            newBasicSalary,
            newAllowances,
            newFixedDeductions,
            effectiveMonth,
            effectiveYear,
            reason,
            remarks,
        });
        return success(res, { revision }, 'Salary revision recorded. Previous slips remain unchanged.', 201);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export {
    calculateSalary, previewSalary, generateSalarySlip, getTeacherSalarySlips,
    getSalarySlip, updatePaymentStatus, bulkPaySalarySlips, listAllSalarySlips, emailSalarySlip,
    getStatutoryConfig, updateStatutoryConfig, exportNeftSheet,
    getSalaryRevisions, addSalaryRevision,
};
