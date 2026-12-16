'use strict';

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import db from '../models/index.js';
import logger from '../utils/logger.js';
import {
    sendAdmissionSubmissionEmail,
    sendAdmissionApprovalEmail,
    sendAdmissionRejectionEmail,
} from './email.service.js';
import { notifyAdmissionStatus } from './notification.service.js';
import { recordAuditLog } from './audit.service.js';

const {
    sequelize,
    AdmissionForm,
    AdmissionApplication,
    Classroom,
    User,
    Student,
    Role,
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

const generateUserId = async (t) => {
    const [results] = await sequelize.query("SELECT nextval('erp_user_id_seq') as seq", { transaction: t });
    return `ERP-${String(results[0].seq).padStart(5, '0')}`;
};

const generateStudentId = async (t) => {
    const [results] = await sequelize.query("SELECT nextval('erp_student_id_seq') as seq", { transaction: t });
    return `STU-${String(results[0].seq).padStart(5, '0')}`;
};

export const generateAdmissionForm = async ({ classroomId, expiresAt, createdBy, customFields }) => {
    const classroom = await Classroom.findByPk(classroomId);
    if (!classroom) throw serviceError('Classroom not found', 404);

    const token = crypto.randomBytes(32).toString('hex');
    const form = await AdmissionForm.create({
        classroomId,
        token,
        expiresAt: expiresAt || null,
        createdBy,
        customFields,
    });

    return {
        formId: form.id,
        token: form.token,
        publicUrl: `${(process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '')}/public/admissions/${form.token}`,
    };
};

export const getPublicAdmissionForm = async ({ token }) => {
    const form = await AdmissionForm.findOne({
        where: { token, isActive: true },
        include: [{ model: Classroom, as: 'classroom', attributes: ['name', 'section', 'academicYear'] }],
    });

    if (!form) throw serviceError('Form not found or expired', 404);
    if (form.expiresAt && new Date() > new Date(form.expiresAt)) {
        throw serviceError('This form has expired', 400);
    }

    return {
        classroom: form.classroom,
        customFields: form.customFields,
    };
};

export const submitAdmissionApplication = async ({ token, validated }) => {
    const form = await AdmissionForm.findOne({ where: { token, isActive: true } });
    if (!form) throw serviceError('Form not found or expired', 404);
    if (form.expiresAt && new Date() > new Date(form.expiresAt)) {
        throw serviceError('This form has expired', 400);
    }

    const missingFields = [];
    for (const field of form.customFields) {
        if (field.required && !validated.customFieldResponses[field.name]) {
            missingFields.push(field.label);
        }
    }
    if (missingFields.length > 0) {
        throw serviceError(`Missing required custom fields: ${missingFields.join(', ')}`, 400);
    }

    const application = await AdmissionApplication.create({
        formId: form.id,
        ...validated,
    });

    setImmediate(async () => {
        try {
            await sendAdmissionSubmissionEmail(
                validated.parentEmail,
                `${validated.studentFirstName} ${validated.studentLastName}`,
                application.id
            );
            logger.info(`[Admission] Confirmation email dispatched to ${validated.parentEmail}`);
        } catch (mailErr) {
            logger.warn(`[Admission] Confirmation email failed for ${validated.parentEmail}: ${mailErr.message}`);
        }
    });

    return { applicationId: application.id };
};

export const listAdmissionApplications = async ({ status }) => {
    const where = {};
    if (status) where.status = status;

    return AdmissionApplication.findAll({
        where,
        include: [{
            model: AdmissionForm,
            as: 'form',
            include: [{ model: Classroom, as: 'classroom', attributes: ['name', 'section'] }],
        }],
        order: [['createdAt', 'DESC']],
    });
};

export const decideAdmissionApplication = async ({ id, validated, actionBy }) => {
    const t = await sequelize.transaction();
    try {
        const application = await AdmissionApplication.findByPk(id, {
            include: [{ model: AdmissionForm, as: 'form' }],
            transaction: t,
        });

        if (!application) {
            await t.rollback();
            throw serviceError('Application not found', 404);
        }
        if (application.status !== 'Pending') {
            await t.rollback();
            throw serviceError(`Application is already ${application.status}`, 400);
        }

        application.status = validated.status;
        application.rejectionReason = validated.rejectionReason || null;
        application.actionBy = actionBy;
        application.actionAt = new Date();

        const updatableFields = [
            'studentFirstName', 'studentLastName', 'dateOfBirth', 'gender', 'bloodGroup',
            'aadhaarNumber', 'previousSchoolName', 'previousClass', 'currentAddress',
            'permanentAddress', 'fatherName', 'motherName', 'guardianName',
            'primaryContactNumber', 'alternateContactNumber', 'parentEmail',
            'fatherOccupation', 'motherOccupation', 'annualFamilyIncome', 'medicalNotes', 'customFieldResponses',
            'bankAccountNumber', 'bankIfscCode', 'bankName', 'bankBranch', 'bankMicrNumber',
        ];
        updatableFields.forEach((field) => {
            if (validated[field] !== undefined) {
                application[field] = validated[field];
            }
        });

        await application.save({ transaction: t });

        const studentName = `${application.studentFirstName} ${application.studentLastName}`;

        if (validated.status === 'Rejected') {
            await t.commit();
            setImmediate(async () => {
                try {
                    await sendAdmissionRejectionEmail(application.parentEmail, studentName, validated.rejectionReason);
                    await notifyAdmissionStatus({
                        parentEmail: null,
                        parentPhone: application.parentPhone || null,
                        studentName,
                        status: 'REJECTED',
                        applicationNumber: application.applicationNumber || '',
                    });
                    logger.info(`[Admission] Rejection notification dispatched to ${application.parentEmail}`);
                } catch (mailErr) {
                    logger.warn(`[Admission] Rejection notification failed for ${application.parentEmail}: ${mailErr.message}`);
                }
            });
            return { application, studentId: null, message: 'Application rejected' };
        }

        const studentRole = await Role.findOne({ where: { name: 'student' }, transaction: t });
        if (!studentRole) throw new Error('Student role not found in the database.');

        const userId = await generateUserId(t);
        const tempPassword = validated.password;
        const hashedPassword = await bcrypt.hash(tempPassword, 12);
        const userEmail = application.parentEmail.toLowerCase();

        const user = await User.create({
            userId,
            email: userEmail,
            password: hashedPassword,
            firstName: application.studentFirstName,
            lastName: application.studentLastName,
            isActive: true,
            emailVerified: true,
        }, { transaction: t });

        await user.addRole(studentRole, { transaction: t });

        const studentId = await generateStudentId(t);
        const student = await Student.create({
            userId: user.id,
            studentId,
            admissionNumber: validated.admissionNumber,
            dateOfBirth: application.dateOfBirth,
            gender: application.gender,
            bloodGroup: application.bloodGroup,
            medicalNotes: application.medicalNotes,
            currentAddress: application.currentAddress,
            permanentAddress: application.permanentAddress,
            guardianName: application.fatherName || application.motherName || application.guardianName,
            guardianPhone: application.primaryContactNumber,
            guardianEmail: application.parentEmail,
            bankAccountNumber: application.bankAccountNumber,
            bankIfscCode: application.bankIfscCode,
            bankName: application.bankName,
            bankBranch: application.bankBranch,
            bankMicrNumber: application.bankMicrNumber,
            customFieldResponses: application.customFieldResponses,
        }, { transaction: t });

        await ClassroomStudent.create({
            classroomId: application.form.classroomId,
            studentId: student.id,
            rollNumber: validated.rollNumber,
        }, { transaction: t });

        await t.commit();

        setImmediate(async () => {
            try {
                await sendAdmissionApprovalEmail(application.parentEmail, studentName, user.userId, tempPassword);
                await notifyAdmissionStatus({
                    parentEmail: null,
                    parentPhone: application.parentPhone || null,
                    studentName,
                    status: 'APPROVED',
                    applicationNumber: application.applicationNumber || '',
                });
                logger.info(`[Admission] Approval notification dispatched to ${application.parentEmail}`);
            } catch (mailErr) {
                logger.warn(`[Admission] Approval notification failed for ${application.parentEmail}: ${mailErr.message}`);
            }
        });

        return {
            application,
            studentId: student.id,
            message: 'Application admitted and student account created',
        };
    } catch (err) {
        await t.rollback();
        throw err;
    }
};

export const getActiveFormByClassroom = async ({ classroomId }) => {
    const form = await AdmissionForm.findOne({
        where: { classroomId, isActive: true },
        order: [['createdAt', 'DESC']],
        include: [{ model: Classroom, as: 'classroom', attributes: ['name', 'section'] }],
    });
    return {
        customFields: form ? form.customFields : [],
        found: Boolean(form),
    };
};

export const listAdmissionForms = async () => {
    return AdmissionForm.findAll({
        order: [['createdAt', 'DESC']],
        include: [{ model: Classroom, as: 'classroom', attributes: ['name', 'section', 'academicYear'] }],
    });
};

export const getPublicApplicationStatus = async ({ id }) => {
    const application = await AdmissionApplication.findByPk(id, {
        attributes: ['id', 'status', 'studentFirstName', 'studentLastName'],
    });
    if (!application) throw serviceError('Application not found', 404);
    return {
        status: application.status,
        name: `${application.studentFirstName} ${application.studentLastName}`,
    };
};

export const toggleAdmissionFormStatus = async ({ id }) => {
    const form = await AdmissionForm.findByPk(id);
    if (!form) throw serviceError('Form not found', 404);
    form.isActive = !form.isActive;
    await form.save();
    return form;
};

export const bulkToggleAdmissionFormStatus = async ({ ids, isActive }) => {
    if (!Array.isArray(ids) || ids.length === 0) {
        throw serviceError('No form IDs provided', 400);
    }
    await AdmissionForm.update({ isActive }, { where: { id: ids } });
};

/**
 * Collect admission fee against an application inside a DB transaction and log audit.
 */
export const collectAdmissionFee = async ({ req, id, amount, paymentMode = 'CASH', referenceNumber = null }) => {
    const feeAmount = Number(amount);
    if (!Number.isFinite(feeAmount) || feeAmount <= 0) {
        throw serviceError('Admission fee amount must be greater than 0.', 400);
    }

    return sequelize.transaction(async (t) => {
        const application = await AdmissionApplication.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
        if (!application) throw serviceError('Application not found', 404);
        if (application.status === 'Rejected') {
            throw serviceError('Cannot collect fee for a rejected application.', 400);
        }
        if (application.admissionFeeStatus === 'PAID') {
            throw serviceError('Admission fee is already marked as PAID.', 409);
        }

        await application.update(
            {
                admissionFeeAmount: parseFloat(feeAmount.toFixed(2)),
                admissionFeeStatus: 'PAID',
                admissionFeePaidAt: new Date(),
                admissionFeeMode: String(paymentMode || 'CASH').trim().slice(0, 40),
                admissionFeeRef: referenceNumber ? String(referenceNumber).trim().slice(0, 100) : null,
            },
            { transaction: t }
        );

        await recordAuditLog({
            actorUserId: req?.user?.id,
            action: 'ADMISSION_FEE_COLLECTED',
            entityType: 'AdmissionApplication',
            entityId: application.id,
            summary: {
                amount: parseFloat(feeAmount.toFixed(2)),
                paymentMode: application.admissionFeeMode,
                referenceNumber: application.admissionFeeRef,
            },
            req,
            transaction: t,
        });

        return application;
    });
};

/**
 * One-click conversion: Application -> User + Student + Auto Roll No + Admission/Tuition Invoice.
 */
export const convertApplicationOneClick = async ({
    req,
    id,
    actionBy,
    academicYearId = null,
    admissionNumber = null,
    rollNumber = null,
    tempPassword = null,
    invoiceAmount = null,
}) => {
    return sequelize.transaction(async (t) => {
        const application = await AdmissionApplication.findByPk(id, {
            include: [{ model: AdmissionForm, as: 'form' }],
            transaction: t,
            lock: t.LOCK.UPDATE,
        });
        if (!application) throw serviceError('Application not found', 404);
        if (application.status !== 'Pending') {
            throw serviceError(`Application is already ${application.status}`, 400);
        }

        const classroomId = application.form?.classroomId;
        if (!classroomId) {
            throw serviceError('Target classroom not linked to this admission form.', 400);
        }

        const userEmail = String(application.parentEmail || '').trim().toLowerCase();
        const existingUser = await User.findOne({ where: { email: userEmail }, transaction: t });
        if (existingUser) {
            throw serviceError(`A user account with email ${userEmail} already exists.`, 409);
        }

        const studentRole = await Role.findOne({ where: { name: 'student' }, transaction: t });
        if (!studentRole) throw serviceError('Student role not found in the database.', 500);

        const userId = await generateUserId(t);
        const rawPassword = tempPassword && String(tempPassword).length >= 6 ? String(tempPassword) : 'Welcome@123';
        const hashedPassword = await bcrypt.hash(rawPassword, 12);

        const user = await User.create(
            {
                userId,
                email: userEmail,
                password: hashedPassword,
                firstName: application.studentFirstName,
                lastName: application.studentLastName,
                isActive: true,
                emailVerified: true,
            },
            { transaction: t }
        );
        await user.addRole(studentRole, { transaction: t });

        const studentId = await generateStudentId(t);
        const [admSeqRes] = await sequelize.query("SELECT nextval('student_adm_seq') as seq", { transaction: t });
        const finalAdmissionNumber =
            (admissionNumber && String(admissionNumber).trim()) ||
            `ADM-${new Date().getFullYear()}-${String(admSeqRes[0].seq).padStart(4, '0')}`;

        // Auto-assign next numeric roll number in the target classroom if not provided
        let finalRollNumber = rollNumber && String(rollNumber).trim();
        if (!finalRollNumber) {
            const existingEnrollments = await ClassroomStudent.findAll({
                where: { classroomId },
                attributes: ['rollNumber'],
                transaction: t,
                raw: true,
            });
            const maxRoll = existingEnrollments.reduce((max, e) => {
                const n = parseInt(String(e.rollNumber || ''), 10);
                return Number.isFinite(n) && n > max ? n : max;
            }, 0);
            finalRollNumber = String(maxRoll + 1);
        }

        const student = await Student.create(
            {
                userId: user.id,
                studentId,
                admissionNumber: finalAdmissionNumber,
                dateOfBirth: application.dateOfBirth,
                gender: application.gender,
                bloodGroup: application.bloodGroup,
                medicalNotes: application.medicalNotes,
                currentAddress: application.currentAddress,
                permanentAddress: application.permanentAddress,
                guardianName: application.fatherName || application.motherName || application.guardianName,
                guardianPhone: application.primaryContactNumber,
                guardianEmail: application.parentEmail,
                bankAccountNumber: application.bankAccountNumber,
                bankIfscCode: application.bankIfscCode,
                bankName: application.bankName,
                bankBranch: application.bankBranch,
                bankMicrNumber: application.bankMicrNumber,
                customFieldResponses: application.customFieldResponses,
            },
            { transaction: t }
        );

        await ClassroomStudent.create(
            {
                classroomId,
                studentId: student.id,
                rollNumber: finalRollNumber,
            },
            { transaction: t }
        );

        let createdInvoice = null;
        const resolvedInvAmount = Number(invoiceAmount ?? application.admissionFeeAmount ?? 0);
        if (resolvedInvAmount > 0 && academicYearId) {
            const [invSeqRes] = await sequelize.query("SELECT nextval('student_invoice_seq') as seq", { transaction: t });
            const invoiceNumber = `INV-ADM-${String(invSeqRes[0].seq).padStart(5, '0')}`;
            const isFeePaid = application.admissionFeeStatus === 'PAID';
            const paidAmount = isFeePaid ? Math.min(resolvedInvAmount, Number(application.admissionFeeAmount || resolvedInvAmount)) : 0;
            const invStatus = paidAmount >= resolvedInvAmount ? 'PAID' : paidAmount > 0 ? 'PARTIALLY_PAID' : 'ISSUED';
            const dueDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

            createdInvoice = await StudentInvoice.create(
                {
                    invoiceNumber,
                    studentId: student.id,
                    academicYearId,
                    title: 'Admission Fee Invoice',
                    dueDate,
                    subtotalAmount: resolvedInvAmount,
                    discountAmount: 0,
                    totalAmount: resolvedInvAmount,
                    paidAmount,
                    status: invStatus,
                    notes: `Auto-generated on admission conversion (${application.id.slice(0, 8)})`,
                    generatedBy: actionBy,
                },
                { transaction: t }
            );

            await StudentInvoiceItem.create(
                {
                    invoiceId: createdInvoice.id,
                    name: 'Admission Fee',
                    category: 'ADMISSION_FEE',
                    amount: resolvedInvAmount,
                },
                { transaction: t }
            );

            await StudentInvoiceInstallment.create(
                {
                    invoiceId: createdInvoice.id,
                    installmentNumber: 1,
                    title: 'Admission Fee',
                    dueDate,
                    amount: resolvedInvAmount,
                    paidAmount,
                    status: invStatus,
                },
                { transaction: t }
            );
        }

        await application.update(
            {
                status: 'Admitted',
                actionBy,
                actionAt: new Date(),
                convertedStudentId: student.id,
            },
            { transaction: t }
        );

        await recordAuditLog({
            actorUserId: actionBy,
            action: 'ADMISSION_CONVERTED_ONE_CLICK',
            entityType: 'AdmissionApplication',
            entityId: application.id,
            academicYearId,
            summary: {
                studentId: student.id,
                admissionNumber: finalAdmissionNumber,
                rollNumber: finalRollNumber,
                invoiceId: createdInvoice?.id || null,
                invoiceNumber: createdInvoice?.invoiceNumber || null,
            },
            req,
            transaction: t,
        });

        const studentName = `${application.studentFirstName} ${application.studentLastName}`;
        setImmediate(async () => {
            try {
                await sendAdmissionApprovalEmail(application.parentEmail, studentName, user.userId, rawPassword);
                await notifyAdmissionStatus({
                    parentEmail: null,
                    parentPhone: application.primaryContactNumber || null,
                    studentName,
                    status: 'APPROVED',
                    applicationNumber: finalAdmissionNumber,
                });
            } catch (mailErr) {
                logger.warn(`[Admission] Approval notification failed: ${mailErr.message}`);
            }
        });

        return {
            application,
            studentId: student.id,
            admissionNumber: finalAdmissionNumber,
            rollNumber: finalRollNumber,
            invoice: createdInvoice,
        };
    });
};
