import bcrypt from 'bcryptjs';
import db from '../models/index.js';
const { AcademicYear, Classroom, StudentAcademicHistory, User, sequelize } = db;
import { Op, QueryTypes } from 'sequelize';
import logger from '../utils/logger.js';
import { recordAuditLog } from './audit.service.js';

/**
 * Generate standard display name for an Academic Year given start and end dates.
 * e.g., 2026-04-01 -> 2027-03-31 results in "2026-27"
 * e.g., 2026-01-01 -> 2026-12-31 results in "2026"
 */
export const formatAcademicYearName = (startDate, endDate) => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    const startYear = start.getFullYear();
    const endYear = end.getFullYear();

    if (startYear === endYear) {
        return `${startYear}`;
    }
    const endShort = String(endYear).slice(-2);
    return `${startYear}-${endShort}`;
};

/**
 * Synchronize Academic Year automatically from Academic Calendar session start and end dates.
 * Called whenever an admin sets up or updates the academic session calendar.
 */
export const syncFromCalendarSession = async ({ sessionStartDate, sessionEndDate, userId = null }) => {
    const start = new Date(sessionStartDate);
    const end = new Date(sessionEndDate);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        throw new Error('Invalid session start or end date');
    }

    if (start >= end) {
        throw new Error('Session start date must precede end date');
    }

    const name = formatAcademicYearName(sessionStartDate, sessionEndDate);
    const today = new Date();
    const isWithinToday = today >= start && today <= end;

    const t = await sequelize.transaction();
    try {
        // Check if an academic year exists with this name OR exact overlapping boundary
        let academicYear = await AcademicYear.findOne({
            where: {
                [Op.or]: [
                    { name },
                    {
                        startDate: sessionStartDate,
                        endDate: sessionEndDate,
                    },
                ],
            },
            transaction: t,
        });

        if (academicYear) {
            // Update boundaries and name
            await academicYear.update({
                name,
                startDate: sessionStartDate,
                endDate: sessionEndDate,
            }, { transaction: t });
        } else {
            // Check if there is currently an active year
            const existingActive = await AcademicYear.findOne({
                where: { isCurrent: true },
                transaction: t,
            });

            // If no active year exists and today falls within session, auto-activate
            const shouldBeActive = !existingActive && isWithinToday;

            academicYear = await AcademicYear.create({
                name,
                startDate: sessionStartDate,
                endDate: sessionEndDate,
                status: shouldBeActive ? 'ACTIVE' : (today > end ? 'COMPLETED' : 'UPCOMING'),
                isCurrent: shouldBeActive,
                createdBy: userId,
                notes: 'Automatically generated from Academic Calendar Session Setup',
            }, { transaction: t });
        }

        await t.commit();
        return academicYear;
    } catch (err) {
        await t.rollback();
        throw err;
    }
};

/**
 * Get all Academic Years ordered chronologically
 */
export const getAllAcademicYears = async () => {
    return await AcademicYear.findAll({
        order: [['start_date', 'DESC']],
    });
};

/**
 * Get the currently active Academic Year
 */
export const getCurrentAcademicYear = async () => {
    let current = await AcademicYear.findOne({
        where: { isCurrent: true },
    });

    // Fallback: If not explicitly marked as isCurrent, look for ACTIVE status
    if (!current) {
        current = await AcademicYear.findOne({
            where: { status: 'ACTIVE' },
        });
    }

    // Fallback 2: Look for date containing today
    if (!current) {
        const todayStr = new Date().toISOString().split('T')[0];
        current = await AcademicYear.findOne({
            where: {
                startDate: { [Op.lte]: todayStr },
                endDate: { [Op.gte]: todayStr },
            },
            order: [['start_date', 'DESC']],
        });
    }

    return current;
};

/**
 * Manually activate an Academic Year with strict lifecycle rules:
 * - Mark the selected year as ACTIVE and isCurrent = true
 * - All other years become isCurrent = false
 * - Previously active years transition to COMPLETED
 * - Wrapped in a database transaction
 */
