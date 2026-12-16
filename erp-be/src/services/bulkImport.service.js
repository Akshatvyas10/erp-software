'use strict';

import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import { z } from 'zod';
import db from '../models/index.js';
import { recordAuditLog } from './audit.service.js';

const {
    sequelize,
    User,
    Role,
    Student,
    Teacher,
    Classroom,
    ClassroomStudent,
    StudentInvoice,
    StudentInvoiceItem,
    StudentInvoiceInstallment,
} = db;

const serviceError = (message, statusCode = 400) => {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
};

const escapeCsvCell = (val) => {
    const str = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
};

export const toCsvString = (headers, rows) => {
    const headLine = headers.map(escapeCsvCell).join(',');
    const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(','));
    return [headLine, ...bodyLines].join('\n');
};

/**
 * RFC-4180 CSV parser supporting quoted fields, embedded commas, and CRLF/LF newlines.
 */
export const parseCsvText = (csvText) => {
    const clean = String(csvText || '').replace(/^\uFEFF/, '').trim();
    if (!clean) return { headers: [], rows: [] };

    const records = [];
    let currentRow = [];
    let currentCell = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i += 1) {
        const ch = clean[i];
        const next = clean[i + 1];

        if (inQuotes) {
            if (ch === '"' && next === '"') {
                currentCell += '"';
                i += 1;
            } else if (ch === '"') {
                inQuotes = false;
            } else {
                currentCell += ch;
            }
        } else if (ch === '"') {
            inQuotes = true;
        } else if (ch === ',') {
            currentRow.push(currentCell.trim());
            currentCell = '';
        } else if (ch === '\r' && next === '\n') {
            currentRow.push(currentCell.trim());
            if (currentRow.some((c) => c !== '')) records.push(currentRow);
            currentRow = [];
            currentCell = '';
            i += 1;
        } else if (ch === '\n' || ch === '\r') {
            currentRow.push(currentCell.trim());
            if (currentRow.some((c) => c !== '')) records.push(currentRow);
            currentRow = [];
            currentCell = '';
        } else {
            currentCell += ch;
        }
    }

    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c !== '')) records.push(currentRow);

    if (records.length === 0) return { headers: [], rows: [] };

    const headers = records[0].map((h) => h.trim());
    const rows = records.slice(1).map((cols, idx) => {
        const obj = { __rowNumber: idx + 2 };
        headers.forEach((h, cIdx) => {
            obj[h] = cols[cIdx] ?? '';
        });
        return obj;
    });

    return { headers, rows };
};

export const IMPORT_TEMPLATES = {
    students: {
        headers: [
            'firstName',
            'lastName',
            'email',
            'admissionNumber',
            'gender',
            'dateOfBirth',
            'guardianName',
            'guardianPhone',
            'classroomCode',
            'rollNumber',
            'quota',
            'password',
        ],
        sampleRow: [
            'Aarav',
            'Sharma',
            'aarav.sharma@school.edu',
            'ADM-2026-0101',
            'Male',
            '2015-05-14',
            'Rajesh Sharma',
            '9876543210',
            'CLS-5A',
            '12',
            'GENERAL',
            'Welcome@123',
        ],
    },
    teachers: {
        headers: [
            'firstName',
            'lastName',
            'email',
            'employeeNumber',
            'department',
            'designation',
            'employmentType',
            'salaryType',
            'fixedMonthlySalary',
            'hourlyRate',
            'phone',
            'password',
        ],
        sampleRow: [
            'Priya',
            'Verma',
            'priya.verma@school.edu',
            'EMP-2026-011',
            'Mathematics',
            'SUBJECT_TEACHER',
            'full_time',
            'fixed_monthly',
            '45000',
            '0',
            '9876501234',
            'Welcome@123',
        ],
    },
    opening_fees: {
        headers: ['admissionNumber', 'title', 'amount', 'dueDate', 'paidAmount', 'remarks'],
        sampleRow: ['ADM-2026-0101', 'Opening Fee Balance 2026-27', '15000', '2026-05-10', '0', 'Carried forward'],
    },
};

const studentRowSchema = z.object({
    firstName: z.string().min(1, 'firstName is required').max(100),
    lastName: z.string().min(1, 'lastName is required').max(100),
    email: z.string().email('Valid email is required').max(255),
    admissionNumber: z.string().min(1, 'admissionNumber is required').max(50),
    gender: z.enum(['Male', 'Female', 'Other']).optional().default('Other'),
    dateOfBirth: z.string().optional().default('2012-01-01'),
    guardianName: z.string().max(150).optional().default('Parent / Guardian'),
    guardianPhone: z.string().max(20).optional().default(''),
    classroomCode: z.string().max(50).optional().default(''),
    rollNumber: z.string().max(20).optional().default(''),
    quota: z.enum(['GENERAL', 'RTE', 'STAFF', 'MANAGEMENT', 'EWS', 'OTHER']).optional().default('GENERAL'),
    password: z.string().min(6).max(100).optional(),
});

