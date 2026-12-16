'use strict';

import express from 'express';
import authenticate from '../middlewares/authenticate.js';
import { requireRole } from '../middlewares/authorize.js';
import { success, error } from '../utils/apiResponse.js';
import {
    buildReportCsv,
    buildReportPdfBuffer,
    getAttendanceRegisterReport,
    getCollectionRegisterReport,
    getExamToppersReport,
    getFeeDefaultersReport,
    getStrengthCategoryReport,
} from '../services/reports.service.js';

const router = express.Router();

router.use(authenticate, requireRole('admin', 'super_admin', 'principal', 'accountant', 'teacher'));

const REPORT_HANDLERS = {
    'fee-defaulters': (q, academicYearId) =>
        getFeeDefaultersReport({ academicYearId, classroomId: q.classroomId || null, minDue: q.minDue || 0 }),
    'collection-register': (q, academicYearId) =>
        getCollectionRegisterReport({
            academicYearId,
            fromDate: q.fromDate || null,
            toDate: q.toDate || null,
            paymentMode: q.paymentMode || null,
        }),
    'attendance-register': (q, academicYearId) =>
        getAttendanceRegisterReport({
            academicYearId,
            classroomId: q.classroomId || null,
            fromDate: q.fromDate || null,
            toDate: q.toDate || null,
        }),
    'strength-category': (_q, academicYearId) =>
        getStrengthCategoryReport({ academicYearId }),
    'exam-toppers': (q, academicYearId) =>
        getExamToppersReport({
            academicYearId,
            examId: q.examId || null,
            classroomId: q.classroomId || null,
        }),
};

router.get('/:reportKey', async (req, res, next) => {
    try {
        const handler = REPORT_HANDLERS[req.params.reportKey];
        if (!handler) return error(res, 'Invalid report key', 404);

        const data = await handler(req.query, req.academicYearId || null);
        const format = String(req.query.format || 'json').toLowerCase();

        if (format === 'csv') {
            const csv = buildReportCsv(data.headers, data.rows);
            res.setHeader('Content-Type', 'text/csv; charset=utf-8');
            res.setHeader('Content-Disposition', `attachment; filename="${req.params.reportKey}.csv"`);
            return res.status(200).send(csv);
        }

        if (format === 'pdf') {
            const pdfBuffer = await buildReportPdfBuffer({
                title: data.title,
                subtitle: `Session Scope: ${req.academicYearId ? 'Active Session' : 'All Sessions'}`,
                headers: data.headers,
                rows: data.rows,
            });
            res.setHeader('Content-Type', 'application/pdf');
            res.setHeader('Content-Disposition', `attachment; filename="${req.params.reportKey}.pdf"`);
            return res.status(200).send(pdfBuffer);
        }

        return success(res, data, 'Report generated');
    } catch (err) {
        next(err);
    }
});

export default router;
