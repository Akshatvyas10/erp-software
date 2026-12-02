'use strict';

import { Op } from 'sequelize';
import db from '../models/index.js';
import ApiError from '../utils/ApiError.js';
import { applyTenantWhere } from '../utils/tenantScope.js';

const { Subject } = db;

export const getAllSubjects = async ({ tenantId = null } = {}) => {
    return Subject.findAll({
        where: applyTenantWhere({}, tenantId),
        order: [['name', 'ASC']],
    });
};

export const getSubjectById = async (id, { tenantId = null } = {}) => {
    const subject = await Subject.findOne({
        where: applyTenantWhere({ id }, tenantId),
    });
    if (!subject) throw new ApiError(404, 'Subject not found');
    return subject;
};

export const createSubject = async ({ code, name, type, description, isActive }, { tenantId = null } = {}) => {
    let resolvedCode = code;

    if (!resolvedCode) {
        const prefix = name.replace(/[^A-Za-z]/g, '').substring(0, 3).toUpperCase() || 'SUB';
        for (let attempt = 0; attempt < 25; attempt++) {
            const candidate = `${prefix}${Math.floor(100 + Math.random() * 900)}`;
            const conflict = await Subject.findOne({ where: { code: candidate }, attributes: ['id'], raw: true });
            if (!conflict) {
                resolvedCode = candidate;
                break;
            }
        }
        if (!resolvedCode) {
            resolvedCode = `${prefix}${Date.now().toString().slice(-4)}`;
        }
    }

    const existing = await Subject.findOne({ where: { code: resolvedCode }, attributes: ['id'], raw: true });
    if (existing) throw new ApiError(409, 'Subject code already exists');

    return Subject.create({
        code: resolvedCode,
        name,
        type,
        description,
        isActive,
        ...(tenantId ? { tenantId } : {}),
    });
};

export const updateSubject = async (id, { code, name, type, description, isActive }, { tenantId = null } = {}) => {
    const subject = await getSubjectById(id, { tenantId });

    if (code && code !== subject.code) {
        const existing = await Subject.findOne({
            where: { code, id: { [Op.ne]: id } },
            attributes: ['id'],
            raw: true,
        });
        if (existing) throw new ApiError(409, 'Subject code already exists');
    }

    await subject.update({ code, name, type, description, isActive });
    return subject;
};

export const deleteSubject = async (id, { tenantId = null } = {}) => {
    const subject = await getSubjectById(id, { tenantId });
    await subject.destroy();
};