const teacherRowSchema = z.object({
    firstName: z.string().min(1, 'firstName is required').max(100),
    lastName: z.string().min(1, 'lastName is required').max(100),
    email: z.string().email('Valid email is required').max(255),
    employeeNumber: z.string().min(1, 'employeeNumber is required').max(50),
    department: z.string().max(100).optional().default('General'),
    designation: z
        .enum(['CLASS_TEACHER', 'SUBJECT_TEACHER', 'HEAD_OF_DEPARTMENT', 'ASSISTANT_TEACHER', 'VISITING_FACULTY'])
        .optional()
        .default('SUBJECT_TEACHER'),
    employmentType: z
        .enum(['part_time', 'full_time', 'double_shift', 'casual', 'hourly'])
        .optional()
        .default('full_time'),
    salaryType: z.enum(['fixed_monthly', 'hourly']).optional().default('fixed_monthly'),
    fixedMonthlySalary: z.coerce.number().min(0).optional().default(0),
    hourlyRate: z.coerce.number().min(0).optional().default(0),
    phone: z.string().max(20).optional().default(''),
    password: z.string().min(6).max(100).optional(),
});

const openingFeeRowSchema = z.object({
    admissionNumber: z.string().min(1, 'admissionNumber is required').max(50),
    title: z.string().min(1, 'title is required').max(200),
    amount: z.coerce.number().positive('amount must be > 0'),
    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dueDate must be YYYY-MM-DD'),
    paidAmount: z.coerce.number().min(0).optional().default(0),
    remarks: z.string().max(300).optional().default(''),
});

const nextSequenceValue = async (seqName, transaction) => {
    const [res] = await sequelize.query(`SELECT nextval('${seqName}') AS seq`, { transaction });
    return res[0].seq;
};

export const getImportTemplateCsv = (importType) => {
    const tpl = IMPORT_TEMPLATES[importType];
    if (!tpl) throw serviceError('Invalid import type', 400);
    return toCsvString(tpl.headers, [tpl.sampleRow]);
};

