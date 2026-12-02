'use strict';

import db from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import { applyTenantWhere } from '../utils/tenantScope.js';

const { Department, Teacher, User } = db;

const headInclude = [{
    model: Teacher,
    as: 'head',
    attributes: ['id', 'teacherId', 'employeeNumber'],
    include: [{
        model: User,
        as: 'account',
        attributes: ['firstName', 'lastName', 'email'],
    }],
}];

const formatDepartment = (dept) => {
    const plain = dept.toJSON();
    plain.incharge = plain.head;
    return plain;
};

export const listDepartments = async ({ tenantId = null } = {}) => {
    const where = Department.rawAttributes?.schoolId ? applyTenantWhere({}, tenantId) : {};
    const departments = await Department.findAll({
        where,
        include: headInclude,
        order: [['name', 'ASC']],
    });
    return departments.map(formatDepartment);
};

export const createDepartment = async ({ name, headId, inchargeId }) => {
    const assignedInchargeId = inchargeId !== undefined ? inchargeId : headId;
    const existing = await Department.findOne({ where: { name }, attributes: ['id'], raw: true });
    if (existing) throw new ApiError(409, 'Department already exists');

    const department = await Department.create({ name, headId: assignedInchargeId || null });
    const created = await Department.findByPk(department.id, { include: headInclude });
    return formatDepartment(created);
};

export const updateDepartment = async (id, { name, headId, inchargeId }) => {
    const department = await Department.findByPk(id);
    if (!department) throw new ApiError(404, 'Department not found');

    if (name && name !== department.name) {
        const existing = await Department.findOne({ where: { name }, attributes: ['id'], raw: true });
        if (existing) throw new ApiError(409, 'Department name already exists');
    }

    const assignedInchargeId = inchargeId !== undefined ? inchargeId : headId;
    await department.update({
        name: name || department.name,
        headId: assignedInchargeId !== undefined ? (assignedInchargeId || null) : department.headId,
    });

    const updated = await Department.findByPk(department.id, { include: headInclude });
    return formatDepartment(updated);
};

export const deleteDepartment = async (id) => {
    const department = await Department.findByPk(id);
    if (!department) throw new ApiError(404, 'Department not found');
    await department.destroy();
};