export const activateAcademicYear = async (id, userId = null) => {
    const t = await sequelize.transaction();
    try {
        const targetYear = await AcademicYear.findByPk(id, { transaction: t });
        if (!targetYear) {
            throw new Error('Academic year not found');
        }

        // 1. Transition existing active year(s) to COMPLETED
        await AcademicYear.update(
            {
                isCurrent: false,
                status: 'COMPLETED',
            },
            {
                where: {
                    id: { [Op.ne]: id },
                    [Op.or]: [
                        { isCurrent: true },
                        { status: 'ACTIVE' },
                    ],
                },
                transaction: t,
            }
        );

        // 2. Activate target year
        await targetYear.update(
            {
                isCurrent: true,
                status: 'ACTIVE',
            },
            { transaction: t }
        );

        await t.commit();

        const { invalidateSessionCache } = await import('../middlewares/sessionContext.js');
        await invalidateSessionCache();
        await recordAuditLog({
            actorUserId: userId,
            action: 'ACADEMIC_SESSION_ACTIVATED',
            entityType: 'AcademicYear',
            entityId: targetYear.id,
            academicYearId: targetYear.id,
            summary: { name: targetYear.name, status: 'ACTIVE' },
        });

        return targetYear;
    } catch (err) {
        await t.rollback();
        throw err;
    }
};

/**
 * Update academic year metadata (label / notes)
 */
export const updateAcademicYear = async (id, { name, notes }, userId = null) => {
    const year = await AcademicYear.findByPk(id);
    if (!year) {
        throw new Error('Academic year not found');
    }

    if (name && name !== year.name) {
        // Check uniqueness
        const existing = await AcademicYear.findOne({ where: { name } });
        if (existing && existing.id !== id) {
            throw new Error(`Academic year with name "${name}" already exists`);
        }
        year.name = name;
    }

    if (notes !== undefined) {
        year.notes = notes;
    }

    await year.save();
    return year;
};

/**
 * Create a new academic session with optional non-transactional setup carry-forward.
 */
export const createAcademicYear = async ({
    name,
    startDate,
    endDate,
    notes = null,
    activate = false,
    carryForwardClassrooms = false,
    sourceAcademicYearId = null,
}, userId = null) => {
    const start = new Date(startDate);
    const end = new Date(endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start >= end) {
        throw new Error('startDate must be strictly before endDate');
    }

    const existing = await AcademicYear.findOne({ where: { name } });
    if (existing) {
        throw new Error(`Academic session "${name}" already exists`);
    }

    const created = await sequelize.transaction(async (transaction) => {
        if (activate) {
            await AcademicYear.update({ isCurrent: false }, { where: {}, transaction });
        }

        const year = await AcademicYear.create({
            name,
            startDate,
            endDate,
            notes,
            status: activate ? 'ACTIVE' : 'UPCOMING',
            isCurrent: Boolean(activate),
            createdBy: userId,
        }, { transaction });

        if (carryForwardClassrooms && sourceAcademicYearId) {
            const sourceClassrooms = await Classroom.findAll({
                where: { academicYearId: sourceAcademicYearId },
                raw: true,
                transaction,
            });
            if (sourceClassrooms.length > 0) {
                await Classroom.bulkCreate(
                    sourceClassrooms.map((c) => ({
                        name: c.name,
                        section: c.section,
                        academicYear: year.name,
                        academicYearId: year.id,
                        academicClassId: c.academic_class_id || c.academicClassId,
                        departmentId: c.department_id || c.departmentId,
                        roomNumber: c.room_number || c.roomNumber,
                        maxCapacity: c.max_capacity || c.maxCapacity,
                        status: 'ACTIVE',
                    })),
                    { transaction }
                );
            }
        }

        return year;
    });

    const { invalidateSessionCache } = await import('../middlewares/sessionContext.js');
    await invalidateSessionCache();
    logger.info(`[AcademicYear] Created session "${name}" (${created.id}) by user ${userId}`);
    return created;
};

const createServiceError = (message, statusCode = 400, details = null) => {
    const err = new Error(message);
    err.statusCode = statusCode;
    if (details) err.details = details;
    return err;
};

