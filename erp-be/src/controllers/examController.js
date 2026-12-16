'use strict';
import fs from 'fs';
import path from 'path';
import { z } from 'zod';
import { Op } from 'sequelize';
import db from '../models/index.js';
import { success, error } from '../utils/apiResponse.js';
import logger from '../utils/logger.js';
import { ExamScheduleAutomationService } from '../services/examScheduleAutomationService.js';
import { notifyExamPublished } from '../services/notification.service.js';
import { recordAuditLog } from '../services/audit.service.js';
import { generateReportCardPdfStream } from '../utils/reportCardPdf.js';
import { generateAdmitCardPdfStream } from '../utils/admitCardPdf.js';
import { streamPdfResponse } from '../utils/pdfStreamHelper.js';
import { assertStudentOwnership } from '../utils/studentOwnership.js';
import { computeGradeAndStatus, DEFAULT_GRADE_SCALE } from '../utils/gradeScale.js';
import {
    getActiveGradeScale,
    updateGradeScaleConfig,
    upsertExamResultsService,
    importExamResultsCsvService,
    publishExamResultsService,
    getScheduleMatrixService,
    getReportCardPdfDataService,
} from '../services/exam.service.js';

const { ExamSchedule, Exam, ExamResult, Subject, Student, User, CalendarEvent, Classroom, ClassroomSubject, ClassroomStudent, SchoolConfig, CoScholasticAssessment, sequelize } = db;

const studentAccount = {
    model: User, as: 'account',
    attributes: ['id', 'userId', 'firstName', 'lastName', 'email'],
};

// ── GET /api/exams/schedules ──────────────────────────────────────────────────
export const listSchedules = async (req, res, next) => {
    try {
        const { classroomId } = req.query;
        if (!classroomId) return error(res, 'classroomId is required', 400);

        const schedules = await ExamSchedule.findAll({
            where: { classroomId },
            include: [{
                model: Exam, as: 'exams',
                include: [{ model: Subject, as: 'subject', attributes: ['id', 'name', 'code'] }]
            }],
            order: [['created_at', 'DESC']]
        });
        
        return success(res, { schedules });
    } catch (err) { next(err); }
};

// ── POST /api/exams/schedules ─────────────────────────────────────────────────
export const createSchedule = async (req, res, next) => {
    try {
        const { name, type, classroomId } = req.body;
        if (!name || !type || !classroomId) return error(res, 'Name, type, and classroomId are required', 400);

        const classroom = await Classroom.findByPk(classroomId);
        if (!classroom) return error(res, 'Classroom not found', 404);

        const isStandardTeacher = req.userRoles && req.userRoles.some(r => r.toLowerCase() === 'teacher') && !req.userRoles.some(r => ['admin', 'super_admin'].includes(r.toLowerCase()));
        if (isStandardTeacher && classroom.classTeacherId !== req.user.teacherId) {
            return error(res, 'Forbidden: Only the Class Teacher can manage exam schedules', 403);
        }

        const schedule = await ExamSchedule.create({ name, type, classroomId });
        return success(res, { schedule }, 'Exam schedule created successfully', 201);
    } catch (err) { next(err); }
};

// ── PUT /api/exams/schedules/:id ──────────────────────────────────────────────
export const updateSchedule = async (req, res, next) => {
    try {
        const schedule = await ExamSchedule.findByPk(req.params.id);
        if (!schedule) return error(res, 'Schedule not found', 404);

        const classroom = await Classroom.findByPk(schedule.classroomId);
        const isStandardTeacher = req.userRoles && req.userRoles.some(r => r.toLowerCase() === 'teacher') && !req.userRoles.some(r => ['admin', 'super_admin'].includes(r.toLowerCase()));
        if (isStandardTeacher && classroom.classTeacherId !== req.user.teacherId) {
            return error(res, 'Forbidden: Only the Class Teacher can manage exam schedules', 403);
        }

        const { name, type } = req.body;
        await schedule.update({ name, type });
        return success(res, { schedule }, 'Exam schedule updated successfully');
    } catch (err) { next(err); }
};

