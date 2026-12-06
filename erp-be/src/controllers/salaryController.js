'use strict';

import { Op } from 'sequelize';
import PDFDocument from 'pdfkit';
import db from '../models/index.js';
const { Teacher, SalarySlip, TeacherAttendance, User, SchoolConfig } = db;
import { success, error } from '../utils/apiResponse.js';
import { sendSalarySlipEmail } from '../services/email.service.js';
import { calculateSalary } from '../utils/salaryCalc.js';
import {
    previewTeacherSalary,
    generateTeacherSalarySlip,
    updateSlipPaymentStatus,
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
        const { status, paymentDate } = req.body;
        const slip = await updateSlipPaymentStatus({
            req,
            slipId: req.params.slipId,
            status,
            paymentDate,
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
        doc.text(`Name: ${teacherName}`);
        doc.text(`Employee No: ${teacher.employeeNumber || 'N/A'}    |    Designation: ${teacher.designation || 'Teacher'}`);
        doc.text(`Department: ${teacher.department || 'General'}    |    Payment Status: ${String(slip.paymentStatus || 'pending').toUpperCase()}`);
        doc.moveDown(1);

        doc.font('Helvetica-Bold').fontSize(11).text('Attendance & Earnings Summary');
        doc.moveTo(48, doc.y + 4).lineTo(547, doc.y + 4).strokeColor('#CBD5E1').stroke();
        doc.moveDown(0.6);

        doc.font('Helvetica').fontSize(10);
        doc.text(`Working Days: ${slip.totalWorkingDays ?? 0}   |   Present: ${slip.presentDays ?? 0}   |   Half Days: ${slip.halfDays ?? 0}   |   Leave: ${slip.leaveDays ?? 0}   |   Absent: ${slip.absentDays ?? 0}`);
        doc.moveDown(0.5);
        doc.text(`Basic / Gross Salary: Rs. ${Number(slip.grossSalary || 0).toFixed(2)}`);
        doc.text(`Absent Deduction: Rs. ${Number(slip.absentDeduction || 0).toFixed(2)}`);
        doc.text(`Unpaid Leave Deduction: Rs. ${Number(slip.unpaidLeaveDeduction || 0).toFixed(2)}`);
        doc.text(`Other Deductions: Rs. ${Number(slip.otherDeductions || 0).toFixed(2)}`);
        doc.text(`Total Deductions: Rs. ${Number(slip.totalDeductions || 0).toFixed(2)}`);
        doc.moveDown(0.5);
        doc.font('Helvetica-Bold').fontSize(12).fillColor('#059669').text(`Net Payable: Rs. ${Number(slip.netSalary || 0).toFixed(2)}`);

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

        await sendSalarySlipEmail({
            teacherEmail,
            teacherName,
            month: slip.month,
            year: slip.year,
            netSalary: slip.netSalary,
            grossSalary: slip.grossSalary,
            totalDeductions: slip.totalDeductions,
            pdfBase64: pdfBuffer.toString('base64'),
        });

        return success(res, { queued: true, email: teacherEmail }, 'Salary slip email queued successfully');
    } catch (err) { next(err); }
};

export {
    calculateSalary, previewSalary, generateSalarySlip, getTeacherSalarySlips,
    getSalarySlip, updatePaymentStatus, listAllSalarySlips, emailSalarySlip,
};
