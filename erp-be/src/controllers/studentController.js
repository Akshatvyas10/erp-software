'use strict';

import path from 'path';
import fs from 'fs';
import { Op, Sequelize, literal, fn, col } from 'sequelize';
import db from '../models/index.js';
const { Student, User, Role, Classroom, ClassroomStudent, Teacher, StudentAcademicHistory, PromotionLog, StudentProfileCorrectionRequest, StudentSibling, ParentStudent } = db;
import bcrypt from 'bcryptjs';
import { recordAuditLog } from '../services/audit.service.js';
import { success, error } from '../utils/apiResponse.js';
import { parsePagination } from '../utils/pagination.js';
import permissionEmitter from '../events/permissionEmitter.js';
import { buildPhotoUrl } from '../middlewares/uploadMiddleware.js';
import logger from '../utils/logger.js';
import { getAccessibleStudentIdsForUser } from '../utils/studentOwnership.js';
import { assertStudentRecordAccess, getTeacherAssignedClassroomIds } from '../utils/tenantScope.js';
import {
    sendStudentEnrollmentWelcomeEmail,
    sendParentEnrollmentWelcomeEmail,
} from '../services/email.service.js';
import { generateTransferCertificatePdfStream } from '../utils/transferCertificatePdf.js';
import {
    softDeleteStudentRecord,
    getStudentAcademicHistoryData,
    getTransferCertificateData,
    getStudentExamResultsService,
    getStudentAttendanceService,
} from '../services/student.service.js';

// ─── Shared eager-load: always join the user account ─────────────────────────
const studentWithAccount = {
    include: [
        {
            model: User,
            as: 'account',
            attributes: [
                'id', 'userId', 'email', 'firstName', 'lastName',
                'isActive', 'lastLoginAt',
            ],
        },
    ],
};

// ─── Rich include used on the single-record GET ───────────────────────────────
const studentFullInclude = {
    include: [
        {
            model: User,
            as: 'account',
            attributes: [
                'id', 'userId', 'email', 'firstName', 'lastName',
                'isActive', 'lastLoginAt', 'phone', 'gender', 'dob',
            ],
        },
        {
            model: ClassroomStudent,
            as: 'classroomEnrollments',
            required: false,
            include: [
                {
                    model: Classroom,
                    as: 'classroom',
                    attributes: ['id', 'name', 'section', 'academicYear', 'status', 'roomNumber', 'buildingBlock'],
                    include: [
                        {
                            model: Teacher,
                            as: 'classTeacher',
                            include: [
                                {
                                    model: User,
                                    as: 'account',
                                    attributes: ['firstName', 'lastName', 'email', 'phone'],
                                },
                            ],
                        },
                    ],
                },
            ],
        },
        {
            model: StudentProfileCorrectionRequest,
            as: 'correctionRequests',
            required: false,
            limit: 5,
            order: [['createdAt', 'DESC']],
        },
    ],
};

// =============================================================================
// HELPER — Auto-generate ERP internal student ID  ("STU-00001")
// =============================================================================
const generateStudentId = async (t) => {
    const [results] = await db.sequelize.query("SELECT nextval('erp_student_id_seq') as seq", { transaction: t });
    return `STU-${String(results[0].seq).padStart(5, '0')}`;
};

// =============================================================================
// HELPER — Auto-generate ERP user login ID  ("ERP-00002")
// =============================================================================
const generateUserId = async (t) => {
    const [results] = await db.sequelize.query("SELECT nextval('erp_user_id_seq') as seq", { transaction: t });
    return `ERP-${String(results[0].seq).padStart(5, '0')}`;
};