export const executeBulkImport = async ({ req, importType, csvText, dryRun = true, academicYearId = null }) => {
    if (!IMPORT_TEMPLATES[importType]) {
        throw serviceError('Unsupported import type. Use students, teachers, or opening_fees.', 400);
    }

    const { rows } = parseCsvText(csvText);
    if (rows.length === 0) {
        throw serviceError('CSV file has no data rows.', 400);
    }
    if (rows.length > 500) {
        throw serviceError('Maximum 500 rows allowed per bulk import batch.', 400);
    }

    const errors = [];
    const validRows = [];

    if (importType === 'students') {
        const seenEmails = new Set();
        const seenAdm = new Set();
        const existingUsers = await User.findAll({ attributes: ['email'], raw: true });
        const existingStudents = await Student.findAll({ attributes: ['admissionNumber'], raw: true });
        const dbEmails = new Set(existingUsers.map((u) => String(u.email || '').toLowerCase()));
        const dbAdm = new Set(existingStudents.map((s) => String(s.admissionNumber || '').toLowerCase()));
        const classrooms = await Classroom.findAll({
            where: academicYearId ? { academicYearId } : {},
            attributes: ['id', 'code', 'name'],
            raw: true,
        });
        const classroomByCode = new Map(
            classrooms.map((c) => [String(c.code || c.name || '').trim().toLowerCase(), c.id])
        );

        for (const raw of rows) {
            const parsed = studentRowSchema.safeParse({
                ...raw,
                password: raw.password || undefined,
                gender: raw.gender || undefined,
                quota: raw.quota || undefined,
            });
            if (!parsed.success) {
                errors.push({
                    row: raw.__rowNumber,
                    identifier: raw.admissionNumber || raw.email || `Row ${raw.__rowNumber}`,
                    message: parsed.error.issues.map((i) => i.message).join('; '),
                });
                continue;
            }
            const d = parsed.data;
            const emailKey = d.email.toLowerCase();
            const admKey = d.admissionNumber.toLowerCase();
            if (dbEmails.has(emailKey) || seenEmails.has(emailKey)) {
                errors.push({ row: raw.__rowNumber, identifier: d.email, message: 'Duplicate email address' });
                continue;
            }
            if (dbAdm.has(admKey) || seenAdm.has(admKey)) {
                errors.push({ row: raw.__rowNumber, identifier: d.admissionNumber, message: 'Duplicate admission number' });
                continue;
            }
            let classroomId = null;
            if (d.classroomCode) {
                classroomId = classroomByCode.get(d.classroomCode.trim().toLowerCase()) || null;
                if (!classroomId) {
                    errors.push({
                        row: raw.__rowNumber,
                        identifier: d.admissionNumber,
                        message: `Classroom "${d.classroomCode}" not found in active session`,
                    });
                    continue;
                }
            }
            seenEmails.add(emailKey);
            seenAdm.add(admKey);
            validRows.push({ ...d, email: emailKey, classroomId });
        }
    } else if (importType === 'teachers') {
        const seenEmails = new Set();
        const seenEmp = new Set();
        const existingUsers = await User.findAll({ attributes: ['email'], raw: true });
        const existingTeachers = await Teacher.findAll({ attributes: ['employeeNumber'], raw: true });
        const dbEmails = new Set(existingUsers.map((u) => String(u.email || '').toLowerCase()));
        const dbEmp = new Set(existingTeachers.map((t) => String(t.employeeNumber || '').toLowerCase()));

        for (const raw of rows) {
            const parsed = teacherRowSchema.safeParse({
                ...raw,
                password: raw.password || undefined,
                designation: raw.designation || undefined,
                employmentType: raw.employmentType || undefined,
                salaryType: raw.salaryType || undefined,
            });
            if (!parsed.success) {
                errors.push({
                    row: raw.__rowNumber,
                    identifier: raw.employeeNumber || raw.email || `Row ${raw.__rowNumber}`,
                    message: parsed.error.issues.map((i) => i.message).join('; '),
                });
                continue;
            }
            const d = parsed.data;
            const emailKey = d.email.toLowerCase();
            const empKey = d.employeeNumber.toLowerCase();
            if (dbEmails.has(emailKey) || seenEmails.has(emailKey)) {
                errors.push({ row: raw.__rowNumber, identifier: d.email, message: 'Duplicate email address' });
                continue;
            }
            if (dbEmp.has(empKey) || seenEmp.has(empKey)) {
                errors.push({ row: raw.__rowNumber, identifier: d.employeeNumber, message: 'Duplicate employee number' });
                continue;
            }
            seenEmails.add(emailKey);
            seenEmp.add(empKey);
            validRows.push({ ...d, email: emailKey });
        }
    } else if (importType === 'opening_fees') {
        if (!academicYearId) {
            throw serviceError('Active academicYearId is required for opening fee balance import.', 400);
        }
        const students = await Student.findAll({ attributes: ['id', 'admissionNumber'], raw: true });
        const studentByAdm = new Map(
            students.map((s) => [String(s.admissionNumber || '').trim().toLowerCase(), s.id])
        );

        for (const raw of rows) {
            const parsed = openingFeeRowSchema.safeParse(raw);
            if (!parsed.success) {
                errors.push({
                    row: raw.__rowNumber,
                    identifier: raw.admissionNumber || `Row ${raw.__rowNumber}`,
                    message: parsed.error.issues.map((i) => i.message).join('; '),
                });
                continue;
            }
            const d = parsed.data;
            if (d.paidAmount > d.amount) {
                errors.push({
                    row: raw.__rowNumber,
                    identifier: d.admissionNumber,
                    message: 'paidAmount cannot exceed amount',
                });
                continue;
            }
            const studentId = studentByAdm.get(d.admissionNumber.trim().toLowerCase());
            if (!studentId) {
                errors.push({
                    row: raw.__rowNumber,
                    identifier: d.admissionNumber,
                    message: `Student "${d.admissionNumber}" not found`,
                });
                continue;
            }
            validRows.push({ ...d, studentId });
        }
    }

    const errorCsv =
        errors.length > 0
            ? toCsvString(
                  ['Row Number', 'Identifier', 'Error Message'],
                  errors.map((e) => [e.row, e.identifier, e.message])
              )
            : '';

    if (dryRun) {
        return {
            dryRun: true,
            importType,
            totalRows: rows.length,
            validCount: validRows.length,
            errorCount: errors.length,
            importedCount: 0,
            errors,
            errorCsv,
        };
    }

    if (validRows.length === 0) {
        throw serviceError('No valid rows found to import. Fix validation errors first.', 400);
    }

    const importedCount = await sequelize.transaction(async (t) => {
        if (importType === 'students') {
            const studentRole = await Role.findOne({ where: { name: 'student' }, transaction: t });
            if (!studentRole) throw serviceError('Student role not configured in DB.', 500);

            for (const row of validRows) {
                const seqUser = await nextSequenceValue('erp_user_id_seq', t);
                const seqStu = await nextSequenceValue('erp_student_id_seq', t);
                const hashedPassword = await bcrypt.hash(row.password || 'Welcome@123', 12);
                const user = await User.create(
                    {
                        userId: `ERP-${String(seqUser).padStart(5, '0')}`,
                        email: row.email,
                        password: hashedPassword,
                        firstName: row.firstName,
                        lastName: row.lastName,
                        gender: row.gender,
                        dob: row.dateOfBirth,
                        phone: row.guardianPhone || null,
                        isActive: true,
                        emailVerified: true,
                    },
                    { transaction: t }
                );
                await user.addRole(studentRole, { transaction: t });

                const student = await Student.create(
                    {
                        userId: user.id,
                        studentId: `STU-${String(seqStu).padStart(5, '0')}`,
                        admissionNumber: row.admissionNumber,
                        dateOfBirth: row.dateOfBirth,
                        gender: row.gender,
                        guardianName: row.guardianName,
                        guardianPhone: row.guardianPhone,
                        guardianEmail: row.email,
                        quota: row.quota,
                    },
                    { transaction: t }
                );

                if (row.classroomId) {
                    await ClassroomStudent.create(
                        {
                            classroomId: row.classroomId,
                            studentId: student.id,
                            rollNumber: row.rollNumber || null,
                        },
                        { transaction: t }
                    );
                }
            }
        } else if (importType === 'teachers') {
            const teacherRole = await Role.findOne({ where: { name: 'teacher' }, transaction: t });
            if (!teacherRole) throw serviceError('Teacher role not configured in DB.', 500);

            for (const row of validRows) {
                const seqUser = await nextSequenceValue('erp_user_id_seq', t);
                const hashedPassword = await bcrypt.hash(row.password || 'Welcome@123', 12);
                const user = await User.create(
                    {
                        userId: `ERP-${String(seqUser).padStart(5, '0')}`,
                        email: row.email,
                        password: hashedPassword,
                        firstName: row.firstName,
                        lastName: row.lastName,
                        phone: row.phone || null,
                        isActive: true,
                        emailVerified: true,
                    },
                    { transaction: t }
                );
                await user.addRole(teacherRole, { transaction: t });

                await Teacher.create(
                    {
                        userId: user.id,
                        teacherId: `TCH-${String(seqUser).padStart(5, '0')}`,
                        employeeNumber: row.employeeNumber,
                        department: row.department,
                        designation: row.designation,
                        employmentType: row.employmentType,
                        salaryType: row.salaryType,
                        fixedMonthlySalary: row.fixedMonthlySalary,
                        hourlyRate: row.hourlyRate,
                        phone: row.phone || null,
                    },
                    { transaction: t }
                );
            }
        } else if (importType === 'opening_fees') {
            for (const row of validRows) {
                const seqInv = await nextSequenceValue('student_invoice_seq', t);
                const invoiceNumber = `INV-OP-${String(seqInv).padStart(5, '0')}`;
                const status =
                    row.paidAmount >= row.amount
                        ? 'PAID'
                        : row.paidAmount > 0
                        ? 'PARTIALLY_PAID'
                        : 'ISSUED';

                const invoice = await StudentInvoice.create(
                    {
                        invoiceNumber,
                        studentId: row.studentId,
                        academicYearId,
                        title: row.title,
                        dueDate: row.dueDate,
                        subtotalAmount: row.amount,
                        discountAmount: 0,
                        totalAmount: row.amount,
                        paidAmount: row.paidAmount,
                        status,
                        notes: row.remarks || 'Imported opening balance',
                        generatedBy: req?.user?.id || null,
                    },
                    { transaction: t }
                );

                await StudentInvoiceItem.create(
                    {
                        invoiceId: invoice.id,
                        name: row.title,
                        category: 'OPENING_BALANCE',
                        amount: row.amount,
                    },
                    { transaction: t }
                );

                await StudentInvoiceInstallment.create(
                    {
                        invoiceId: invoice.id,
                        installmentNumber: 1,
                        title: 'Opening Balance',
                        dueDate: row.dueDate,
                        amount: row.amount,
                        paidAmount: row.paidAmount,
                        status,
                    },
                    { transaction: t }
                );
            }
        }

        await recordAuditLog({
            actorUserId: req?.user?.id,
            action: 'BULK_IMPORT_EXECUTED',
            entityType: importType,
            academicYearId,
            summary: {
                importType,
                totalRows: rows.length,
                importedCount: validRows.length,
                skippedErrors: errors.length,
            },
            req,
            transaction: t,
        });

        return validRows.length;
    });

    return {
        dryRun: false,
        importType,
        totalRows: rows.length,
        validCount: validRows.length,
        errorCount: errors.length,
        importedCount,
        errors,
        errorCsv,
    };
};
