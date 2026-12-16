'use strict';

import { Op } from 'sequelize';
import { z } from 'zod';
import db from '../models/index.js';
import { calculateSalary } from '../utils/salaryCalc.js';
import { recordAuditLog } from './audit.service.js';

const { Teacher, SalarySlip, SalaryRevision, TeacherAttendance, User, SchoolConfig, sequelize } = db;

export const DEFAULT_STATUTORY_CONFIG = {
    pfEnabled: false,
    pfPercent: 12,
    pfWageCap: 15000,
    esiEnabled: false,
    esiPercent: 0.75,
    esiGrossCeiling: 21000,
    ptEnabled: false,
    ptAmount: 200,
    ptMinGross: 15000,
    tdsEnabled: false,
    tdsPercent: 0,
};

export const statutoryConfigSchema = z.object({
    pfEnabled: z.boolean().default(false),
    pfPercent: z.coerce.number().min(0).max(50).default(12),
    pfWageCap: z.coerce.number().min(0).max(500000).default(15000),
    esiEnabled: z.boolean().default(false),
    esiPercent: z.coerce.number().min(0).max(20).default(0.75),
    esiGrossCeiling: z.coerce.number().min(0).max(500000).default(21000),
    ptEnabled: z.boolean().default(false),
    ptAmount: z.coerce.number().min(0).max(10000).default(200),
    ptMinGross: z.coerce.number().min(0).max(500000).default(15000),
    tdsEnabled: z.boolean().default(false),
    tdsPercent: z.coerce.number().min(0).max(50).default(0),
});

export const getStatutoryConfig = async (transaction = null) => {
    const cfg = await SchoolConfig.findOne({ attributes: ['statutoryDeductions'], transaction });
    return {
        ...DEFAULT_STATUTORY_CONFIG,
        ...(cfg?.statutoryDeductions || {}),
    };
};

export const updateStatutoryConfig = async ({ req, settings }) => {
    const parsed = statutoryConfigSchema.parse(settings);
    let cfg = await SchoolConfig.findOne();
    if (!cfg) {
        cfg = await SchoolConfig.create({ schoolName: 'School ERP', statutoryDeductions: parsed });
    } else {
        await cfg.update({ statutoryDeductions: parsed });
    }
    await recordAuditLog({
        actorUserId: req?.user?.id,
        action: 'SALARY_STATUTORY_CONFIG_UPDATED',
        entityType: 'SchoolConfig',
        entityId: cfg.id,
        summary: parsed,
        req,
    });
    return cfg.statutoryDeductions;
};

export const computeStatutoryDeductions = (grossSalary, cfg = DEFAULT_STATUTORY_CONFIG) => {
    const gross = Math.max(0, Number(grossSalary || 0));
    const round2 = (n) => parseFloat(Number(n || 0).toFixed(2));

    const pfDeduction = cfg.pfEnabled
        ? round2(Math.min(gross, Number(cfg.pfWageCap || 15000)) * (Number(cfg.pfPercent || 0) / 100))
        : 0;
    const esiDeduction =
        cfg.esiEnabled && gross > 0 && gross <= Number(cfg.esiGrossCeiling || 21000)
            ? round2(gross * (Number(cfg.esiPercent || 0) / 100))
            : 0;
    const professionalTax =
        cfg.ptEnabled && gross >= Number(cfg.ptMinGross || 0)
            ? round2(Number(cfg.ptAmount || 0))
            : 0;
    const tdsDeduction = cfg.tdsEnabled
        ? round2(gross * (Number(cfg.tdsPercent || 0) / 100))
        : 0;

    return {
        pfDeduction,
        esiDeduction,
        professionalTax,
        tdsDeduction,
        statutoryTotal: round2(pfDeduction + esiDeduction + professionalTax + tdsDeduction),
        statutoryBreakdown: {
            pf: { enabled: Boolean(cfg.pfEnabled), percent: Number(cfg.pfPercent || 0), amount: pfDeduction },
            esi: { enabled: Boolean(cfg.esiEnabled), percent: Number(cfg.esiPercent || 0), amount: esiDeduction },
            professionalTax: { enabled: Boolean(cfg.ptEnabled), amount: professionalTax },
            tds: { enabled: Boolean(cfg.tdsEnabled), percent: Number(cfg.tdsPercent || 0), amount: tdsDeduction },
        },
    };
};

const escapeCsvCell = (val) => {
    const str = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
};