// ── DELETE /api/exams/schedules/:id ───────────────────────────────────────────
export const deleteSchedule = async (req, res, next) => {
    try {
        const schedule = await ExamSchedule.findByPk(req.params.id);
        if (!schedule) return error(res, 'Schedule not found', 404);

        const classroom = await Classroom.findByPk(schedule.classroomId);
        const isStandardTeacher = req.userRoles && req.userRoles.some(r => r.toLowerCase() === 'teacher') && !req.userRoles.some(r => ['admin', 'super_admin'].includes(r.toLowerCase()));
        if (isStandardTeacher && classroom.classTeacherId !== req.user.teacherId) {
            return error(res, 'Forbidden: Only the Class Teacher can manage exam schedules', 403);
        }

        await schedule.destroy();
        return success(res, null, 'Exam schedule deleted successfully');
    } catch (err) { next(err); }
};

// ── GET /api/exams/schedules/preview ──────────────────────────────────────────
export const previewAutoSchedule = async (req, res, next) => {
    try {
        const { classroomId, includeUnitTests, includeMajorExams, academicYear } = req.query;
        if (!classroomId) return error(res, 'classroomId is required', 400);

        const preview = await ExamScheduleAutomationService.previewGeneration(classroomId, {
            includeUnitTests: includeUnitTests !== 'false',
            includeMajorExams: includeMajorExams !== 'false',
            academicYear
        });

        return success(res, preview, 'Exam schedule generation preview generated successfully');
    } catch (err) { next(err); }
};

// ── POST /api/exams/schedules/auto-generate ───────────────────────────────────
export const autoGenerateSchedules = async (req, res, next) => {
    try {
        const { classroomId, includeUnitTests, includeMajorExams, overwriteDrafts, academicYear } = req.body;
        if (!classroomId) return error(res, 'classroomId is required', 400);

        const classroom = await Classroom.findByPk(classroomId);
        if (!classroom) return error(res, 'Classroom not found', 404);

        const isStandardTeacher = req.userRoles && req.userRoles.some(r => r.toLowerCase() === 'teacher') && !req.userRoles.some(r => ['admin', 'super_admin'].includes(r.toLowerCase()));
        if (isStandardTeacher && classroom.classTeacherId !== req.user.teacherId) {
            return error(res, 'Forbidden: Only the Class Teacher or Admins can generate exam schedules', 403);
        }

        const result = await ExamScheduleAutomationService.generateForClassroom(
            classroomId,
            {
                includeUnitTests: includeUnitTests !== false,
                includeMajorExams: includeMajorExams !== false,
                overwriteDrafts: overwriteDrafts !== false,
                academicYear
            },
            req.user?.id
        );

        return success(res, result, 'Exam schedules and papers auto-generated successfully', 201);
    } catch (err) { next(err); }
};

// ── POST /api/exams/schedules/:id/publish ─────────────────────────────────────
export const publishSchedule = async (req, res, next) => {
    try {
        const schedule = await ExamScheduleAutomationService.publishSchedule(req.params.id, req.user);
        return success(res, { schedule }, 'Exam schedule published successfully. Marks entry is now unlocked.');
    } catch (err) { next(err); }
};

// ── GET /api/exams ────────────────────────────────────────────────────────────
export const listExams = async (req, res, next) => {
    try {
        const { examScheduleId, classroomId, subjectId } = req.query;
        const where = {};
        if (examScheduleId) where.examScheduleId = examScheduleId;
        if (classroomId) where.classroomId = classroomId;
        if (subjectId) where.subjectId = subjectId;

        const exams = await Exam.findAll({
            where,
            include: [
                { model: Subject, as: 'subject', attributes: ['id', 'name', 'code'] },
                ...(req.academicYearId
                    ? [{
                        model: Classroom,
                        as: 'classroom',
                        attributes: [],
                        where: { academicYearId: req.academicYearId },
                        required: true,
                    }]
                    : []),
            ],
            order: [['date', 'DESC'], ['id', 'DESC']]
        });
        
        return success(res, { exams });
    } catch (err) { next(err); }
};

