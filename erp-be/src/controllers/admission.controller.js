'use strict';

import { success, error } from '../utils/apiResponse.js';
import { generateFormSchema, submitApplicationSchema, updateStatusSchema } from '../validators/admission.validator.js';
import * as admissionService from '../services/admission.service.js';

export const generateForm = async (req, res, next) => {
    try {
        const validated = generateFormSchema.parse(req.body);
        const data = await admissionService.generateAdmissionForm({
            classroomId: validated.classroomId,
            expiresAt: validated.expiresAt,
            createdBy: req.user.id,
            customFields: validated.customFields,
        });
        return success(res, data, 'Form generated successfully', 201);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const getPublicForm = async (req, res, next) => {
    try {
        const data = await admissionService.getPublicAdmissionForm({ token: req.params.token });
        return success(res, data, 'Form details fetched');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const submitApplication = async (req, res, next) => {
    try {
        const validated = submitApplicationSchema.parse(req.body);
        const data = await admissionService.submitAdmissionApplication({
            token: req.params.token,
            validated,
        });
        return success(res, data, 'Application submitted successfully', 201);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const listApplications = async (req, res, next) => {
    try {
        const applications = await admissionService.listAdmissionApplications({ status: req.query.status });
        return success(res, applications, 'Applications fetched');
    } catch (err) {
        next(err);
    }
};

export const updateApplicationStatus = async (req, res, next) => {
    try {
        const validated = updateStatusSchema.parse(req.body);
        const result = await admissionService.decideAdmissionApplication({
            id: req.params.id,
            validated,
            actionBy: req.user.id,
        });
        const payload = result.studentId
            ? { application: result.application, studentId: result.studentId }
            : { application: result.application };
        return success(res, payload, result.message);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const getFormByClassroom = async (req, res, next) => {
    try {
        const result = await admissionService.getActiveFormByClassroom({ classroomId: req.params.classroomId });
        const msg = result.found ? 'Form configuration fetched' : 'No active form found for this classroom';
        return success(res, { customFields: result.customFields }, msg);
    } catch (err) {
        next(err);
    }
};

export const listForms = async (req, res, next) => {
    try {
        const forms = await admissionService.listAdmissionForms();
        return success(res, { forms }, 'Generated forms fetched successfully');
    } catch (err) {
        next(err);
    }
};

export const getApplicationStatusPublic = async (req, res, next) => {
    try {
        const data = await admissionService.getPublicApplicationStatus({ id: req.params.id });
        return success(res, data, 'Application status fetched');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const toggleFormStatus = async (req, res, next) => {
    try {
        const form = await admissionService.toggleAdmissionFormStatus({ id: req.params.id });
        return success(res, { form }, `Form ${form.isActive ? 'activated' : 'deactivated'} successfully`);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const bulkToggleFormStatus = async (req, res, next) => {
    try {
        const { ids, isActive } = req.body;
        await admissionService.bulkToggleAdmissionFormStatus({ ids, isActive });
        return success(res, null, `Forms ${isActive ? 'activated' : 'deactivated'} successfully`);
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const collectFee = async (req, res, next) => {
    try {
        const { amount, paymentMode, referenceNumber } = req.body;
        const application = await admissionService.collectAdmissionFee({
            req,
            id: req.params.id,
            amount,
            paymentMode,
            referenceNumber,
        });
        return success(res, { application }, 'Admission fee recorded');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const convertOneClick = async (req, res, next) => {
    try {
        const { admissionNumber, rollNumber, tempPassword, invoiceAmount } = req.body || {};
        const result = await admissionService.convertApplicationOneClick({
            req,
            id: req.params.id,
            actionBy: req.user.id,
            academicYearId: req.academicYearId || null,
            admissionNumber,
            rollNumber,
            tempPassword,
            invoiceAmount,
        });
        return success(res, result, 'Application converted to Student with Roll No & Invoice');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};