export const teacherFields = [
    'id', 'teacherId', 'employeeNumber', 'department', 'designation', 'employmentType',
    'salaryType', 'fixedMonthlySalary', 'hourlyRate', 'dailyWorkingHours',
    'bankName', 'accountHolderName', 'accountNumber', 'ifscCode', 'bankBranch',
];

export const accountFields = ['id', 'userId', 'firstName', 'lastName', 'email'];

const serviceError = (message, statusCode) => {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
};

const toEffectiveKey = (year, month) => Number(year) * 100 + Number(month);

/**
 * Resolves the effective salary structure for a teacher in a target month/year
 * based on chronological SalaryRevision records (never mutates past salary slips).
 */
const resolveEffectiveCompensation = async (teacher, month, year, transaction = null) => {
    const targetKey = toEffectiveKey(year, month);
    const activeRevision = await SalaryRevision.findOne({
        where: {
            teacherId: teacher.id,
            effectiveKey: { [Op.lte]: targetKey },
        },
        order: [
            ['effectiveKey', 'DESC'],
            ['createdAt', 'DESC'],
        ],
        transaction,
    });

    if (!activeRevision) {
        return {
            effectiveTeacher: teacher,
            allowances: 0,
            fixedDeductions: 0,
            revisionApplied: null,
        };
    }

    const baseJson = typeof teacher.toJSON === 'function' ? teacher.toJSON() : { ...teacher };
    const revisedBase = Number(activeRevision.newBasicSalary || 0);
    const effectiveTeacher = {
        ...baseJson,
        salaryType: activeRevision.salaryType || baseJson.salaryType,
        ...(activeRevision.salaryType === 'hourly'
            ? { hourlyRate: revisedBase }
            : { fixedMonthlySalary: revisedBase }),
    };

    return {
        effectiveTeacher,
        allowances: Number(activeRevision.newAllowances || 0),
        fixedDeductions: Number(activeRevision.newFixedDeductions || 0),
        revisionApplied: activeRevision,
    };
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

    const { effectiveTeacher, allowances, fixedDeductions } = await resolveEffectiveCompensation(teacher, month, year);
    const calculation = calculateSalary(effectiveTeacher, attendance, month, year);
    calculation.grossSalary = parseFloat((calculation.basicSalary + allowances).toFixed(2));
    calculation.totalAllowances = parseFloat(allowances.toFixed(2));

    const statutoryCfg = await getStatutoryConfig();
    const stat = computeStatutoryDeductions(calculation.grossSalary, statutoryCfg);
    calculation.pfDeduction = stat.pfDeduction;
    calculation.esiDeduction = stat.esiDeduction;
    calculation.tdsDeduction = stat.tdsDeduction;
    calculation.professionalTax = stat.professionalTax;
    calculation.statutoryBreakdown = stat.statutoryBreakdown;
    calculation.otherDeductions = parseFloat(fixedDeductions.toFixed(2));
    calculation.totalDeductions = parseFloat(
        (calculation.absentDeduction + calculation.unpaidLeaveDeduction + stat.statutoryTotal + fixedDeductions).toFixed(2)
    );
    calculation.netSalary = parseFloat(Math.max(0, calculation.grossSalary - calculation.totalDeductions).toFixed(2));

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

        const { effectiveTeacher, allowances, fixedDeductions } = await resolveEffectiveCompensation(teacher, month, year, t);
        const calc = calculateSalary(effectiveTeacher, attendance, month, year);
        calc.grossSalary = parseFloat((calc.basicSalary + allowances).toFixed(2));

        const statutoryCfg = await getStatutoryConfig(t);
        const stat = computeStatutoryDeductions(calc.grossSalary, statutoryCfg);
        calc.pfDeduction = stat.pfDeduction;
        calc.esiDeduction = stat.esiDeduction;
        calc.tdsDeduction = stat.tdsDeduction;
        calc.professionalTax = stat.professionalTax;
        calc.statutoryBreakdown = stat.statutoryBreakdown;
        calc.otherDeductions = parseFloat((Number(otherDeductions || 0) + fixedDeductions).toFixed(2));
        calc.totalDeductions = parseFloat(
            (calc.absentDeduction + calc.unpaidLeaveDeduction + stat.statutoryTotal + calc.otherDeductions).toFixed(2)
        );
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

        await recordAuditLog({
            actorUserId: req?.user?.id,
            action: created ? 'SALARY_SLIP_GENERATED' : 'SALARY_SLIP_RECALCULATED',
            entityType: 'SalarySlip',
            entityId: slipId,
            summary: { teacherId, month, year, netSalary: calc.netSalary },
            req,
            transaction: t,
        });

        return { slip: full, created };
    });
};