// ── POST /api/exams ───────────────────────────────────────────────────────────
export const createExam = async (req, res, next) => {
    try {
        const { examScheduleId, date, maxMarks, status, classroomId, subjectId } = req.body;
        if (!examScheduleId || !classroomId || !subjectId || !date) return error(res, 'examScheduleId, date, classroomId, and subjectId are required', 400);

        const classroom = await Classroom.findByPk(classroomId);
        if (!classroom) return error(res, 'Classroom not found', 404);
        
        const subject = await ClassroomSubject.findOne({ where: { subjectId, classroomId } });
        
        const isStandardTeacher = req.userRoles && req.userRoles.some(r => r.toLowerCase() === 'teacher') && !req.userRoles.some(r => ['admin', 'super_admin'].includes(r.toLowerCase()));
        if (isStandardTeacher) {
            if (classroom.classTeacherId !== req.user.teacherId) {
                return error(res, 'Forbidden: Only the Class Teacher can create exams', 403);
            }
        }

        // Check if date is a holiday
        const holidays = await CalendarEvent.findAll({
            where: {
                day_type: 'HOLIDAY',
                start_date: { [Op.lte]: date },
                end_date: { [Op.gte]: date }
            }
        });

        if (holidays.length > 0) {
            return error(res, `Cannot set exam on a holiday: ${holidays[0].title}`, 400);
        }

        // Exam Clash Detection: prevent scheduling two exams on the same date for the same classroom
        const clash = await Exam.findOne({
            where: { classroomId, date },
            include: [{ model: Subject, as: 'subject', attributes: ['name', 'code'] }],
        });
        if (clash) {
            return error(
                res,
                `Exam date clash detected: "${clash.subject?.name || 'Another subject'}" is already scheduled on ${date} for this classroom.`,
                409
            );
        }

        const exam = await Exam.create({ examScheduleId, date, maxMarks, status, classroomId, subjectId });
        return success(res, { exam }, 'Exam created successfully', 201);
    } catch (err) { next(err); }
};

// ── PUT /api/exams/:id ────────────────────────────────────────────────────────
export const updateExam = async (req, res, next) => {
    try {
        const exam = await Exam.findByPk(req.params.id);
        if (!exam) return error(res, 'Exam not found', 404);

        const classroom = await Classroom.findByPk(exam.classroomId);
        const subject = await ClassroomSubject.findOne({ where: { subjectId: exam.subjectId, classroomId: exam.classroomId } });
        
        const isStandardTeacher = req.userRoles && req.userRoles.some(r => r.toLowerCase() === 'teacher') && !req.userRoles.some(r => ['admin', 'super_admin'].includes(r.toLowerCase()));
        if (isStandardTeacher) {
            if (classroom.classTeacherId !== req.user.teacherId) {
                return error(res, 'Forbidden: Only the Class Teacher can update this exam', 403);
            }
        }

        const { date, maxMarks, status } = req.body;
        
        if (date) {
            const holidays = await CalendarEvent.findAll({
                where: {
                    day_type: 'HOLIDAY',
                    start_date: { [Op.lte]: date },
                    end_date: { [Op.gte]: date }
                }
            });
            if (holidays.length > 0) return error(res, `Cannot set exam on a holiday: ${holidays[0].title}`, 400);

            const clash = await Exam.findOne({
                where: {
                    classroomId: exam.classroomId,
                    date,
                    id: { [Op.ne]: exam.id },
                },
                include: [{ model: Subject, as: 'subject', attributes: ['name', 'code'] }],
            });
            if (clash) {
                return error(
                    res,
                    `Exam date clash detected: "${clash.subject?.name || 'Another subject'}" is already scheduled on ${date} for this classroom.`,
                    409
                );
            }
        }

        await exam.update({ date, maxMarks, status });

        return success(res, { exam }, 'Exam updated successfully');
    } catch (err) { next(err); }
};

