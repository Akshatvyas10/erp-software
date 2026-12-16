import * as academicYearService from '../services/academicYearService.js';
import { success, error } from '../utils/apiResponse.js';

export const getAllYears = async (req, res, next) => {
    try {
        const years = await academicYearService.getAllAcademicYears();
        return success(res, years, 'Academic years fetched successfully');
    } catch (err) {
        next(err);
    }
};

export const getCurrentYear = async (req, res, next) => {
    try {
        const current = await academicYearService.getCurrentAcademicYear();
        return success(res, current, 'Current academic year fetched successfully');
    } catch (err) {
        next(err);
    }
};

export const syncFromCalendar = async (req, res, next) => {
    try {
        const { sessionStartDate, sessionEndDate } = req.body;
        if (!sessionStartDate || !sessionEndDate) {
            return error(res, 'sessionStartDate and sessionEndDate are required', 400);
        }

        const year = await academicYearService.syncFromCalendarSession({
            sessionStartDate,
            sessionEndDate,
            userId: req.user?.id,
        });

        return success(res, year, 'Academic year synchronized with calendar session successfully', 200);
    } catch (err) {
        return error(res, err.message, err.statusCode || 400, err.details || null, err.code || null);
    }
};

export const activateYear = async (req, res, next) => {
    try {
        const { id } = req.params;
        const year = await academicYearService.activateAcademicYear(id, {
            userId: req.user?.id,
            identifier: req.body?.identifier,
            password: req.body?.password,
        });
        return success(res, year, 'Academic year activated successfully');
    } catch (err) {
        return error(res, err.message, err.statusCode || 400, err.details || null, err.code || null);
    }
};

export const createYear = async (req, res) => {
    try {
        const year = await academicYearService.createAcademicYear(req.body, req.user?.id);
        return success(res, year, 'Academic session created successfully', 201);
    } catch (err) {
        return error(res, err.message, err.statusCode || 400, err.details || null, err.code || null);
    }
};

export const deleteYear = async (req, res) => {
    try {
        const result = await academicYearService.deleteAcademicYear(req.params.id, {
            userId: req.user?.id,
            password: req.body?.password,
            confirmFinancialDeletion: Boolean(req.body?.confirmFinancialDeletion),
        });
        return success(res, result, 'Academic session deleted successfully');
    } catch (err) {
        return error(res, err.message, err.statusCode || 400, err.details || null, err.code || null);
    }
};

export const updateYear = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { name, startDate, endDate, notes } = req.body;
        const year = await academicYearService.updateAcademicYear(
            id,
            { name, startDate, endDate, notes },
            req.user?.id
        );
        return success(res, year, 'Academic year updated successfully');
    } catch (err) {
        return error(res, err.message, err.statusCode || 400, err.details || null, err.code || null);
    }
};