const maskBankAccountNumber = (acct) => {
    const clean = String(acct || '').trim();
    if (!clean) return '****';
    if (clean.length <= 4) return `****${clean}`;
    return `${'*'.repeat(Math.min(clean.length - 4, 8))}${clean.slice(-4)}`;
};

const resolveVerifiedSchoolBankAccount = async (schoolAccountNumber, transaction) => {
    const cfg = await SchoolConfig.findOne({ attributes: ['bankDetails'], transaction });
    const configuredAccounts = Array.isArray(cfg?.bankDetails?.accounts)
        ? cfg.bankDetails.accounts
        : [];

    if (configuredAccounts.length === 0) return null;

    if (!schoolAccountNumber) {
        throw serviceError('Please select a school bank account for salary payout.', 400);
    }

    const matched = configuredAccounts.find(
        (a) => String(a.accountNumber || '').trim() === String(schoolAccountNumber).trim()
    );
    if (!matched) {
        throw serviceError('Selected school bank account is invalid or not configured.', 400);
    }

    return {
        bankName: matched.bankName,
        accountHolderName: matched.accountHolderName,
        maskedAccountNumber: maskBankAccountNumber(matched.accountNumber),
        ifscCode: matched.ifscCode,
        branchName: matched.branchName || '',
    };
};

/**
 * Update salary slip payment status inside a DB transaction and log the audit event.
 * Verifies selected school bank account against SchoolConfig.bankDetails.accounts server-side.
 */
export const updateSlipPaymentStatus = async ({
    req,
    slipId,
    status,
    paymentDate,
    schoolAccountNumber = null,
    paymentRemarks = null,
}) => {
    return sequelize.transaction(async (t) => {
        const slip = await SalarySlip.findByPk(slipId, { transaction: t });
        if (!slip) throw serviceError('Slip not found', 404);

        if (status === 'paid' && slip.paymentStatus === 'paid') {
            throw serviceError('This salary slip is already marked as Paid.', 409);
        }

        let paidFromAccount = slip.paidFromAccount || null;

        if (status === 'paid') {
            paidFromAccount = (await resolveVerifiedSchoolBankAccount(schoolAccountNumber, t)) ?? paidFromAccount;
        }

        const effectiveDate = paymentDate || new Date();

        await slip.update(
            {
                paymentStatus: status,
                paymentDate: effectiveDate,
                paidBy: req.user?.id,
                paidFromAccount,
                ...(paymentRemarks ? { remarks: paymentRemarks } : {}),
            },
            { transaction: t }
        );

        await recordAuditLog({
            actorUserId: req?.user?.id,
            action: 'SALARY_PAYMENT_STATUS_UPDATED',
            entityType: 'SalarySlip',
            entityId: slip.id,
            summary: {
                status,
                teacherId: slip.teacherId,
                month: slip.month,
                year: slip.year,
                netSalary: Number(slip.netSalary || 0),
                paymentDate: effectiveDate,
                paidFromBank: paidFromAccount?.bankName || null,
                paidFromHolder: paidFromAccount?.accountHolderName || null,
                paidFromMaskedAccount: paidFromAccount?.maskedAccountNumber || null,
            },
            req,
            transaction: t,
        });

        return slip;
    });
};

/**
 * Atomically mark multiple unpaid salary slips as paid from a verified school bank account.
 */
