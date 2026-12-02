'use strict';

import * as subjectService from '../services/subject.service.js';
import { success } from '../utils/apiResponse.js';
import { getIsolationContext } from '../utils/tenantScope.js';

export const getAllSubjects = async (req, res, next) => {
    try {
        const { tenantId } = getIsolationContext(req);
        const subjects = await subjectService.getAllSubjects({ tenantId });
        return success(res, { subjects });
    } catch (err) {
        next(err);
    }
};

export const getSubjectById = async (req, res, next) => {
    try {
        const { tenantId } = getIsolationContext(req);
        const subject = await subjectService.getSubjectById(req.params.id, { tenantId });
        return success(res, { subject });
    } catch (err) {
        next(err);
    }
};

export const createSubject = async (req, res, next) => {
    try {
        const { tenantId } = getIsolationContext(req);
        const subject = await subjectService.createSubject(req.body, { tenantId });
        return success(res, { subject }, 'Subject created', 201);
    } catch (err) {
        next(err);
    }
};

export const updateSubject = async (req, res, next) => {
    try {
        const { tenantId } = getIsolationContext(req);
        const subject = await subjectService.updateSubject(req.params.id, req.body, { tenantId });
        return success(res, { subject }, 'Subject updated');
    } catch (err) {
        next(err);
    }
};

export const deleteSubject = async (req, res, next) => {
    try {
        const { tenantId } = getIsolationContext(req);
        await subjectService.deleteSubject(req.params.id, { tenantId });
        return success(res, null, 'Subject deleted');
    } catch (err) {
        next(err);
    }
};
