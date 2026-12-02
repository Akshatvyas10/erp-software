'use strict';

import * as departmentService from '../services/department.service.js';
import { success } from '../utils/apiResponse.js';
import { getIsolationContext } from '../utils/tenantScope.js';

export const listDepartments = async (req, res, next) => {
    try {
        const { tenantId } = getIsolationContext(req);
        const departments = await departmentService.listDepartments({ tenantId });
        return success(res, { departments });
    } catch (err) {
        next(err);
    }
};

export const createDepartment = async (req, res, next) => {
    try {
        const department = await departmentService.createDepartment(req.body);
        return success(res, { department }, 'Department created', 201);
    } catch (err) {
        next(err);
    }
};

export const updateDepartment = async (req, res, next) => {
    try {
        const department = await departmentService.updateDepartment(req.params.id, req.body);
        return success(res, { department }, 'Department updated');
    } catch (err) {
        next(err);
    }
};

export const deleteDepartment = async (req, res, next) => {
    try {
        await departmentService.deleteDepartment(req.params.id);
        return success(res, null, 'Department deleted');
    } catch (err) {
        next(err);
    }
};

export { listDepartments as default };