// ── DELETE /api/exams/:id ─────────────────────────────────────────────────────
export const deleteExam = async (req, res, next) => {
    try {
        const exam = await Exam.findByPk(req.params.id);
        if (!exam) return error(res, 'Exam not found', 404);

        const classroom = await Classroom.findByPk(exam.classroomId);
        const subject = await ClassroomSubject.findOne({ where: { subjectId: exam.subjectId, classroomId: exam.classroomId } });
        
        const isStandardTeacher = req.userRoles && req.userRoles.some(r => r.toLowerCase() === 'teacher') && !req.userRoles.some(r => ['admin', 'super_admin'].includes(r.toLowerCase()));
        if (isStandardTeacher) {
            if (classroom.classTeacherId !== req.user.teacherId) {
                return error(res, 'Forbidden: Only the Class Teacher can delete this exam', 403);
            }
        }

        await exam.destroy();
        return success(res, null, 'Exam deleted successfully');
    } catch (err) { next(err); }
};

// ── GET /api/exams/:id/results ────────────────────────────────────────────────
export const getResults = async (req, res, next) => {
    try {
        const exam = await Exam.findByPk(req.params.id);
        if (!exam) return error(res, 'Exam not found', 404);

        const rolesLower = (req.userRoles || []).map(r => String(r).toLowerCase());
        const isPrivileged = rolesLower.some(r => ['admin', 'super_admin', 'principal'].includes(r));
        const isStudent = !isPrivileged && rolesLower.includes('student');

        const whereClause = { examId: exam.id };
        if (isStudent) {
            // Students can only see their own results, and only when results are published
            if (exam.status !== 'PUBLISHED') {
                return success(res, { results: [] });
            }
            whereClause.studentId = req.user.studentId;
        }

        const results = await ExamResult.findAll({
            where: whereClause,
            include: [{
                model: Student, as: 'student',
                attributes: ['id', 'studentId', 'grade', 'section'],
                include: [studentAccount]
            }]
        });

        return success(res, { results });
    } catch (err) { next(err); }
};