// =============================================================================
// HELPER — Auto-generate collision-safe admission number  ("ADM-2026-0004")
// Ensures sequence synchronization, checks paranoid soft-deletes, retries on conflict
// =============================================================================
const generateUniqueAdmissionNumber = async (t) => {
    const year = new Date().getFullYear();
    const maxRetries = 5;

    for (let attempt = 0; attempt < maxRetries; attempt++) {
        const [seqRes] = await db.sequelize.query("SELECT nextval('student_adm_seq') as seq", { transaction: t });
        const seqVal = seqRes[0]?.seq;
        const candidate = `ADM-${year}-${String(seqVal).padStart(4, '0')}`;

        // Verify uniqueness against both active and soft-deleted records (paranoid: false)
        const conflict = await Student.findOne({
            where: { admissionNumber: candidate },
            paranoid: false,
            transaction: t,
        });

        if (!conflict) {
            return candidate;
        }

        logger.warn(`[Student Admission] Candidate ${candidate} already exists (active or soft-deleted). Advancing sequence...`);
    }

    // Sequence is behind existing data in DB; sync sequence to MAX(seq) + 1
    const [maxRes] = await db.sequelize.query(
        `SELECT MAX(CAST(SUBSTRING(admission_number FROM 'ADM-[0-9]{4}-([0-9]+)') AS INTEGER)) as max_seq 
         FROM students 
         WHERE admission_number ~ '^ADM-[0-9]{4}-[0-9]+$'`,
        { transaction: t }
    );

    const highestSeq = parseInt(maxRes[0]?.max_seq, 10) || 100;
    const nextSeq = highestSeq + 1;
    await db.sequelize.query("SELECT setval('student_adm_seq', :nextSeq, true)", {
        replacements: { nextSeq },
        transaction: t,
    });

    const finalCandidate = `ADM-${year}-${String(nextSeq).padStart(4, '0')}`;
    logger.info(`[Student Admission] Resynced student_adm_seq to ${nextSeq}. Generated: ${finalCandidate}`);
    return finalCandidate;
};

