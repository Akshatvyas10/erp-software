'use strict';

import { Op } from 'sequelize';
import db from '../models/index.js';
import { applyTenantWhere } from '../utils/tenantScope.js';

const {
    Student,
    Teacher,
    User,
    TeacherLeaveRequest,
    StudentLeaveRequest,
    AcademicYear,
    ClassroomStudent,
    Classroom,
} = db;

/**
 * Computes institutional dashboard metrics isolated by tenant and academicYearId.
 */
export const getDashboardStats = async ({ tenantId = null, academicYearId = null } = {}) => {
    let targetYearName = null;
    if (academicYearId) {
        const yr = await AcademicYear.findByPk(academicYearId, { attributes: ['id', 'name'], raw: true });
        targetYearName = yr?.name || null;
    }

    const studentWhere = applyTenantWhere({ status: 'ACTIVE' }, tenantId);

    // If scoped to an academic year with classroom enrollments, count active students in that year
    const studentCountPromise = targetYearName
        ? ClassroomStudent.count({
            distinct: true,
            col: 'student_id',
            include: [{
                model: Classroom,
                as: 'classroom',
                attributes: [],
                where: applyTenantWhere({ academicYear: targetYearName }, tenantId),
                required: true,
            }],
        }).then(async (enrolledCount) => (enrolledCount > 0 ? enrolledCount : Student.count({ where: studentWhere })))
        : Student.count({ where: studentWhere });

    const [totalStudents, totalTeachers, totalUsers, pendingTeacherLeaves, pendingStudentLeaves] = await Promise.all([
        studentCountPromise,
        Teacher.count({ where: applyTenantWhere({}, tenantId) }),
        User.count({ where: applyTenantWhere({ isActive: true }, tenantId) }),
        TeacherLeaveRequest
            ? TeacherLeaveRequest.count({
                where: {
                    status: 'PENDING',
                    ...(academicYearId ? { academicYearId } : {}),
                },
            })
            : 0,
        StudentLeaveRequest
            ? StudentLeaveRequest.count({ where: { status: 'PENDING' } })
            : 0,
    ]);

    return {
        totalStudents,
        totalTeachers,
        totalUsers,
        pendingLeaves: (pendingTeacherLeaves || 0) + (pendingStudentLeaves || 0),
        academicYearId: academicYearId || null,
        academicYearName: targetYearName,
    };
};

export default { getDashboardStats };

