'use strict';

import { Op, Sequelize } from 'sequelize';
import db from '../models/index.js';
const { User, Role, Student, Teacher, Department } = db;
import { success, error } from '../utils/apiResponse.js';
import { parsePagination } from '../utils/pagination.js';

const safeAttrs = { exclude: ['password', 'refreshTokenHash', 'loginAttempts', 'lockedUntil'] };

const withRolesProfiles = [
    { model: Role, as: 'Roles', through: { attributes: [] }, required: false },
    { model: Student, as: 'studentProfile', required: false },
    { model: Teacher, as: 'teacherProfile', required: false },
];

// ─── GET /api/users ───────────────────────────────────────────────────────────
const listUsers = async (req, res, next) => {
    try {
        const { page, limit, offset } = parsePagination(req.query);
        const search = (req.query.search || '').trim();
        const role = req.query.role || '';      // filter by role name
        const status = req.query.status || '';      // 'active' | 'inactive'

        const where = {};
        if (search) {
            const like = `%${search}%`;
            where[Op.or] = [
                { userId: { [Op.iLike]: like } },
                { email: { [Op.iLike]: like } },
                { firstName: { [Op.iLike]: like } },
                { lastName: { [Op.iLike]: like } },
                Sequelize.where(
                    Sequelize.fn('concat', Sequelize.col('User.first_name'), ' ', Sequelize.col('User.last_name')),
                    { [Op.iLike]: like }
                ),
            ];
        }
        if (status === 'active') where.isActive = true;
        if (status === 'inactive') where.isActive = false;

        const roleInclude = {
            model: Role, as: 'Roles', through: { attributes: [] }, required: !!role,
            ...(role ? { where: { name: role } } : {}),
        };

        const { count, rows } = await User.findAndCountAll({
            where,
            include: [roleInclude],
            attributes: safeAttrs,
            limit, offset,
            order: [['createdAt', 'DESC']],
            distinct: true,
        });

        return success(res, {
            users: rows,
            pagination: { total: count, page, limit, pages: Math.ceil(count / limit) },
        });
    } catch (err) { next(err); }
};

// ─── GET /api/users/:id ───────────────────────────────────────────────────────
const getUser = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id, {
            include: withRolesProfiles,
            attributes: safeAttrs,
        });
        if (!user) return error(res, 'User not found', 404);

        const data = user.toJSON();
        if (data.teacherProfile) {
            const designationLabels = {
                'CLASS_TEACHER': 'Class Teacher',
                'SUBJECT_TEACHER': 'Subject Teacher',
                'HEAD_OF_DEPARTMENT': 'Incharge (Head of Department)',
                'ASSISTANT_TEACHER': 'Assistant Teacher',
                'LAB_ASSISTANT': 'Lab Assistant',
                'SPECIAL_EDUCATOR': 'Special Educator',
                'PHYSICAL_EDUCATION_TEACHER': 'Physical Education Teacher',
                'SUBSTITUTE_TEACHER': 'Substitute Teacher'
            };
            data.teacherProfile.designationName = designationLabels[data.teacherProfile.designation] || data.teacherProfile.designation;
            if (data.teacherProfile.department) {
                const dept = await Department.findByPk(data.teacherProfile.department);
                data.teacherProfile.departmentName = dept ? dept.name : data.teacherProfile.department;
            }
        }

        return success(res, { user: data });
    } catch (err) { next(err); }
};

// ─── POST /api/users ──────────────────────────────────────────────────────────
const createUser = async (req, res, next) => {
    try {
        const { email, password, firstName, lastName, roleIds, gender, dob, phone, mfaEnabled } = req.body;

        const existing = await User.findOne({ where: { email } });
        if (existing) {
            return error(res, 'Email already exists', 409);
        }

        let generatedUserId = req.body.userId;
        if (!generatedUserId) {
            const [results] = await db.sequelize.query("SELECT nextval('erp_user_id_seq') as seq");
            generatedUserId = `ERP-${String(results[0].seq).padStart(5, '0')}`;
        }

        const user = await User.create({ 
            userId: generatedUserId, email, password, firstName, lastName,
            gender, dob, phone, mfaEnabled 
        });

        if (roleIds?.length) {
            const roles = await Role.findAll({ where: { id: roleIds } });
            await user.setRoles(roles);
        }

        const created = await User.findByPk(user.id, { include: withRolesProfiles, attributes: safeAttrs });
        setImmediate(async () => {
            try {
                const { notifyWelcomeCredentials } = await import('../services/notification.service.js');
                await notifyWelcomeCredentials({
                    email: user.email,
                    phone: user.phone || null,
                    userName: `${user.firstName} ${user.lastName}`.trim() || 'User',
                    roleName: 'Staff / User',
                });
            } catch (_) {}
        });
        return success(res, { user: created }, 'User created', 201);
    } catch (err) { next(err); }
};

// ─── PUT /api/users/:id ───────────────────────────────────────────────────────
const updateUser = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id);
        if (!user) return error(res, 'User not found', 404);

        const allowed = ['firstName', 'lastName', 'email', 'phone', 'gender', 'dob', 'mfaEnabled'];
        const updates = {};
        for (const k of allowed) { if (req.body[k] !== undefined) updates[k] = req.body[k]; }
        if (req.body.password) updates.password = req.body.password;

        await user.update(updates);
        const updated = await User.findByPk(user.id, { include: withRolesProfiles, attributes: safeAttrs });
        return success(res, { user: updated }, 'User updated');
    } catch (err) { next(err); }
};

// ─── PATCH /api/users/:id/roles ───────────────────────────────────────────────
const assignRoles = async (req, res, next) => {
    try {
        const { roleIds } = req.body;
        const user = await User.findByPk(req.params.id);
        if (!user) return error(res, 'User not found', 404);
        const roles = await Role.findAll({ where: { id: roleIds } });
        await user.setRoles(roles);
        return success(res, null, 'Roles assigned successfully');
    } catch (err) { next(err); }
};

// ─── PATCH /api/users/:id/activate|deactivate ────────────────────────────────
const setActiveStatus = (isActive) => async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id);
        if (!user) return error(res, 'User not found', 404);
        await user.update({ isActive });
        return success(res, null, `User ${isActive ? 'activated' : 'deactivated'}`);
    } catch (err) { next(err); }
};

// ─── DELETE /api/users/:id (soft delete) ─────────────────────────────────────
const deleteUser = async (req, res, next) => {
    try {
        const user = await User.findByPk(req.params.id);
        if (!user) return error(res, 'User not found', 404);
        await user.destroy();
        return success(res, null, 'User deleted');
    } catch (err) { next(err); }
};

export { listUsers, getUser, createUser, updateUser, assignRoles, setActiveStatus, deleteUser };
