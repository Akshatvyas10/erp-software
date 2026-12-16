import { z } from 'zod';
import { success, error } from '../utils/apiResponse.js';
import {
    createAndScheduleNotification,
    listNotificationJobs,
    deleteOrCancelNotificationJob,
    retryNotificationJob,
} from '../services/notificationScheduler.service.js';

const sendNotificationSchema = z.object({
    title: z.string().min(2, 'Title is required').max(200),
    message: z.string().min(2, 'Message is required').max(2000),
    featureKey: z.string().max(60).optional().default('CALENDAR_EVENTS'),
    sendEmail: z.boolean().optional().default(true),
    sendSms: z.boolean().optional().default(false),
    mode: z.enum(['SINGLE_STUDENT', 'BULK']).optional().default('BULK'),
    targetAudience: z.enum(['ALL', 'STAFF', 'STUDENTS', 'CLASS']).optional().default('ALL'),
    targetClassId: z.string().uuid().optional().nullable(),
    studentId: z.string().uuid().optional().nullable(),
    recipientSummary: z.string().max(255).optional(),
    scheduledFor: z.string().datetime().optional().nullable(),
    isUrgent: z.boolean().optional().default(false),
});

export const getNotifications = async (req, res, next) => {
    try {
        const result = await listNotificationJobs({
            academicYearId: req.academicYearId || null,
            tab: String(req.query.tab || 'all'),
            channel: req.query.channel ? String(req.query.channel) : null,
            query: req.query,
        });
        return success(res, result, 'Notifications fetched successfully');
    } catch (err) {
        next(err);
    }
};

export const sendOrScheduleNotification = async (req, res, next) => {
    try {
        const payload = sendNotificationSchema.parse(req.body);
        if (payload.mode === 'SINGLE_STUDENT' && !payload.studentId) {
            return error(res, 'studentId is required for SINGLE_STUDENT mode', 400);
        }
        const { job, quietHoursWarning } = await createAndScheduleNotification({ payload, req });
        return success(
            res,
            { job, quietHoursWarning },
            job.status === 'SCHEDULED'
                ? `Scheduled via ${job.channels}`
                : `Queued for delivery via ${job.channels}`,
            201
        );
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const retryNotification = async (req, res, next) => {
    try {
        const job = await retryNotificationJob({
            id: req.params.id,
            academicYearId: req.academicYearId || null,
            req,
        });
        return success(res, { job }, 'Notification re-queued');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};

export const deleteNotification = async (req, res, next) => {
    try {
        const result = await deleteOrCancelNotificationJob({
            id: req.params.id,
            academicYearId: req.academicYearId || null,
            req,
        });
        return success(res, result, 'Notification deleted');
    } catch (err) {
        if (err.statusCode) return error(res, err.message, err.statusCode);
        next(err);
    }
};