// ── POST /api/exams/:id/results ───────────────────────────────────────────────
export const upsertResults = async (req, res, next) => {
    try {
        await upsertExamResultsService({
            req,
            examId: req.params.id,
            results: req.body.results,
        });
        return success(res, null, 'Results saved successfully');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ── POST /api/exams/:id/publish ───────────────────────────────────────────────
export const publishResults = async (req, res, next) => {
    try {
        const exam = await publishExamResultsService({ req, examId: req.params.id });
        const { notifyUsers } = req.body;
        if (notifyUsers !== false) {
            logger.info(`[Notification] Results published for Exam ID: ${exam.id}. Notifying students and parents...`);
            db.ClassroomStudent.findAll({
                where: { classroomId: exam.classroomId },
                include: [
                    {
                        model: db.Student,
                        as: 'student',
                        attributes: ['id', 'guardianEmail', 'guardianPhone'],
                        include: [{ model: db.User, as: 'account', attributes: ['firstName', 'lastName', 'email', 'phone'] }],
                    },
                ],
            })
                .then((enrollments) => {
                    for (const enr of enrollments) {
                        const stu = enr.student;
                        if (!stu) continue;
                        const stuName = stu.account
                            ? `${stu.account.firstName || ''} ${stu.account.lastName || ''}`.trim() || 'Student'
                            : 'Student';
                        notifyExamPublished({
                            parentEmail: stu.guardianEmail || stu.account?.email || null,
                            parentPhone: stu.guardianPhone || stu.account?.phone || null,
                            studentName: stuName,
                            examName: exam.name || 'Exam',
                            status: 'RESULTS PUBLISHED',
                        }).catch((e) => logger.warn(`[ExamPublish] Notify failed: ${e.message}`));
                    }
                })
                .catch((e) => logger.warn(`[ExamPublish] Failed loading enrollments: ${e.message}`));
        }
        return success(res, { exam }, 'Results published successfully');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ── GET /api/exams/schedules/:id/results-matrix ────────────────────────────────
export const getScheduleMatrix = async (req, res, next) => {
    try {
        const data = await getScheduleMatrixService({
            scheduleId: req.params.id,
            user: req.user,
            userRoles: req.userRoles,
        });
        return success(res, data);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ── GET /api/exams/schedules/:scheduleId/report-card/:studentId/pdf ───────────
export const downloadReportCardPdf = async (req, res, next) => {
    try {
        const { scheduleId, studentId } = req.params;
        const pdfData = await getReportCardPdfDataService({
            scheduleId,
            studentId,
            user: req.user,
            userRoles: req.userRoles,
        });
        const coScholastic = await CoScholasticAssessment.findOne({
            where: { examScheduleId: scheduleId, studentId },
            raw: true,
        });
        const doc = generateReportCardPdfStream({ ...pdfData, coScholastic });
        const safeFileName = `ReportCard_${pdfData.student.admissionNumber || studentId}.pdf`;
        return streamPdfResponse(req, res, doc, safeFileName);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ── GET /api/exams/grade-scale ───────────────────────────────────────────────
export const getGradeScale = async (req, res, next) => {
    try {
        const gradeScale = await getActiveGradeScale();
        return success(res, { gradeScale });
    } catch (err) {
        next(err);
    }
};

// ── PUT /api/exams/grade-scale ───────────────────────────────────────────────
export const updateGradeScale = async (req, res, next) => {
    try {
        const gradeScale = await updateGradeScaleConfig({ req, gradeScale: req.body.gradeScale });
        return success(res, { gradeScale }, 'Grade scale updated successfully');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ── POST /api/exams/:id/results/import ───────────────────────────────────────
export const importExamResultsCsv = async (req, res, next) => {
    try {
        const { imported, skipped } = await importExamResultsCsvService({
            examId: req.params.id,
            rows: req.body.rows || [],
        });
        return success(res, { imported, skipped }, `Imported ${imported} result(s)`);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ── GET /api/exams/schedules/:scheduleId/admit-card/:studentId/pdf ───────────
export const downloadAdmitCardPdf = async (req, res, next) => {
    try {
        const { scheduleId, studentId } = req.params;
        await assertStudentOwnership(req.user, studentId, req.userRoles);

        const schedule = await ExamSchedule.findByPk(scheduleId, {
            include: [
                { model: Classroom, as: 'classroom', attributes: ['id', 'name', 'section'] },
                { model: Exam, as: 'exams', include: [{ model: Subject, as: 'subject', attributes: ['name', 'code'] }] },
            ],
        });
        if (!schedule) return error(res, 'Exam schedule not found', 404);

        const enrollment = await ClassroomStudent.findOne({
            where: { classroomId: schedule.classroomId, studentId },
            include: [{
                model: Student,
                as: 'student',
                attributes: ['id', 'studentId', 'admissionNumber', 'guardianName'],
                include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
            }],
        });
        if (!enrollment?.student) return error(res, 'Student enrollment not found for this schedule', 404);

        const cfg = await SchoolConfig.findOne({ attributes: ['schoolName'] });
        const stu = enrollment.student;
        const doc = generateAdmitCardPdfStream({
            schoolName: cfg?.schoolName || 'School ERP',
            schedule,
            classroom: schedule.classroom,
            exams: schedule.exams || [],
            students: [{
                id: stu.id,
                studentId: stu.studentId,
                admissionNumber: stu.admissionNumber,
                guardianName: stu.guardianName,
                rollNumber: enrollment.rollNumber,
                fullName: `${stu.account?.firstName || ''} ${stu.account?.lastName || ''}`.trim() || 'Student',
            }],
        });

        return streamPdfResponse(req, res, doc, `AdmitCard_${stu.admissionNumber || studentId}.pdf`);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ── GET /api/exams/schedules/:scheduleId/admit-cards/bulk-pdf ────────────────
export const downloadBulkAdmitCardsPdf = async (req, res, next) => {
    try {
        const { scheduleId } = req.params;
        const schedule = await ExamSchedule.findByPk(scheduleId, {
            include: [
                { model: Classroom, as: 'classroom', attributes: ['id', 'name', 'section'] },
                { model: Exam, as: 'exams', include: [{ model: Subject, as: 'subject', attributes: ['name', 'code'] }] },
            ],
        });
        if (!schedule) return error(res, 'Exam schedule not found', 404);

        const enrollments = await ClassroomStudent.findAll({
            where: { classroomId: schedule.classroomId },
            include: [{
                model: Student,
                as: 'student',
                attributes: ['id', 'studentId', 'admissionNumber', 'guardianName'],
                include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
            }],
            order: [['rollNumber', 'ASC']],
        });

        const cfg = await SchoolConfig.findOne({ attributes: ['schoolName'] });
        const students = enrollments
            .filter((e) => e.student)
            .map((e) => ({
                id: e.student.id,
                studentId: e.student.studentId,
                admissionNumber: e.student.admissionNumber,
                guardianName: e.student.guardianName,
                rollNumber: e.rollNumber,
                fullName: `${e.student.account?.firstName || ''} ${e.student.account?.lastName || ''}`.trim() || 'Student',
            }));

        const doc = generateAdmitCardPdfStream({
            schoolName: cfg?.schoolName || 'School ERP',
            schedule,
            classroom: schedule.classroom,
            exams: schedule.exams || [],
            students,
        });

        const safeName = String(schedule.name || 'Schedule').replace(/[^a-zA-Z0-9_-]/g, '_');
        return streamPdfResponse(req, res, doc, `Bulk_AdmitCards_${safeName}.pdf`);
    } catch (err) {
        next(err);
    }
};

// ── GET /api/exams/schedules/:id/co-scholastic ───────────────────────────────
export const getCoScholasticAssessments = async (req, res, next) => {
    try {
        const assessments = await CoScholasticAssessment.findAll({
            where: { examScheduleId: req.params.id },
            raw: true,
        });
        return success(res, { assessments });
    } catch (err) { next(err); }
};

// ── PUT /api/exams/schedules/:id/co-scholastic ───────────────────────────────
export const upsertCoScholasticAssessments = async (req, res, next) => {
    try {
        const examScheduleId = req.params.id;
        const schedule = await ExamSchedule.findByPk(examScheduleId);
        if (!schedule) return error(res, 'Exam schedule not found', 404);

        const entries = req.body.entries || [];
        await db.sequelize.transaction(async (t) => {
            for (const entry of entries) {
                await CoScholasticAssessment.upsert(
                    {
                        examScheduleId,
                        studentId: entry.studentId,
                        workEducation: entry.workEducation || 'A',
                        artEducation: entry.artEducation || 'A',
                        healthPhysical: entry.healthPhysical || 'A',
                        discipline: entry.discipline || 'A',
                        attitudeValues: entry.attitudeValues || 'A',
                        teacherRemarks: entry.teacherRemarks || null,
                        updatedBy: req.user?.id || null,
                    },
                    { transaction: t }
                );
            }
            await recordAuditLog({
                actorUserId: req.user?.id,
                action: 'EXAM_CO_SCHOLASTIC_UPDATED',
                entityType: 'ExamSchedule',
                entityId: examScheduleId,
                summary: { count: entries.length },
                req,
                transaction: t,
            });
        });

        return success(res, { count: entries.length }, 'Co-Scholastic (CCE) grades saved');
    } catch (err) { next(err); }
};
