'use strict';

import fs from 'fs';
import path from 'path';
import { Op } from 'sequelize';
import db from '../models/index.js';
import { recordAuditLog } from './audit.service.js';

const {
    Student,
    User,
    Classroom,
    ClassroomStudent,
    StudentAcademicHistory,
    PromotionLog,
    SchoolConfig,
    ExamResult,
    Exam,
    Subject,
    ExamSchedule,
    StudentAttendance,
    CalendarEvent,
    sequelize,
} = db;

const accountInclude = {
    model: User,
    as: 'account',
    attributes: ['id', 'userId', 'email', 'firstName', 'lastName', 'isActive', 'lastLoginAt'],
};

const serviceError = (message, statusCode) => {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
};

/**
 * Soft-delete a student and linked user account inside a transaction, cleaning up disk photo if local.
 */
export const softDeleteStudentRecord = async ({ req, studentId }) => {
    return sequelize.transaction(async (t) => {
        const student = await Student.findByPk(studentId, { transaction: t });
        if (!student) throw serviceError('Student not found', 404);

        if (student.profilePhotoUrl && student.profilePhotoUrl.startsWith('/uploads/')) {
            const filePath = path.join(process.cwd(), 'public', student.profilePhotoUrl);
            fs.unlink(filePath, () => {});
        }

        const user = await User.findByPk(student.userId, { transaction: t });
        if (user) {
            await user.destroy({ transaction: t });
        } else {
            await student.destroy({ transaction: t });
        }

        await recordAuditLog(req, {
            action: 'STUDENT_DELETED',
            resource: 'student',
            resourceId: studentId,
            metadata: { admissionNumber: student.admissionNumber, userId: student.userId },
            transaction: t,
        });
    });
};

/**
 * Fetch student academic history ledger and promotion logs.
 */
export const getStudentAcademicHistoryData = async ({ studentId, academicYear, className }) => {
    const student = await Student.findByPk(studentId, { include: [accountInclude] });
    if (!student) throw serviceError('Student not found', 404);

    const whereClause = { studentId };
    if (academicYear) whereClause.academicYear = academicYear;
    if (className) whereClause.className = className;

    const [history, promotionLogs] = await Promise.all([
        StudentAcademicHistory.findAll({
            where: whereClause,
            order: [['created_at', 'ASC'], ['academic_year', 'ASC']],
        }),
        PromotionLog.findAll({
            where: { studentId },
            include: [
                { model: Classroom, as: 'sourceClassroom', attributes: ['id', 'name', 'section', 'academicYear'] },
                { model: Classroom, as: 'targetClassroom', attributes: ['id', 'name', 'section', 'academicYear'] },
            ],
            order: [['created_at', 'ASC']],
        }),
    ]);

    return { student, history, promotionLogs };
};

/**
 * Load student, active classroom, and SchoolConfig for Transfer Certificate PDF generation.
 */
export const getTransferCertificateData = async ({ studentId }) => {
    const student = await Student.findByPk(studentId, {
        include: [
            accountInclude,
            {
                model: ClassroomStudent,
                as: 'classroomEnrollments',
                include: [{ model: Classroom, as: 'classroom', attributes: ['id', 'name', 'section', 'academicYear'] }],
            },
        ],
    });
    if (!student) throw serviceError('Student not found', 404);

    const school = (await SchoolConfig.findOne({ raw: true })) || {};
    let logoBuffer = null;
    if (school.logoUrl && typeof school.logoUrl === 'string' && school.logoUrl.startsWith('/uploads/')) {
        const localLogoPath = path.join(process.cwd(), school.logoUrl.replace(/^\/+/, ''));
        if (fs.existsSync(localLogoPath)) {
            try {
                logoBuffer = fs.readFileSync(localLogoPath);
            } catch {
                logoBuffer = null;
            }
        }
    }
    const classroom = student.classroomEnrollments?.[0]?.classroom || {};
    return { student, school, classroom, logoBuffer };
};

export const getStudentExamResultsService = async ({ studentId }) => {
    const student = await Student.findByPk(studentId);
    if (!student) throw serviceError('Student not found', 404);

    return ExamResult.findAll({
        where: { studentId },
        include: [{
            model: Exam,
            as: 'exam',
            where: { status: 'PUBLISHED' },
            include: [
                { model: Subject, as: 'subject', attributes: ['id', 'name', 'code'] },
                { model: ExamSchedule, as: 'examSchedule', attributes: ['id', 'name', 'type'] },
                { model: Classroom, as: 'classroom', attributes: ['id', 'name', 'section', 'academicYear'] },
            ],
        }],
        order: [[{ model: Exam, as: 'exam' }, 'date', 'DESC']],
    });
};

export const getStudentAttendanceService = async ({ studentId, limit = 30, startDate, endDate }) => {
    const student = await Student.findByPk(studentId);
    if (!student) throw serviceError('Student not found', 404);

    const whereClause = { studentId };
    if (startDate && endDate) {
        whereClause.attendanceDate = { [Op.between]: [startDate, endDate] };
    }

    const queryOptions = {
        where: whereClause,
        include: [{ model: Classroom, as: 'classroom', attributes: ['name', 'section', 'academicYear'] }],
        order: [['attendanceDate', 'DESC']],
    };
    if (!startDate || !endDate) {
        queryOptions.limit = Math.min(100, limit);
    }

    const attendance = await StudentAttendance.findAll(queryOptions);

    let holidays = [];
    if (startDate && endDate) {
        holidays = await CalendarEvent.findAll({
            where: {
                day_type: 'HOLIDAY',
                status: 'PUBLISHED',
                start_date: { [Op.lte]: new Date(`${endDate}T23:59:59Z`) },
                end_date: { [Op.gte]: new Date(`${startDate}T00:00:00Z`) },
            },
            attributes: ['id', 'title', 'start_date', 'end_date'],
        });
    }

    const total = attendance.length;
    const present = attendance.filter((a) => a.status === 'PRESENT').length;
    const absent = attendance.filter((a) => a.status === 'ABSENT').length;
    const late = attendance.filter((a) => a.status === 'LATE').length;
    const halfDay = attendance.filter((a) => a.status === 'HALF_DAY').length;

    return {
        records: attendance,
        summary: {
            total,
            present,
            absent,
            late,
            halfDay,
            percentage: total > 0 ? ((present + halfDay * 0.5) / total * 100).toFixed(1) : 0,
        },
        holidays,
    };
};
