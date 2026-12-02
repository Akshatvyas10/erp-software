'use strict';

import { Op } from 'sequelize';
import db from '../models/index.js';
import ApiError from './ApiError.js';
import { assertStudentOwnership } from './studentOwnership.js';

const { Classroom, ClassroomSubject, Department } = db;

export const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000001';

/**
 * Extracts multi-tenant and academic-year isolation context from the request.
 */
export const getIsolationContext = (req) => {
    const tenantId = req.tenantContext?.tenantId || req.user?.tenantId || null;
    const academicYearId = req.tenantContext?.academicYearId || req.query?.academicYearId || req.body?.academicYearId || null;
    return { tenantId, academicYearId };
};

/**
 * Applies optional tenantId / academicYearId conditions cleanly onto a Sequelize `where` object.
 * Preserves backward compatibility for legacy single-tenant rows where `tenant_id` is NULL.
 */
export const applyTenantWhere = (where = {}, tenantId = null) => {
    if (!tenantId) return where;
    return {
        ...where,
        [Op.or]: [
            { tenantId },
            { tenantId: null },
        ],
    };
};

/**
 * Resolves accessible classroom IDs for a Teacher (class teacher, HOD, or subject teacher).
 */
export const getTeacherAssignedClassroomIds = async (teacherId) => {
    if (!teacherId) return [];

    const [classTeacherRooms, subjectRooms, headedDepartments] = await Promise.all([
        Classroom.findAll({ where: { classTeacherId: teacherId }, attributes: ['id'], raw: true }),
        ClassroomSubject.findAll({ where: { teacherId }, attributes: ['classroomId'], raw: true }),
        Department.findAll({ where: { headId: teacherId }, attributes: ['id'], raw: true }),
    ]);

    const ids = new Set([
        ...classTeacherRooms.map((c) => c.id),
        ...subjectRooms.map((s) => s.classroomId),
    ]);

    if (headedDepartments.length > 0) {
        const deptIds = headedDepartments.map((d) => d.id);
        const deptRooms = await Classroom.findAll({
            where: { departmentId: { [Op.in]: deptIds } },
            attributes: ['id'],
            raw: true,
        });
        deptRooms.forEach((r) => ids.add(r.id));
    }

    return Array.from(ids);
};

/**
 * Enforces Level-2 ownership & classroom scope on any student-targeted endpoint (`GET /students/:id/*`).
 * - Super Admin / Admin / Principal / Accountant: Full access (within tenant)
 * - Teacher: Only students enrolled in classrooms assigned to that teacher
 * - Student / Parent: Only self or linked ward(s)
 */
export const assertStudentRecordAccess = async (req, targetStudentId) => {
    if (!req.user) {
        throw new ApiError(401, 'Authentication required');
    }
    if (!targetStudentId) {
        throw new ApiError(400, 'Student ID is required');
    }

    const roleNames = (req.userRoles || []).map((r) => String(r).toLowerCase());
    const isPrivileged = roleNames.some((r) =>
        ['super_admin', 'admin', 'principal', 'accountant'].includes(r)
    );
    if (isPrivileged) {
        return true;
    }

    if (roleNames.includes('teacher') && req.user.teacherId) {
        const classroomIds = await getTeacherAssignedClassroomIds(req.user.teacherId);
        if (classroomIds.length === 0) {
            throw new ApiError(403, 'Forbidden: You are not assigned to any classroom');
        }
        const enrollmentCount = await db.ClassroomStudent.count({
            where: {
                studentId: targetStudentId,
                classroomId: { [Op.in]: classroomIds },
            },
        });
        if (enrollmentCount > 0) {
            return true;
        }
        throw new ApiError(403, 'Forbidden: Student is not enrolled in any of your assigned classrooms');
    }

    // Student / Parent / Guardian fallback
    return assertStudentOwnership(req.user, targetStudentId, req.userRoles);
};

