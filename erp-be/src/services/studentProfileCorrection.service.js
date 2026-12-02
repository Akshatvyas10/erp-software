'use strict';

import db from '../models/index.js';
import StudentProfileCorrectionRequest from '../models/StudentProfileCorrectionRequest.js';
import ApiError from '../utils/ApiError.js';
import { hasPermission } from './permissionService.js';

const { Student, User, AcademicYear, Role, Permission } = db;
const CorrectionModel = StudentProfileCorrectionRequest;

export const ALLOWED_CORRECTION_FIELDS = [
    { key: 'bloodGroup', label: 'Blood Group', description: 'Emergency medical identification' },
    { key: 'emergencyContact', label: 'Emergency Contact Phone', description: 'Primary contact for medical alerts' },
    { key: 'currentAddress', label: 'Residential Address', description: 'Official registered address for transport & correspondence' },
    { key: 'medicalNotes', label: 'Medical Notes & Allergies', description: 'Special dietary, allergy, or medical requirements' },
    { key: 'dob', label: 'Date of Birth', description: 'Requires supporting birth certificate or statutory proof' },
];

export const LOCKED_SYSTEM_FIELDS = [
    { key: 'admissionNumber', label: 'Admission Number', reason: 'Fixed statutory ledger identifier' },
    { key: 'rollNumber', label: 'Roll Number', reason: 'Assigned automatically per classroom section register' },
    { key: 'className', label: 'Class / Grade', reason: 'Controlled by annual academic promotion engine' },
    { key: 'section', label: 'Class Section', reason: 'Controlled by institutional administration' },
    { key: 'academicYear', label: 'Academic Session', reason: 'System academic session parameter' },
    { key: 'fullName', label: 'Legal Student Name', reason: 'Requires formal administrative Gazette / Aadhar re-verification' },
];

/**
 * Checks if the user has explicit permission to request profile updates/corrections.
 * Enforces strict default-deny (`false`) unless granted via RBAC (`portal:profile_correction`,
 * `students:update`, `students:manage`, `all:manage`) or privileged admin role.
 */
export const checkProfileCorrectionPermission = async (user, userRoles = []) => {
    if (!user || !user.id) return false;

    const roleNames = [
        ...(Array.isArray(userRoles) ? userRoles : []),
        ...(Array.isArray(user.roles) ? user.roles : []),
        ...(Array.isArray(user.Roles) ? user.Roles : []),
    ].map((r) => (typeof r === 'string' ? r : r?.name || '').toLowerCase());

    if (roleNames.includes('super_admin') || roleNames.includes('admin')) {
        return true;
    }

    // Check centralized cached permission store first
    const [canCorrectPortal, canUpdateStudent] = await Promise.all([
        hasPermission(user.id, 'portal', 'profile_correction'),
        hasPermission(user.id, 'students', 'update'),
    ]);

    if (canCorrectPortal || canUpdateStudent) {
        return true;
    }

    // Double-check DB directly in case permission cache was recently updated or bypassed in tests
    const dbUser = await User.findByPk(user.id, {
        attributes: ['id'],
        include: [{
            model: Role,
            as: 'Roles',
            attributes: ['id', 'name'],
            through: { attributes: [] },
            include: [{
                model: Permission,
                as: 'Permissions',
                attributes: ['name'],
                through: { attributes: [] },
            }],
        }],
    });

    if (!dbUser) return false;

    for (const role of dbUser.Roles || []) {
        const rName = String(role.name || '').toLowerCase();
        if (rName === 'super_admin' || rName === 'admin') {
            return true;
        }
        for (const perm of role.Permissions || []) {
            if (
                perm.name === 'portal:profile_correction' ||
                perm.name === 'students:update' ||
                perm.name === 'students:manage' ||
                perm.name === 'all:manage'
            ) {
                return true;
            }
        }
    }

    return false;
};

/**
 * Fetch profile correction metadata, permissions, allowed fields, and locked fields.
 */
export const getCorrectionConfig = async (user, userRoles = []) => {
    const hasEditPermission = await checkProfileCorrectionPermission(user, userRoles);
    return {
        canRequestCorrection: hasEditPermission,
        allowedFields: ALLOWED_CORRECTION_FIELDS,
        lockedFields: LOCKED_SYSTEM_FIELDS,
        maxPendingRequestsAllowed: 3,
    };
};

/**
 * Create a new profile correction request with validation, ownership check, and change tracking.
 */
export const createCorrectionRequest = async ({ studentId, userId, academicYearId, changes, reason, supportingDocumentUrl }) => {
    if (!changes || typeof changes !== 'object' || Object.keys(changes).length === 0) {
        throw new ApiError(400, 'No field changes submitted.');
    }

    if (!reason || !reason.trim()) {
        throw new ApiError(400, 'A valid reason for data correction is mandatory.');
    }

    const student = await Student.findByPk(studentId);
    if (!student) {
        throw new ApiError(404, 'Student profile not found.');
    }

    const allowedKeys = ALLOWED_CORRECTION_FIELDS.map((f) => f.key);
    const requestedChanges = {};

    for (const [key, val] of Object.entries(changes)) {
        if (!allowedKeys.includes(key)) {
            throw new ApiError(403, `Field '${key}' is locked and cannot be edited by the student. Contact administration.`);
        }

        let currentValue = '';
        if (key === 'bloodGroup') currentValue = student.bloodGroup || '';
        else if (key === 'emergencyContact') currentValue = student.emergencyContact || student.guardianPhone || '';
        else if (key === 'currentAddress') currentValue = student.currentAddress || student.permanentAddress || '';
        else if (key === 'medicalNotes') currentValue = student.medicalNotes || '';
        else if (key === 'dob') currentValue = student.dateOfBirth ? new Date(student.dateOfBirth).toISOString().split('T')[0] : (student.dob || '');

        requestedChanges[key] = {
            currentValue: String(currentValue || ''),
            requestedValue: String(val || '').trim(),
        };
    }

    const pendingCount = await CorrectionModel.count({
        where: { studentId, status: 'PENDING' },
    });

    if (pendingCount >= 3) {
        throw new ApiError(400, 'You already have 3 pending correction requests awaiting administrative review. Please wait for them to be processed.');
    }

    let targetYearId = academicYearId;
    if (!targetYearId) {
        const activeYear = await AcademicYear.findOne({ where: { isCurrent: true }, attributes: ['id'], raw: true });
        targetYearId = activeYear ? activeYear.id : null;
    }

    return CorrectionModel.create({
        studentId,
        requestedByUserId: userId,
        academicYearId: targetYearId,
        requestedChanges,
        reason: reason.trim(),
        supportingDocumentUrl: supportingDocumentUrl || null,
        status: 'PENDING',
    });
};

/**
 * Fetch full change history of all correction requests submitted for a student.
 */
export const getStudentCorrectionHistory = async (studentId) => {
    return CorrectionModel.findAll({
        where: { studentId },
        include: [
            {
                model: User,
                as: 'requestedBy',
                attributes: ['id', 'firstName', 'lastName', 'email'],
            },
            {
                model: User,
                as: 'reviewedBy',
                attributes: ['id', 'firstName', 'lastName', 'email'],
            },
            {
                model: AcademicYear,
                as: 'academicYear',
                attributes: ['id', 'name', 'code'],
            },
        ],
        order: [['createdAt', 'DESC']],
    });
};
