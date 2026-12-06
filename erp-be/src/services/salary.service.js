'use strict';

import { Op } from 'sequelize';
import db from '../models/index.js';
import { calculateSalary } from '../utils/salaryCalc.js';
import { recordAuditLog } from './audit.service.js';

const { Teacher, SalarySlip, TeacherAttendance, User, sequelize } = db;

export const teacherFields = [
    'id', 'teacherId', 'employeeNumber', 'department', 'designation',
    'salaryType', 'fixedMonthlySalary', 'hourlyRate', 'dailyWorkingHours',
    'bankName', 'accountNumber', 'ifscCode',
];

export const accountFields = ['id', 'userId', 'firstName', 'lastName', 'email'];

const serviceError = (message, statusCode) => {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
};

/**
 * Preview attendance-adjusted salary calculation for a teacher in a given month/year.
 */
export const previewTeacherSalary = async ({ teacherId, month, year }) => {
    const teacher = await Teacher.findByPk(teacherId, {
        attributes: teacherFields,
        include: [{ model: User, as: 'account', attributes: accountFields }],
    });
    if (!teacher) throw serviceError('Teacher not found', 404);

    const start = `${year}-${String(month).padStart(2, '0')}-01`;
    const end = new Date(year, month, 0).toISOString().split('T')[0];

    const attendance = await TeacherAttendance.findAll({
        where: { teacherId, date: { [Op.between]: [start, end] } },
        order: [['date', 'ASC']],
    });

    const calculation = calculateSalary(teacher, attendance, month, year);
    return {
        teacher: { ...teacher.toJSON(), account: teacher.account },
        attendance,
        calculation,
    };
};

/**
 * Create or recalculate a salary slip inside a DB transaction and log the audit event.
 */
export const generateTeacherSalarySlip = async ({ req, teacherId, month, year, otherDeductions = 0, remarks = '' }) => {
    return sequelize.transaction(async (t) => {
        const teacher = await Teacher.findByPk(teacherId, {
            attributes: teacherFields,
            include: [{ model: User, as: 'account', attributes: accountFields }],
            transaction: t,
        });
        if (!teacher) throw serviceError('Teacher not found', 404);

        const start = `${year}-${String(month).padStart(2, '0')}-01`;
        const end = new Date(year, month, 0).toISOString().split('T')[0];

        const attendance = await TeacherAttendance.findAll({
            where: { teacherId, date: { [Op.between]: [start, end] } },
            transaction: t,
        });

        const calc = calculateSalary(teacher, attendance, month, year);
        calc.otherDeductions = parseFloat(otherDeductions || 0);
        calc.totalDeductions = parseFloat((calc.absentDeduction + calc.unpaidLeaveDeduction + calc.otherDeductions).toFixed(2));
        calc.netSalary = parseFloat(Math.max(0, calc.grossSalary - calc.totalDeductions).toFixed(2));
        calc.remarks = remarks;

        const [slip, created] = await SalarySlip.upsert(
            { teacherId, ...calc },
            { returning: true, transaction: t }
        );

        const slipId = slip.id ?? slip[0]?.id;
        const full = await SalarySlip.findByPk(slipId, {
            include: [{
                model: Teacher,
                as: 'teacher',
                attributes: teacherFields,
                include: [{ model: User, as: 'account', attributes: accountFields }],
            }],
            transaction: t,
        });

        await recordAuditLog(req, {
            action: created ? 'SALARY_SLIP_GENERATED' : 'SALARY_SLIP_RECALCULATED',
            resource: 'salary_slip',
            resourceId: slipId,
            metadata: { teacherId, month, year, netSalary: calc.netSalary },
            transaction: t,
        });

        return { slip: full, created };
    });
};

/**
 * Update salary slip payment status inside a DB transaction and log the audit event.
 */
export const updateSlipPaymentStatus = async ({ req, slipId, status, paymentDate }) => {
    return sequelize.transaction(async (t) => {
        const slip = await SalarySlip.findByPk(slipId, { transaction: t });
        if (!slip) throw serviceError('Slip not found', 404);

        await slip.update(
            {
                paymentStatus: status,
                paymentDate: paymentDate || new Date(),
                paidBy: req.user?.id,
            },
            { transaction: t }
        );

        await recordAuditLog(req, {
            action: 'SALARY_PAYMENT_STATUS_UPDATED',
            resource: 'salary_slip',
            resourceId: slip.id,
            metadata: { status, teacherId: slip.teacherId, month: slip.month, year: slip.year },
            transaction: t,
        });

        return slip;
    });
};
