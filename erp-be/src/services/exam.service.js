'use strict';

import { Op } from 'sequelize';
import fs from 'fs';
import path from 'path';
import db from '../models/index.js';
import { computeGradeAndStatus, DEFAULT_GRADE_SCALE } from '../utils/gradeScale.js';
import { recordAuditLog } from './audit.service.js';
import { assertStudentOwnership } from '../utils/studentOwnership.js';

const { Exam, ExamSchedule, ExamResult, Classroom, ClassroomSubject, Student, Subject, User, SchoolConfig, sequelize } = db;
const studentAccount = { model: User, as: 'account', attributes: ['id', 'firstName', 'lastName', 'email'] };

const serviceError = (message, statusCode) => {
    const err = new Error(message);
    err.statusCode = statusCode;
    return err;
};

/**
 * Fetch the active letter grade scale from SchoolConfig (or default fallback).
 */
export const getActiveGradeScale = async (transaction = null) => {
    const cfg = await SchoolConfig.findOne({ attributes: ['gradeScale'], transaction });
    if (Array.isArray(cfg?.gradeScale) && cfg.gradeScale.length > 0) {
        return cfg.gradeScale;
    }
    if (cfg?.gradeScale && Array.isArray(cfg.gradeScale.bands) && cfg.gradeScale.bands.length > 0) {
        return cfg.gradeScale;
    }
    return DEFAULT_GRADE_SCALE;
};

/**
 * Update the school-wide configurable grade scale.
 */
export const updateGradeScaleConfig = async ({ req, gradeScale }) => {
    const cfg = await SchoolConfig.findOne();
    if (!cfg) throw serviceError('School configuration not found', 404);
    await cfg.update({ gradeScale });
    await recordAuditLog(req, {
        action: 'GRADE_SCALE_UPDATED',
        resource: 'school_config',
        resourceId: cfg.id,
        metadata: { gradeScale },
    });
    return gradeScale;
};

/**
 * Upsert exam results inside a Sequelize transaction.
 */
export const upsertExamResultsService = async ({ req, examId, results }) => {
    if (!Array.isArray(results)) {
        throw serviceError('results must be an array', 400);
    }

    return sequelize.transaction(async (t) => {
        const exam = await Exam.findByPk(examId, { transaction: t });
        if (!exam) throw serviceError('Exam not found', 404);
        if (exam.status === 'PUBLISHED') throw serviceError('Cannot edit marks for a published exam.', 403);

        const classroom = await Classroom.findByPk(exam.classroomId, { transaction: t });
        const subject = await ClassroomSubject.findOne({
            where: { subjectId: exam.subjectId, classroomId: exam.classroomId },
            transaction: t,
        });

        const isStandardTeacher =
            req.userRoles &&
            req.userRoles.some((r) => r.toLowerCase() === 'teacher') &&
            !req.userRoles.some((r) => ['admin', 'super_admin'].includes(r.toLowerCase()));

        if (isStandardTeacher) {
            if (classroom.classTeacherId !== req.user.teacherId && (!subject || subject.teacherId !== req.user.teacherId)) {
                throw serviceError('Forbidden: Only the Class Teacher or Subject Teacher can enter marks for this exam', 403);
            }
        }

        for (const r of results) {
            const isAbsent = r.isAbsent === true;
            const marksObtained = isAbsent ? 0 : parseFloat(r.marksObtained);
            if (!Number.isNaN(marksObtained) && marksObtained !== null && marksObtained > exam.maxMarks) {
                throw serviceError(`Marks entered (${marksObtained}) cannot exceed max marks (${exam.maxMarks}).`, 400);
            }
        }

        const activeScale = await getActiveGradeScale(t);

        const saved = await Promise.all(
            results.map(async (r) => {
                const isAbsent = r.isAbsent === true;
                const computed = computeGradeAndStatus(r.marksObtained, exam.maxMarks, isAbsent, activeScale);
                const payload = {
                    marksObtained: computed.marksObtained,
                    isAbsent,
                    percentage: computed.percentage,
                    grade: computed.grade,
                    status: computed.status,
                    remarks: r.remarks || null,
                };

                const existing = await ExamResult.findOne({
                    where: { examId: exam.id, studentId: r.studentId },
                    transaction: t,
                });

                if (existing) {
                    return existing.update(payload, { transaction: t });
                }
                return ExamResult.create({ examId: exam.id, studentId: r.studentId, ...payload }, { transaction: t });
            })
        );

        if (exam.status === 'SCHEDULED') {
            await exam.update({ status: 'DRAFT' }, { transaction: t });
        }

        return saved;
    });
};