export const bulkMarkSlipsPaid = async ({
    req,
    slipIds,
    paymentDate,
    schoolAccountNumber = null,
    paymentRemarks = null,
}) => {
    const uniqueIds = [...new Set((slipIds || []).filter(Boolean))];
    if (uniqueIds.length === 0) {
        throw serviceError('Please select at least one salary slip to pay.', 400);
    }

    return sequelize.transaction(async (t) => {
        const slips = await SalarySlip.findAll({
            where: { id: { [Op.in]: uniqueIds } },
            transaction: t,
            lock: t.LOCK.UPDATE,
        });

        if (slips.length !== uniqueIds.length) {
            throw serviceError('One or more selected salary slips were not found.', 404);
        }

        const alreadyPaid = slips.filter((s) => s.paymentStatus === 'paid');
        if (alreadyPaid.length > 0) {
            throw serviceError(
                `${alreadyPaid.length} selected salary slip(s) are already marked as Paid.`,
                409
            );
        }

        const paidFromAccount = await resolveVerifiedSchoolBankAccount(schoolAccountNumber, t);
        const effectiveDate = paymentDate || new Date();

        await SalarySlip.update(
            {
                paymentStatus: 'paid',
                paymentDate: effectiveDate,
                paidBy: req.user?.id,
                paidFromAccount,
                ...(paymentRemarks ? { remarks: paymentRemarks } : {}),
            },
            {
                where: { id: { [Op.in]: uniqueIds } },
                transaction: t,
            }
        );

        const totalAmount = parseFloat(
            slips.reduce((sum, s) => sum + Number(s.netSalary || 0), 0).toFixed(2)
        );

        await recordAuditLog({
            actorUserId: req?.user?.id,
            action: 'SALARY_BULK_PAYMENT_DISBURSED',
            entityType: 'SalarySlip',
            entityId: uniqueIds[0],
            summary: {
                count: slips.length,
                slipIds: uniqueIds,
                totalAmount,
                paymentDate: effectiveDate,
                paidFromBank: paidFromAccount?.bankName || null,
                paidFromHolder: paidFromAccount?.accountHolderName || null,
                paidFromMaskedAccount: paidFromAccount?.maskedAccountNumber || null,
            },
            req,
            transaction: t,
        });

        return {
            paidCount: slips.length,
            totalAmount,
            paymentDate: effectiveDate,
            paidFromAccount,
            slipIds: uniqueIds,
        };
    });
};

/**
 * Generates a Bank NEFT / Bank Transfer CSV export for a given month and year.
 */