// =============================================================================
// GET /api/students
// Offset pagination · search · classroom filter · status filter
// =============================================================================
const listStudents = async (req, res, next) => {
    try {
        const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 20, maxLimit: 1000 });
        const search = (req.query.search || '').trim();
        const status = req.query.status || '';
        const classroomId = req.query.classroomId || '';

        const studentWhere = {};
        if (status) studentWhere.status = status;

        // Combine Student and Account (User) search terms using nested field references
        if (search) {
            studentWhere[Op.or] = [
                { studentId: { [Op.iLike]: `%${search}%` } },
                { admissionNumber: { [Op.iLike]: `%${search}%` } },
                { '$account.first_name$': { [Op.iLike]: `%${search}%` } },
                { '$account.last_name$': { [Op.iLike]: `%${search}%` } },
                { '$account.email$': { [Op.iLike]: `%${search}%` } },
                { '$account.user_id$': { [Op.iLike]: `%${search}%` } },
                Sequelize.where(
                    fn('concat', col('account.first_name'), ' ', col('account.last_name')),
                    { [Op.iLike]: `%${search}%` }
                ),
            ];
        }

        // Scope guard for listStudents: restrict non-admin roles to authorized students
        const roleNames = (req.userRoles || []).map((r) => String(r).toLowerCase());
        const isPrivileged = roleNames.some((r) =>
            ['super_admin', 'admin', 'principal', 'accountant'].includes(r)
        );

        let scopedIds = null;
        if (!isPrivileged) {
            if (roleNames.includes('teacher') && req.user?.teacherId) {
                const teacherRoomIds = await getTeacherAssignedClassroomIds(req.user.teacherId);
                if (teacherRoomIds.length === 0) {
                    return success(res, { students: [], pagination: { total: 0, page, limit, pages: 0 } });
                }
                const roomEnrollments = await ClassroomStudent.findAll({
                    where: { classroomId: { [Op.in]: teacherRoomIds } },
                    attributes: ['studentId'],
                    raw: true,
                });
                scopedIds = [...new Set(roomEnrollments.map((e) => e.studentId))];
            } else {
                scopedIds = await getAccessibleStudentIdsForUser(req.user, req.userRoles);
            }

            if (Array.isArray(scopedIds) && scopedIds.length === 0) {
                return success(res, { students: [], pagination: { total: 0, page, limit, pages: 0 } });
            }
        }

        // Classroom pre-filter
        if (classroomId) {
            const enrollments = await ClassroomStudent.findAll({
                where: { classroomId },
                attributes: ['studentId'],
                raw: true,
            });
            let ids = enrollments.map((e) => e.studentId);
            if (Array.isArray(scopedIds)) {
                const allowedSet = new Set(scopedIds);
                ids = ids.filter((sid) => allowedSet.has(sid));
            }
            if (ids.length === 0) {
                return success(res, {
                    students: [],
                    pagination: { total: 0, page, limit, pages: 0 },
                });
            }
            studentWhere.id = { [Op.in]: ids };
        } else if (Array.isArray(scopedIds)) {
            studentWhere.id = { [Op.in]: scopedIds };
        }

        const { count, rows } = await Student.findAndCountAll({
            where: studentWhere,
            include: [
                {
                    model: User,
                    as: 'account',
                    attributes: ['id', 'userId', 'email', 'firstName', 'lastName', 'isActive'],
                    required: true, // required because student always has an account and we filter on it
                },
                {
                    model: ClassroomStudent,
                    as: 'classroomEnrollments',
                    required: false,
                    include: [
                        {
                            model: Classroom,
                            as: 'classroom',
                            attributes: ['id', 'name', 'section', 'academicYear', 'status'],
                        },
                    ],
                },
            ],
            limit,
            offset,
            order: [['created_at', 'DESC']],
            distinct: true,
        });

        return success(res, {
            students: rows,
            pagination: { total: count, page, limit, pages: Math.ceil(count / limit) },
        });
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// GET /api/students/:id  — full detail with classroom enrollment
// =============================================================================
const getStudent = async (req, res, next) => {
    try {
        await assertStudentRecordAccess(req, req.params.id);
        const student = await Student.findByPk(req.params.id, studentFullInclude);
        if (!student) return error(res, 'Student not found', 404);
        return success(res, { student });
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// GET /api/students/me
// =============================================================================
const getMyStudentProfile = async (req, res, next) => {
    try {
        const student = await Student.findOne({
            where: { userId: req.user.id },
            ...studentFullInclude,
        });
        if (!student) return error(res, 'Student profile not found', 404);
        return success(res, { student });
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// POST /api/students
// Transaction pipeline:
//   1. Generate admission number (year-scoped counter)
//   2. Generate ERP userId & studentId
//   3. Create users row + hash password
//   4. Assign 'student' role
//   5. Create students profile row
//   6. Optionally write classroom_students junction row (if classroomId provided)
//   7. Attach profile photo path from multer (if file uploaded)
// =============================================================================
const createStudent = async (req, res, next) => {
    const t = await Student.sequelize.transaction();
    try {
        const {
            email, password, firstName, lastName,
            admissionNumber, rollNumber, grade, section,
            dateOfBirth, gender, bloodGroup, medicalNotes,
            permanentAddress, currentAddress,
            transportationMode,
            guardianName, guardianRelationship, guardianPhone, guardianEmail,
            governmentId, feeQuota,
            previousSchoolDetails, transferCertificateUrl,
            status,
            customFieldResponses,
            classroomId,
        } = req.body;

        // ── 1. Year-scoped auto-generated admission number ──────────────────
        // Never allow frontend to override or introduce duplicates on creation
        const finalAdmissionNumber = await generateUniqueAdmissionNumber(t);

        // ── 2. Internal ERP identifiers ───────────────────────────────────────
        const erpUserId = await generateUserId(t);
        const erpStudentId = await generateStudentId(t);

        // ── 3. Profile photo (multer saves file before this runs) ─────────────
        const profilePhotoUrl = req.file
            ? buildPhotoUrl(req.file.filename)
            : null;

        // ── 4. Create user account ────────────────────────────────────────────
        const user = await User.create(
            { userId: erpUserId, email, password, firstName, lastName },
            { transaction: t }
        );

        // ── 5. Assign student role ────────────────────────────────────────────
        const studentRole = await Role.findOne({ where: { name: 'student' } });
        if (studentRole) await user.addRole(studentRole, { transaction: t });

        // ── 6. Create student profile ─────────────────────────────────────────
        const student = await Student.create(
            {
                userId: user.id,
                studentId: erpStudentId,
                admissionNumber: finalAdmissionNumber,
                dateOfBirth: dateOfBirth || null,
                gender: gender || null,
                bloodGroup: bloodGroup || null,
                medicalNotes: medicalNotes || null,
                profilePhotoUrl,                       // ← from multer or null
                permanentAddress: permanentAddress || null,
                currentAddress: currentAddress || null,
                transportationMode: transportationMode || 'WALKER',
                guardianName: guardianName || null,
                guardianRelationship: guardianRelationship || null,
                guardianPhone: guardianPhone || null,
                guardianEmail: guardianEmail || null,
                governmentId: governmentId || null,
                feeQuota: feeQuota || 'REGULAR',
                previousSchoolDetails: previousSchoolDetails || null,
                transferCertificateUrl: transferCertificateUrl || null,
                status: status || 'ACTIVE',
                customFieldResponses: customFieldResponses || {},
            },
            { transaction: t }
        );

        // ── 7. Conditional classroom junction ─────────────────────────────────
        if (classroomId) {
            const classroom = await Classroom.findByPk(classroomId, { transaction: t });
            if (!classroom) {
                await t.rollback();
                // Clean up uploaded file if classroom is invalid
                if (req.file) {
                    fs.unlink(req.file.path, () => { });
                }
                return error(res, 'Classroom not found', 404);
            }
            await ClassroomStudent.create(
                { classroomId, studentId: student.id, rollNumber: rollNumber || null },
                { transaction: t }
            );
        }

        await t.commit();

        // Warm permission cache
        permissionEmitter.emit('role:changed', { userId: user.id });

        setImmediate(async () => {
            try {
                const { notifyWelcomeCredentials } = await import('../services/notification.service.js');
                await notifyWelcomeCredentials({
                    email: user.email,
                    phone: student.guardianPhone || user.phone || null,
                    userName: `${user.firstName} ${user.lastName}`.trim() || 'Student',
                    roleName: 'Student',
                });
            } catch (_) {}
        });

        // ── 8. Safe Async Welcome Emails Dispatch ─────────────────────────────
        // Never await inside transaction; failures in SMTP must NOT fail enrollment API response
        const studentFullName = `${firstName} ${lastName}`.trim();
        (async () => {
            try {
                if (email) {
                    await sendStudentEnrollmentWelcomeEmail({
                        studentEmail: email,
                        studentName: studentFullName,
                        admissionNumber: finalAdmissionNumber,
                        erpUserId,
                        temporaryPassword: password || null,
                    });
                    logger.info(`[Student Enrollment] Welcome email sent to student (${email})`);
                }
            } catch (mailErr) {
                logger.error(`[Student Enrollment] Failed to send student welcome email to ${email}: ${mailErr.message}`);
            }

            try {
                if (guardianEmail) {
                    await sendParentEnrollmentWelcomeEmail({
                        guardianEmail,
                        guardianName,
                        studentName: studentFullName,
                        admissionNumber: finalAdmissionNumber,
                        studentEmail: email,
                    });
                    logger.info(`[Student Enrollment] Welcome email sent to guardian (${guardianEmail})`);
                }
            } catch (mailErr) {
                logger.error(`[Student Enrollment] Failed to send guardian welcome email to ${guardianEmail}: ${mailErr.message}`);
            }
        })().catch(err => {
            logger.error(`[Student Enrollment] Background email dispatcher error: ${err.message}`);
        });

        const result = await Student.findByPk(student.id, studentFullInclude);
        return success(res, { student: result }, 'Student enrolled successfully', 201);
    } catch (err) {
        await t.rollback();
        // Clean up file on transaction failure
        if (req.file) {
            fs.unlink(req.file.path, () => { });
        }
        if (err.name === 'SequelizeUniqueConstraintError') {
            const field = err.errors?.[0]?.path;
            if (field === 'unique_classroom_roll') {
                return error(res, `Roll number ${req.body.rollNumber} is already taken in this classroom.`, 400);
            }
            if (field === 'admission_number' || field === 'admissionNumber') {
                return error(res, 'Admission number conflict occurred during registration. Please re-submit.', 409);
            }
            if (field === 'email') {
                return error(res, 'A user with this email address already exists in the system.', 409);
            }
        }
        next(err);
    }
};

// =============================================================================
// PUT /api/students/:id
// Handles optional new photo upload; replaces old file if one existed.
// =============================================================================
const updateStudent = async (req, res, next) => {
    const t = await Student.sequelize.transaction();
    try {
        const student = await Student.findByPk(req.params.id, { include: ['account'], transaction: t });
        if (!student) {
            await t.rollback();
            // Clean up uploaded file if student not found
            if (req.file) fs.unlink(req.file.path, () => { });
            return error(res, 'Student not found', 404);
        }

        // ── User-level fields ─────────────────────────────────────────────────
        const { firstName, lastName, email, isActive } = req.body;
        const accountUpdates = {};
        if (firstName !== undefined) accountUpdates.firstName = firstName;
        if (lastName !== undefined) accountUpdates.lastName = lastName;
        if (email !== undefined) accountUpdates.email = email;
        if (isActive !== undefined) accountUpdates.isActive = isActive;
        if (Object.keys(accountUpdates).length) {
            await student.account.update(accountUpdates, { transaction: t });
        }

        // ── Student-level fields ──────────────────────────────────────────────
        const allowedFields = [
            'admissionNumber', 'dateOfBirth',
            'gender', 'bloodGroup', 'medicalNotes',
            'permanentAddress', 'currentAddress', 'transportationMode',
            'guardianName', 'guardianRelationship', 'guardianPhone', 'guardianEmail',
            'governmentId', 'feeQuota', 'previousSchoolDetails',
            'transferCertificateUrl', 'status', 'customFieldResponses', // ← new
        ];
        const studentUpdates = {};
        for (const key of allowedFields) {
            if (req.body[key] !== undefined) studentUpdates[key] = req.body[key];
        }

        // ── Photo replacement ─────────────────────────────────────────────────
        if (req.file) {
            // Delete old file from disk if it's a local path
            if (
                student.profilePhotoUrl &&
                student.profilePhotoUrl.startsWith('/uploads/')
            ) {
                const oldPath = path.join(
                    process.cwd(), 'public', student.profilePhotoUrl
                );
                fs.unlink(oldPath, () => { }); // non-blocking; ignore missing file
            }
            studentUpdates.profilePhotoUrl = buildPhotoUrl(req.file.filename);
        }

        if (Object.keys(studentUpdates).length) {
            await student.update(studentUpdates, { transaction: t });
        }

        // ── Classroom / Roll Number updates ──────────────────────────────────
        const { classroomId, rollNumber } = req.body;
        if (classroomId !== undefined || rollNumber !== undefined) {
            const enrollment = await ClassroomStudent.findOne({ where: { studentId: student.id }, transaction: t });
            if (enrollment) {
                const enrollmentUpdates = {};
                if (classroomId !== undefined) enrollmentUpdates.classroomId = classroomId || null;
                if (rollNumber !== undefined) enrollmentUpdates.rollNumber = rollNumber || null;
                
                if (enrollmentUpdates.classroomId === null) {
                    await enrollment.destroy({ transaction: t });
                } else if (Object.keys(enrollmentUpdates).length > 0) {
                    await enrollment.update(enrollmentUpdates, { transaction: t });
                }
            } else if (classroomId) {
                await ClassroomStudent.create({
                    studentId: student.id,
                    classroomId,
                    rollNumber: rollNumber || null
                }, { transaction: t });
            }
        }

        await t.commit();
        const updated = await Student.findByPk(student.id, studentFullInclude);
        return success(res, { student: updated }, 'Student updated');
    } catch (err) {
        await t.rollback();
        if (req.file) fs.unlink(req.file.path, () => { });
        if (err.name === 'SequelizeUniqueConstraintError' && err.errors?.[0]?.path === 'unique_classroom_roll') {
            return error(res, `Roll number ${req.body.rollNumber} is already taken in this classroom.`, 400);
        }
        next(err);
    }
};

// =============================================================================
// DELETE /api/students/:id
// =============================================================================
const deleteStudent = async (req, res, next) => {
    try {
        await softDeleteStudentRecord({ req, studentId: req.params.id });
        return success(res, null, 'Student deleted');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ── GET /api/students/:id/exam-results ──────────────────────────────────────────
const getStudentExamResults = async (req, res, next) => {
    try {
        const studentId = req.params.id;
        await assertStudentRecordAccess(req, studentId);
        const results = await getStudentExamResultsService({ studentId });
        return success(res, { results });
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// =============================================================================
// GET /api/students/:id/attendance — fetch daily attendance history
// =============================================================================
const getStudentAttendance = async (req, res, next) => {
    try {
        const { id: studentId } = req.params;
        await assertStudentRecordAccess(req, studentId);
        const data = await getStudentAttendanceService({
            studentId,
            limit: parseInt(req.query.limit, 10) || 30,
            startDate: req.query.startDate,
            endDate: req.query.endDate,
        });
        return success(res, data);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// =============================================================================
// GET /api/students/:id/academic-history
// Fetch complete past academic history and progression logs
// =============================================================================
const getStudentAcademicHistory = async (req, res, next) => {
    try {
        const studentId = req.params.id;
        await assertStudentRecordAccess(req, studentId);
        const data = await getStudentAcademicHistoryData({
            studentId,
            academicYear: req.query.academicYear,
            className: req.query.className,
        });
        return success(res, data);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

// ─── GET /api/students/:id/transfer-certificate/pdf ──────────────────────────
const downloadTransferCertificate = async (req, res, next) => {
    try {
        const studentId = req.params.id;
        const allowed = await assertStudentRecordAccess(req, studentId);
        if (!allowed) return error(res, 'Forbidden: You do not have access to this student record.', 403);

        const { student, school, classroom, logoBuffer } = await getTransferCertificateData({ studentId });
        const reason = typeof req.query.reason === 'string' && req.query.reason.trim()
            ? req.query.reason.trim()
            : 'Parent/Guardian Request / Higher Studies';

        const safeAdmission = String(student.admissionNumber || student.id).replace(/[^a-zA-Z0-9_-]/g, '_');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename="Transfer_Certificate_${safeAdmission}.pdf"`);

        const doc = generateTransferCertificatePdfStream({
            school,
            student,
            classroom,
            reason,
            logoBuffer,
        });
        doc.pipe(res);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

const listStudentSiblings = async (req, res, next) => {
    try {
        const studentId = req.params.id;
        const allowed = await assertStudentRecordAccess(req, studentId);
        if (!allowed) return error(res, 'Forbidden: You do not have access to this student record.', 403);

        const links = await StudentSibling.findAll({
            where: { studentId },
            include: [
                {
                    model: Student,
                    as: 'sibling',
                    attributes: ['id', 'studentId', 'admissionNumber', 'gender', 'guardianPhone'],
                    include: [
                        { model: User, as: 'account', attributes: ['id', 'firstName', 'lastName', 'email'] },
                        {
                            model: ClassroomStudent,
                            as: 'classroomEnrollments',
                            required: false,
                            include: [{ model: Classroom, as: 'classroom', attributes: ['id', 'name', 'section'] }],
                        },
                    ],
                },
            ],
            order: [['createdAt', 'ASC']],
        });

        return success(res, { siblings: links });
    } catch (err) { next(err); }
};

const linkStudentSibling = async (req, res, next) => {
    try {
        const studentId = req.params.id;
        const { siblingId, relation = 'Sibling' } = req.body;
        if (!siblingId) return error(res, 'siblingId is required', 400);
        if (studentId === siblingId) return error(res, 'A student cannot be linked as their own sibling.', 400);

        await db.sequelize.transaction(async (t) => {
            const [primary, target] = await Promise.all([
                Student.findByPk(studentId, { transaction: t }),
                Student.findByPk(siblingId, { transaction: t }),
            ]);
            if (!primary || !target) {
                const err = new Error('Student or sibling record not found.');
                err.statusCode = 404;
                throw err;
            }

            const existing = await StudentSibling.findOne({
                where: { studentId, siblingId },
                transaction: t,
            });
            if (existing) {
                const err = new Error('These students are already linked as siblings.');
                err.statusCode = 409;
                throw err;
            }

            const cleanRelation = String(relation || 'Sibling').trim().slice(0, 40);
            await StudentSibling.create({ studentId, siblingId, relation: cleanRelation }, { transaction: t });
            await StudentSibling.findOrCreate({
                where: { studentId: siblingId, siblingId: studentId },
                defaults: { relation: cleanRelation },
                transaction: t,
            });

            await recordAuditLog({
                actorUserId: req.user?.id,
                action: 'STUDENT_SIBLING_LINKED',
                entityType: 'StudentSibling',
                entityId: studentId,
                summary: { studentId, siblingId, relation: cleanRelation },
                req,
                transaction: t,
            });
        });

        return success(res, null, 'Sibling linked successfully', 201);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

const unlinkStudentSibling = async (req, res, next) => {
    try {
        const { id: studentId, siblingId } = req.params;
        await db.sequelize.transaction(async (t) => {
            await StudentSibling.destroy({
                where: {
                    [Op.or]: [
                        { studentId, siblingId },
                        { studentId: siblingId, siblingId: studentId },
                    ],
                },
                transaction: t,
            });
            await recordAuditLog({
                actorUserId: req.user?.id,
                action: 'STUDENT_SIBLING_UNLINKED',
                entityType: 'StudentSibling',
                entityId: studentId,
                summary: { studentId, siblingId },
                req,
                transaction: t,
            });
        });
        return success(res, null, 'Sibling link removed');
    } catch (err) { next(err); }
};

const createOrLinkParentAccount = async (req, res, next) => {
    try {
        const studentId = req.params.id;
        const { email, password, firstName, lastName, phone, relationship = 'Parent' } = req.body;
        if (!email) return error(res, 'Parent email is required', 400);

        const cleanEmail = String(email).trim().toLowerCase();

        const result = await db.sequelize.transaction(async (t) => {
            const student = await Student.findByPk(studentId, { transaction: t });
            if (!student) {
                const err = new Error('Student not found');
                err.statusCode = 404;
                throw err;
            }

            const [parentRole] = await Role.findOrCreate({
                where: { name: 'parent' },
                defaults: { name: 'parent', description: 'Parent / Guardian Portal Access', isActive: true },
                transaction: t,
            });

            let parentUser = await User.findOne({ where: { email: cleanEmail }, transaction: t });
            let created = false;

            if (!parentUser) {
                if (!password || String(password).length < 6) {
                    const err = new Error('Password (min 6 characters) is required when creating a new parent account.');
                    err.statusCode = 400;
                    throw err;
                }
                const [seqRes] = await db.sequelize.query("SELECT nextval('erp_user_id_seq') as seq", { transaction: t });
                const hashedPassword = await bcrypt.hash(String(password), 12);
                parentUser = await User.create(
                    {
                        userId: `PAR-${String(seqRes[0].seq).padStart(5, '0')}`,
                        email: cleanEmail,
                        password: hashedPassword,
                        firstName: String(firstName || student.guardianName || 'Parent').trim().slice(0, 80),
                        lastName: String(lastName || '').trim().slice(0, 80),
                        phone: phone ? String(phone).trim().slice(0, 20) : student.guardianPhone || null,
                        isActive: true,
                        emailVerified: true,
                    },
                    { transaction: t }
                );
                created = true;
            }

            await parentUser.addRole(parentRole, { transaction: t });

            // Link primary student + any linked siblings automatically
            const siblingRows = await StudentSibling.findAll({
                where: { studentId },
                attributes: ['siblingId'],
                transaction: t,
                raw: true,
            });
            const targetStudentIds = [studentId, ...siblingRows.map((s) => s.siblingId)];

            for (const sid of targetStudentIds) {
                await ParentStudent.findOrCreate({
                    where: { parentUserId: parentUser.id, studentId: sid },
                    defaults: { relationship: String(relationship || 'Parent').trim().slice(0, 40), isPrimary: sid === studentId },
                    transaction: t,
                });
            }

            await recordAuditLog({
                actorUserId: req.user?.id,
                action: 'PARENT_ACCOUNT_LINKED',
                entityType: 'ParentStudent',
                entityId: parentUser.id,
                summary: { studentIds: targetStudentIds, parentEmail: cleanEmail, created },
                req,
                transaction: t,
            });

            return {
                parentUser: { id: parentUser.id, userId: parentUser.userId, email: parentUser.email },
                linkedStudentsCount: targetStudentIds.length,
                created,
            };
        });

        return success(res, result, result.created ? 'Parent account created & linked' : 'Existing parent account linked', 201);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export {
    listStudents, getStudent, getMyStudentProfile,
    createStudent, updateStudent, deleteStudent,
    getStudentExamResults, getStudentAttendance,
    getStudentAcademicHistory, downloadTransferCertificate,
    listStudentSiblings, linkStudentSibling, unlinkStudentSibling,
    createOrLinkParentAccount,
};