/**
 * Bulk import exam results from parsed CSV rows inside a Sequelize transaction.
 */
export const importExamResultsCsvService = async ({ examId, rows = [] }) => {
    return sequelize.transaction(async (t) => {
        const exam = await Exam.findByPk(examId, { transaction: t });
        if (!exam) throw serviceError('Exam not found', 404);

        const admissionNumbers = rows.map((r) => r.admissionNumber).filter(Boolean);
        const students = admissionNumbers.length > 0
            ? await Student.findAll({
                where: { admissionNumber: { [Op.in]: admissionNumbers } },
                attributes: ['id', 'admissionNumber'],
                transaction: t,
            })
            : [];
        const byAdmission = new Map(students.map((s) => [String(s.admissionNumber).trim(), s.id]));
        const activeScale = await getActiveGradeScale(t);

        let imported = 0;
        const skipped = [];

        for (const row of rows) {
            const studentId = row.studentId || byAdmission.get(String(row.admissionNumber || '').trim());
            if (!studentId) {
                skipped.push(row.admissionNumber || 'unknown');
                continue;
            }
            const isAbsent =
                row.isAbsent === true ||
                String(row.isAbsent).toLowerCase() === 'true' ||
                String(row.isAbsent).toLowerCase() === 'yes';
            const marksVal = isAbsent ? 0 : parseFloat(row.marksObtained);
            if (!isAbsent && !Number.isNaN(marksVal) && marksVal > exam.maxMarks) {
                throw serviceError(
                    `Marks (${marksVal}) exceed max marks (${exam.maxMarks}) for ${row.admissionNumber || studentId}`,
                    400
                );
            }

            const computed = computeGradeAndStatus(row.marksObtained, exam.maxMarks, isAbsent, activeScale);
            const payload = {
                marksObtained: computed.marksObtained,
                isAbsent,
                percentage: computed.percentage,
                grade: computed.grade,
                status: computed.status,
                remarks: row.remarks || null,
            };

            const existing = await ExamResult.findOne({
                where: { examId: exam.id, studentId },
                transaction: t,
            });
            if (existing) {
                await existing.update(payload, { transaction: t });
            } else {
                await ExamResult.create({ examId: exam.id, studentId, ...payload }, { transaction: t });
            }
            imported += 1;
        }

        return { imported, skipped };
    });
};

export const publishExamResultsService = async ({ req, examId }) => {
    const { exam, classroom } = await sequelize.transaction(async (t) => {
        const foundExam = await Exam.findByPk(examId, { transaction: t });
        if (!foundExam) throw serviceError('Exam not found', 404);
        if (foundExam.status === 'PUBLISHED') throw serviceError('Exam is already published', 400);

        const foundClassroom = await Classroom.findByPk(foundExam.classroomId, { transaction: t });
        const isStandardTeacher =
            req.userRoles &&
            req.userRoles.some((r) => r.toLowerCase() === 'teacher') &&
            !req.userRoles.some((r) => ['admin', 'super_admin'].includes(r.toLowerCase()));

        if (isStandardTeacher && foundClassroom?.classTeacherId !== req.user.teacherId) {
            throw serviceError('Forbidden: Only the Class Teacher or Admin can publish results', 403);
        }

        await foundExam.update({ status: 'PUBLISHED' }, { transaction: t });
        return { exam: foundExam, classroom: foundClassroom };
    });

    await recordAuditLog({
        actorUserId: req.user?.id,
        action: 'EXAM_RESULTS_PUBLISHED',
        entityType: 'Exam',
        entityId: exam.id,
        academicYearId: req.academicYearId || classroom?.academicYearId || null,
        summary: { classroomId: exam.classroomId, subjectId: exam.subjectId },
        req,
    });

    return exam;
};

