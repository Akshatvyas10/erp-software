import db from '../models/index.js';
const { AcademicYear, Classroom, StudentAcademicHistory, sequelize } = db;
import { Op } from 'sequelize';
import logger from '../utils/logger.js';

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

/**
 * Delete academic year with safety guard:
 * Prevent deleting if active or if any operational/financial records reference it.
 */
export const deleteAcademicYear = async (id, userId = null) => {
    const year = await AcademicYear.findByPk(id);
    if (!year) {
        throw new Error('Academic year not found');
    }

    if (year.isCurrent || year.status === 'ACTIVE') {
        throw new Error('Cannot delete the currently active Academic Year');
    }

    const classroomCount = await Classroom.count({ where: { academicYearId: year.id } });
    if (classroomCount > 0) {
        throw new Error(`Cannot delete academic year: ${classroomCount} classroom(s) are linked to it`);
    }

    const historyCount = await StudentAcademicHistory.count({ where: { academicYear: year.name } });
    if (historyCount > 0) {
        throw new Error(`Cannot delete academic year: ${historyCount} student academic record(s) are linked to it`);
    }

    const [invoiceCount] = await sequelize.query(
        `SELECT COUNT(*)::int AS cnt FROM "student_invoices" WHERE "academic_year_id" = :id AND "deleted_at" IS NULL`,
        { replacements: { id: year.id } }
    );
    if (invoiceCount[0]?.cnt > 0) {
        throw new Error(`Cannot delete academic year: ${invoiceCount[0].cnt} invoice(s) are linked to it`);
    }

    await sequelize.transaction(async (transaction) => {
        await year.destroy({ transaction });
    });

    const { invalidateSessionCache } = await import('../middlewares/sessionContext.js');
    await invalidateSessionCache();
    logger.warn(`[AcademicYear] Deleted session "${year.name}" (${year.id}) by user ${userId}`);
    return { success: true };
};