export const exportBankNeftCsv = async ({ month, year }) => {
    const where = {};
    if (month) where.month = parseInt(month, 10);
    if (year) where.year = parseInt(year, 10);

    const slips = await SalarySlip.findAll({
        where,
        include: [
            {
                model: Teacher,
                as: 'teacher',
                attributes: [...teacherFields, 'accountHolderName'],
                include: [{ model: User, as: 'account', attributes: accountFields }],
            },
        ],
        order: [['createdAt', 'DESC']],
    });

    const headers = [
        'Employee Number',
        'Employee Name',
        'Department',
        'Month/Year',
        'Bank Name',
        'Account Holder Name',
        'Account Number',
        'IFSC Code',
        'Gross Salary',
        'Total Deductions',
        'Net Payable (INR)',
        'Payment Status',
    ];

    const rows = slips.map((s) => {
        const t = s.teacher || {};
        const acc = t.account || {};
        const name = `${acc.firstName || ''} ${acc.lastName || ''}`.trim() || 'Teacher';
        return [
            t.employeeNumber || t.teacherId || '',
            name,
            t.department || 'General',
            `${String(s.month).padStart(2, '0')}/${s.year}`,
            s.bankName || t.bankName || '',
            t.accountHolderName || name,
            s.accountNumber || t.accountNumber || '',
            s.ifscCode || t.ifscCode || '',
            Number(s.grossSalary || 0).toFixed(2),
            Number(s.totalDeductions || 0).toFixed(2),
            Number(s.netSalary || 0).toFixed(2),
            String(s.paymentStatus || 'pending').toUpperCase(),
        ]
            .map(escapeCsvCell)
            .join(',');
    });

    return [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
};

/**
 * Lists salary revision history (optionally filtered by teacherId).
 */
export const listSalaryRevisions = async ({ teacherId = null } = {}) => {
    const where = {};
    if (teacherId) where.teacherId = teacherId;

    return SalaryRevision.findAll({
        where,
        include: [
            {
                model: Teacher,
                as: 'teacher',
                attributes: ['id', 'teacherId', 'employeeNumber', 'department', 'designation', 'employmentType', 'salaryType'],
                include: [{ model: User, as: 'account', attributes: accountFields }],
            },
            {
                model: User,
                as: 'reviser',
                attributes: ['id', 'firstName', 'lastName', 'email'],
            },
        ],
        order: [
            ['effectiveKey', 'DESC'],
            ['createdAt', 'DESC'],
        ],
    });
};

/**
 * Creates a salary revision / increment for a staff member without modifying already generated salary slips.
 */
export const createSalaryRevision = async ({
    req,
    teacherId,
    newBasicSalary,
    newAllowances = 0,
    newFixedDeductions = 0,
    effectiveMonth,
    effectiveYear,
    reason = 'Annual Increment',
    remarks = '',
}) => {
    const monthNum = parseInt(effectiveMonth, 10);
    const yearNum = parseInt(effectiveYear, 10);
    if (!Number.isInteger(monthNum) || monthNum < 1 || monthNum > 12) {
        throw serviceError('Effective month must be between 1 and 12.', 400);
    }
    if (!Number.isInteger(yearNum) || yearNum < 2000 || yearNum > 2100) {
        throw serviceError('Effective year must be valid.', 400);
    }

    const nextBasic = Number(newBasicSalary);
    const nextAllowances = Math.max(0, Number(newAllowances || 0));
    const nextFixedDeductions = Math.max(0, Number(newFixedDeductions || 0));
    if (!Number.isFinite(nextBasic) || nextBasic <= 0) {
        throw serviceError('New basic salary must be greater than 0.', 400);
    }

    return sequelize.transaction(async (t) => {
        const teacher = await Teacher.findByPk(teacherId, {
            attributes: teacherFields,
            include: [{ model: User, as: 'account', attributes: accountFields }],
            transaction: t,
            lock: t.LOCK.UPDATE,
        });
        if (!teacher) throw serviceError('Teacher not found', 404);

        const effectiveKey = toEffectiveKey(yearNum, monthNum);
        const priorRevision = await SalaryRevision.findOne({
            where: {
                teacherId,
                effectiveKey: { [Op.lte]: effectiveKey },
            },
            order: [
                ['effectiveKey', 'DESC'],
                ['createdAt', 'DESC'],
            ],
            transaction: t,
        });

        const currentBase =
            teacher.salaryType === 'hourly'
                ? Number(teacher.hourlyRate || 0)
                : Number(teacher.fixedMonthlySalary || 0);

        const previousBasicSalary = priorRevision
            ? Number(priorRevision.newBasicSalary || currentBase)
            : currentBase;

        const previousNetEstimate = priorRevision
            ? Number(priorRevision.newNetEstimate || previousBasicSalary)
            : currentBase;

        const statutoryCfg = await getStatutoryConfig(t);
        const newGross = parseFloat((nextBasic + nextAllowances).toFixed(2));
        const stat = computeStatutoryDeductions(newGross, statutoryCfg);
        const newNetEstimate = parseFloat(
            Math.max(0, newGross - stat.statutoryTotal - nextFixedDeductions).toFixed(2)
        );

        const revision = await SalaryRevision.create(
            {
                teacherId,
                effectiveMonth: monthNum,
                effectiveYear: yearNum,
                effectiveKey,
                salaryType: teacher.salaryType || 'fixed_monthly',
                previousBasicSalary: parseFloat(previousBasicSalary.toFixed(2)),
                newBasicSalary: parseFloat(nextBasic.toFixed(2)),
                newAllowances: parseFloat(nextAllowances.toFixed(2)),
                newFixedDeductions: parseFloat(nextFixedDeductions.toFixed(2)),
                previousNetEstimate: parseFloat(previousNetEstimate.toFixed(2)),
                newNetEstimate,
                reason: String(reason || 'Annual Increment').trim().slice(0, 120),
                remarks: remarks ? String(remarks).trim() : null,
                revisedBy: req?.user?.id || null,
            },
            { transaction: t }
        );

        const now = new Date();
        const currentKey = toEffectiveKey(now.getFullYear(), now.getMonth() + 1);
        if (effectiveKey <= currentKey) {
            if (teacher.salaryType === 'hourly') {
                await teacher.update({ hourlyRate: parseFloat(nextBasic.toFixed(2)) }, { transaction: t });
            } else {
                await teacher.update({ fixedMonthlySalary: parseFloat(nextBasic.toFixed(2)) }, { transaction: t });
            }
        }

        await recordAuditLog({
            actorUserId: req?.user?.id,
            action: 'SALARY_REVISION_CREATED',
            entityType: 'SalaryRevision',
            entityId: revision.id,
            summary: {
                teacherId,
                employmentType: teacher.employmentType,
                effectiveMonth: monthNum,
                effectiveYear: yearNum,
                previousBasicSalary: parseFloat(previousBasicSalary.toFixed(2)),
                newBasicSalary: parseFloat(nextBasic.toFixed(2)),
                newAllowances: parseFloat(nextAllowances.toFixed(2)),
                newFixedDeductions: parseFloat(nextFixedDeductions.toFixed(2)),
                reason: revision.reason,
            },
            req,
            transaction: t,
        });

        return revision;
    });
};