export const getScheduleMatrixService = async ({ scheduleId, user, userRoles }) => {
    const schedule = await ExamSchedule.findByPk(scheduleId, {
        include: [{
            model: Exam,
            as: 'exams',
            attributes: ['id', 'subjectId', 'date', 'maxMarks', 'status'],
        }],
    });
    if (!schedule) throw serviceError('Exam schedule not found', 404);

    const rolesLower = (userRoles || []).map((r) => String(r).toLowerCase());
    const isPrivileged = rolesLower.some((r) => ['admin', 'super_admin', 'principal'].includes(r));
    const isStudent = !isPrivileged && rolesLower.includes('student');

    let exams = schedule.exams || [];
    if (isStudent) {
        exams = exams.filter((e) => e.status === 'PUBLISHED');
    }

    const examIds = exams.map((e) => e.id);
    if (examIds.length === 0) {
        return { matrix: {}, results: [] };
    }

    const whereClause = { examId: { [Op.in]: examIds } };
    if (isStudent) {
        whereClause.studentId = user.studentId;
    }

    const results = await ExamResult.findAll({
        where: whereClause,
        include: [{
            model: Student,
            as: 'student',
            attributes: ['id', 'studentId', 'grade', 'section'],
            include: [studentAccount],
        }],
    });

    const matrix = {};
    results.forEach((r) => {
        if (!matrix[r.studentId]) matrix[r.studentId] = {};
        matrix[r.studentId][r.examId] = r;
    });

    return { matrix, results };
};

export const getReportCardPdfDataService = async ({ scheduleId, studentId, user, userRoles }) => {
    await assertStudentOwnership(user, studentId, userRoles || []);

    const schedule = await ExamSchedule.findByPk(scheduleId, {
        include: [{ model: Classroom, as: 'classroom' }],
    });
    if (!schedule) throw serviceError('Exam schedule not found', 404);

    const student = await Student.findByPk(studentId, {
        attributes: ['id', 'admissionNumber'],
        include: [studentAccount],
    });
    if (!student) throw serviceError('Student not found', 404);

    const isStudent = (userRoles || []).some((r) => ['student', 'parent'].includes(r.toLowerCase()));
    const examWhere = { examScheduleId: scheduleId };
    if (isStudent) examWhere.status = 'PUBLISHED';

    const exams = await Exam.findAll({
        where: examWhere,
        include: [{ model: Subject, as: 'subject', attributes: ['id', 'name', 'code'] }],
        order: [['date', 'ASC']],
    });

    const examIds = exams.map((e) => e.id);
    const rawResults = examIds.length
        ? await ExamResult.findAll({ where: { examId: { [Op.in]: examIds }, studentId } })
        : [];
    const resultByExam = new Map(rawResults.map((r) => [r.examId, r]));

    const rows = exams.map((e) => {
        const r = resultByExam.get(e.id);
        return {
            subjectName: e.subject?.name || 'Subject',
            maxMarks: e.maxMarks,
            marksObtained: r?.marksObtained ?? null,
            isAbsent: r?.isAbsent ?? false,
            percentage: r?.percentage ?? null,
            grade: r?.grade ?? '-',
            status: r?.status ?? '-',
        };
    });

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

    return {
        school,
        schedule,
        student,
        classroom: schedule.classroom || {},
        results: rows,
        logoBuffer,
    };
};