/**
 * Cascading delete of an inactive academic year and all session-scoped records.
 * Strictly preserves global/master tables (users, roles, students, teachers, subjects, etc.).
 */
export const deleteAcademicYear = async (
    id,
    { userId = null, password = '', confirmFinancialDeletion = false } = {}
) => {
    const year = await AcademicYear.findByPk(id);
    if (!year) {
        throw createServiceError('Academic year not found', 404);
    }

    if (year.isCurrent || year.status === 'ACTIVE') {
        throw createServiceError(
            'Cannot delete the currently active Academic Year. Activate another session first.',
            400
        );
    }

    if (!userId || !password) {
        throw createServiceError('Password confirmation is required to delete an academic session.', 400);
    }

    const actor = await User.findByPk(userId, { attributes: ['id', 'password'] });
    if (!actor || !(await bcrypt.compare(password, actor.password))) {
        throw createServiceError('Invalid password. Session deletion aborted.', 401);
    }

    const replacements = { yearId: year.id, yearName: year.name };
    const countQuery = async (sql) => {
        const rows = await sequelize.query(sql, { replacements, type: QueryTypes.SELECT });
        return Number(rows[0]?.cnt || 0);
    };

    const [invoiceCount, paymentCount, classroomCount, homeworkCount, examResultCount, attendanceCount] =
        await Promise.all([
            countQuery(`SELECT COUNT(*)::int AS cnt FROM "student_invoices" WHERE "academic_year_id" = :yearId`),
            countQuery(
                `SELECT COUNT(*)::int AS cnt FROM "fee_payments" WHERE "invoice_id" IN (SELECT "id" FROM "student_invoices" WHERE "academic_year_id" = :yearId)`
            ),
            countQuery(`SELECT COUNT(*)::int AS cnt FROM "classrooms" WHERE "academic_year_id" = :yearId`),
            countQuery(`SELECT COUNT(*)::int AS cnt FROM "homeworks" WHERE "academic_year_id" = :yearId`),
            countQuery(
                `SELECT COUNT(*)::int AS cnt FROM "exam_results" WHERE "exam_id" IN (SELECT "id" FROM "exams" WHERE "exam_schedule_id" IN (SELECT "id" FROM "exam_schedules" WHERE "academic_year_id" = :yearId) OR "classroom_id" IN (SELECT "id" FROM "classrooms" WHERE "academic_year_id" = :yearId))`
            ),
            countQuery(`SELECT COUNT(*)::int AS cnt FROM "student_attendance" WHERE "academic_year_id" = :yearId`),
        ]);

    const counts = {
        invoices: invoiceCount,
        payments: paymentCount,
        classrooms: classroomCount,
        homeworks: homeworkCount,
        examResults: examResultCount,
        attendance: attendanceCount,
    };

    if ((invoiceCount > 0 || paymentCount > 0) && !confirmFinancialDeletion) {
        throw createServiceError(
            `This session has ${invoiceCount} invoice(s) and ${paymentCount} payment(s). Confirm financial deletion to proceed.`,
            409,
            { requiresFinancialConfirmation: true, counts }
        );
    }

    const deletedCounts = {};

    await sequelize.transaction(async (transaction) => {
        const execDelete = async (key, sql) => {
            const [, meta] = await sequelize.query(sql, { replacements, transaction });
            deletedCounts[key] = meta?.rowCount ?? 0;
        };

        // 1. Fee children -> fee parents
        await execDelete(
            'fee_reminder_logs',
            `DELETE FROM "fee_reminder_logs" WHERE "invoice_id" IN (SELECT "id" FROM "student_invoices" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'fee_payments',
            `DELETE FROM "fee_payments" WHERE "invoice_id" IN (SELECT "id" FROM "student_invoices" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'student_invoice_installments',
            `DELETE FROM "student_invoice_installments" WHERE "invoice_id" IN (SELECT "id" FROM "student_invoices" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'student_invoice_items',
            `DELETE FROM "student_invoice_items" WHERE "invoice_id" IN (SELECT "id" FROM "student_invoices" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'student_invoices',
            `DELETE FROM "student_invoices" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'student_concessions',
            `DELETE FROM "student_concessions" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'fee_structure_items',
            `DELETE FROM "fee_structure_items" WHERE "fee_structure_id" IN (SELECT "id" FROM "fee_structures" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'fee_structures',
            `DELETE FROM "fee_structures" WHERE "academic_year_id" = :yearId`
        );

        // 2. Homework & Exams
        await execDelete(
            'homework_submissions',
            `DELETE FROM "homework_submissions" WHERE "homework_id" IN (SELECT "id" FROM "homeworks" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'homeworks',
            `DELETE FROM "homeworks" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'exam_results',
            `DELETE FROM "exam_results" WHERE "exam_id" IN (SELECT "id" FROM "exams" WHERE "exam_schedule_id" IN (SELECT "id" FROM "exam_schedules" WHERE "academic_year_id" = :yearId) OR "classroom_id" IN (SELECT "id" FROM "classrooms" WHERE "academic_year_id" = :yearId))`
        );
        await execDelete(
            'exams',
            `DELETE FROM "exams" WHERE "exam_schedule_id" IN (SELECT "id" FROM "exam_schedules" WHERE "academic_year_id" = :yearId) OR "classroom_id" IN (SELECT "id" FROM "classrooms" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'exam_schedules',
            `DELETE FROM "exam_schedules" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'test_exam_configs',
            `DELETE FROM "test_exam_configs" WHERE "academic_year" = :yearName`
        );

        // 3. Attendance, Timetables & Calendar
        await execDelete(
            'student_attendance',
            `DELETE FROM "student_attendance" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'timetable_substitutes',
            `DELETE FROM "timetable_substitutes" WHERE "timetable_id" IN (SELECT "id" FROM "timetables" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'timetables',
            `DELETE FROM "timetables" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'calendar_events',
            `DELETE FROM "calendar_events" WHERE "academic_year_id" = :yearId`
        );

        // 4. Leaves & Requests
        await execDelete(
            'teacher_leave_accruals',
            `DELETE FROM "teacher_leave_accruals" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'teacher_leave_requests',
            `DELETE FROM "teacher_leave_requests" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'teacher_leave_balances',
            `DELETE FROM "teacher_leave_balances" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'leave_rules',
            `DELETE FROM "leave_rules" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'student_leave_requests',
            `DELETE FROM "student_leave_requests" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'student_profile_correction_requests',
            `DELETE FROM "student_profile_correction_requests" WHERE "academic_year_id" = :yearId`
        );

        // 5. Classrooms & Session History
        await execDelete(
            'classroom_remarks',
            `DELETE FROM "classroom_remarks" WHERE "classroom_id" IN (SELECT "id" FROM "classrooms" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'classroom_subjects',
            `DELETE FROM "classroom_subjects" WHERE "classroom_id" IN (SELECT "id" FROM "classrooms" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'classroom_periods',
            `DELETE FROM "classroom_periods" WHERE "classroom_id" IN (SELECT "id" FROM "classrooms" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'classroom_students',
            `DELETE FROM "classroom_students" WHERE "academic_year_id" = :yearId OR "classroom_id" IN (SELECT "id" FROM "classrooms" WHERE "academic_year_id" = :yearId)`
        );
        await execDelete(
            'classrooms',
            `DELETE FROM "classrooms" WHERE "academic_year_id" = :yearId`
        );
        await execDelete(
            'student_academic_histories',
            `DELETE FROM "student_academic_histories" WHERE "academic_year" = :yearName`
        );

        // 6. Academic Year row
        await year.destroy({ force: true, transaction });
        deletedCounts.academic_years = 1;
    });

    const { invalidateSessionCache } = await import('../middlewares/sessionContext.js');
    await invalidateSessionCache();

    await recordAuditLog({
        actorUserId: userId,
        action: 'ACADEMIC_SESSION_DELETED',
        entityType: 'AcademicYear',
        entityId: year.id,
        academicYearId: null,
        summary: { sessionName: year.name, deletedCounts },
    });

    return {
        success: true,
        sessionId: year.id,
        sessionName: year.name,
        deletedCounts,
    };
};
