'use strict';

import { Op } from 'sequelize';
import db from '../models/index.js';
import logger from '../utils/logger.js';
import { parsePagination } from '../utils/pagination.js';
import { recordAuditLog } from './audit.service.js';
import { getGlobalNotificationFlags, dispatchNotification } from './notification.service.js';
import { normalizeIndianPhone } from './sms.service.js';
import { enqueueSmsJob, getSmsQueue } from '../queues/sms.queue.js';

const { sequelize, NotificationJob, Student, Teacher, User, ClassroomStudent, AcademicYear } = db;

const inMemoryTimers = new Map();

/**
 * Checks whether the given timestamp falls in Indian Quiet Hours (9:00 PM - 8:00 AM IST).
 */
export const isIstQuietHours = (date = new Date()) => {
    const utcMs = date.getTime() + date.getTimezoneOffset() * 60000;
    const istDate = new Date(utcMs + 5.5 * 3600000);
    const hour = istDate.getHours();
    return hour >= 21 || hour < 8;
};

const resolveRecipientsForJob = async (job) => {
    const recipients = new Map();
    const addRecipient = (email, phone, name) => {
        const cleanEmail = email ? String(email).trim().toLowerCase() : null;
        const cleanPhone = normalizeIndianPhone(phone)?.e164 || null;
        if (!cleanEmail && !cleanPhone) return;
        const key = `${cleanEmail || ''}::${cleanPhone || ''}`;
        if (!recipients.has(key)) {
            recipients.set(key, { email: cleanEmail, phone: cleanPhone, name: name || 'Recipient' });
        }
    };

    if (job.mode === 'SINGLE_STUDENT' && job.studentId) {
        const stu = await Student.findByPk(job.studentId, {
            attributes: ['id', 'guardianEmail', 'guardianPhone'],
            include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName', 'email', 'phone'] }],
        });
        if (stu) {
            const name = stu.account
                ? `${stu.account.firstName || ''} ${stu.account.lastName || ''}`.trim() || 'Student'
                : 'Student';
            addRecipient(stu.guardianEmail || stu.account?.email, stu.guardianPhone || stu.account?.phone, name);
        }
        return Array.from(recipients.values());
    }

    const audience = job.targetAudience || 'ALL';
    let sessionName = null;
    if (job.academicYearId) {
        const ay = await AcademicYear.findByPk(job.academicYearId, { attributes: ['name'] });
        sessionName = ay?.name || null;
    }

    if (audience === 'CLASS' && job.targetClassId) {
        const enrollments = await ClassroomStudent.findAll({
            where: { classroomId: job.targetClassId },
            include: [
                {
                    model: Student,
                    as: 'student',
                    attributes: ['id', 'guardianEmail', 'guardianPhone'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName', 'email', 'phone'] }],
                },
            ],
        });
        for (const enr of enrollments) {
            const s = enr.student;
            if (!s) continue;
            const name = s.account ? `${s.account.firstName || ''} ${s.account.lastName || ''}`.trim() : 'Student';
            addRecipient(s.guardianEmail || s.account?.email, s.guardianPhone || s.account?.phone, name);
        }
    } else {
        if (audience === 'ALL' || audience === 'STUDENTS') {
            const studentWhere = sessionName ? { academicYear: sessionName } : {};
            const students = await Student.findAll({
                where: studentWhere,
                attributes: ['id', 'guardianEmail', 'guardianPhone'],
                include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName', 'email', 'phone'] }],
            });
            for (const s of students) {
                const name = s.account ? `${s.account.firstName || ''} ${s.account.lastName || ''}`.trim() : 'Student';
                addRecipient(s.guardianEmail || s.account?.email, s.guardianPhone || s.account?.phone, name);
            }
        }
        if (audience === 'ALL' || audience === 'STAFF') {
            const teachers = await Teacher.findAll({
                attributes: ['id', 'phone'],
                include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName', 'email', 'phone'] }],
            });
            for (const t of teachers) {
                const name = t.account ? `${t.account.firstName || ''} ${t.account.lastName || ''}`.trim() : 'Staff';
                addRecipient(t.account?.email, t.phone || t.account?.phone, name);
            }
        }
    }

    return Array.from(recipients.values());
};

export const executeNotificationJob = async (jobId) => {
    const job = await NotificationJob.findByPk(jobId);
    if (!job || job.status === 'CANCELED') return null;

    await job.update({ status: 'PROCESSING', errorSummary: null });
    inMemoryTimers.delete(job.id);

    try {
        const recipients = await resolveRecipientsForJob(job);
        const total = recipients.length;
        if (total === 0) {
            await job.update({
                status: 'FAILED',
                totalRecipients: 0,
                errorSummary: 'No valid email or mobile recipients resolved for this target.',
            });
            return job;
        }

        const seenPhones = new Set();
        const stats = { emailSent: 0, emailFailed: 0, smsSent: 0, smsFailed: 0 };
        let anyError = null;

        for (const r of recipients) {
            const uniquePhone = r.phone && !seenPhones.has(r.phone) ? r.phone : null;
            if (uniquePhone) seenPhones.add(uniquePhone);

            const res = await dispatchNotification({
                featureKey: job.featureKey || 'CALENDAR_EVENTS',
                allowEmail: job.sendEmail,
                allowSms: job.sendSms,
                emailType: job.sendEmail && r.email ? 'SYSTEM_NOTIFICATION' : null,
                emailPayload:
                    job.sendEmail && r.email
                        ? {
                              email: r.email,
                              userName: r.name,
                              title: job.title,
                              bodyText: job.message,
                          }
                        : null,
                phone: job.sendSms ? uniquePhone : null,
                smsMessage: job.sendSms ? `${job.title}: ${job.message}` : null,
            });

            if (job.sendEmail && r.email) {
                if (res.email && !res.email.error && !res.email.skipped) stats.emailSent++;
                else if (res.email?.error) {
                    stats.emailFailed++;
                    anyError = res.email.error;
                }
            }
            if (job.sendSms && uniquePhone) {
                if (res.sms && !res.sms.error && !res.sms.skipped) stats.smsSent++;
                else if (res.sms?.error) {
                    stats.smsFailed++;
                    anyError = res.sms.error;
                }
            }
        }

        const sentCount = stats.emailSent + stats.smsSent;
        const failedCount = stats.emailFailed + stats.smsFailed;
        const finalStatus =
            sentCount > 0 && failedCount === 0
                ? 'SENT'
                : sentCount > 0 && failedCount > 0
                  ? 'PARTIAL'
                  : 'FAILED';

        await job.update({
            totalRecipients: total,
            sentCount,
            failedCount,
            channelStats: stats,
            status: finalStatus,
            sentAt: new Date(),
            errorSummary: anyError ? String(anyError).slice(0, 500) : null,
        });

        return job;
    } catch (err) {
        logger.error(`[NotificationScheduler] Job ${jobId} failed: ${err.message}`);
        await job.update({
            status: 'FAILED',
            errorSummary: err.message,
        });
        return job;
    }
};

export const createAndScheduleNotification = async ({ payload, req }) => {
    const flags = await getGlobalNotificationFlags();
    const featureRule = payload.featureKey ? flags.featureToggles?.[payload.featureKey] : null;
    const allowEmail =
        Boolean(payload.sendEmail) &&
        flags.emailEnabled &&
        (featureRule ? featureRule.email !== false : true);
    const allowSms =
        Boolean(payload.sendSms) &&
        flags.smsEnabled &&
        (featureRule ? featureRule.sms !== false : true);

    const activeChannels = [];
    if (allowEmail) activeChannels.push('EMAIL');
    if (allowSms) activeChannels.push('SMS');
    if (activeChannels.length === 0) {
        const err = new Error('No active notification channel enabled (check School Config Email/SMS toggles).');
        err.statusCode = 400;
        throw err;
    }

    const scheduledDate = payload.scheduledFor ? new Date(payload.scheduledFor) : null;
    const isFuture = scheduledDate && scheduledDate.getTime() > Date.now() + 5000;
    const quietHoursWarning =
        allowSms && !payload.isUrgent && isIstQuietHours(scheduledDate || new Date());

    const job = await sequelize.transaction(async (t) => {
        const created = await NotificationJob.create(
            {
                academicYearId: req.academicYearId || null,
                featureKey: payload.featureKey || 'CALENDAR_EVENTS',
                title: payload.title,
                message: payload.message,
                channels: activeChannels.join(' + '),
                sendEmail: allowEmail,
                sendSms: allowSms,
                mode: payload.mode === 'SINGLE_STUDENT' ? 'SINGLE_STUDENT' : 'BULK',
                targetAudience: payload.mode === 'SINGLE_STUDENT' ? 'SINGLE_STUDENT' : payload.targetAudience || 'ALL',
                targetClassId: payload.mode === 'SINGLE_STUDENT' ? null : payload.targetClassId || null,
                studentId: payload.mode === 'SINGLE_STUDENT' ? payload.studentId || null : null,
                recipientSummary: payload.recipientSummary || (payload.mode === 'SINGLE_STUDENT' ? 'Single Student' : payload.targetAudience || 'ALL'),
                status: isFuture ? 'SCHEDULED' : 'QUEUED',
                scheduledFor: isFuture ? scheduledDate : null,
                isUrgent: Boolean(payload.isUrgent),
                createdById: req.user?.id || null,
            },
            { transaction: t }
        );

        await recordAuditLog(req, {
            action: isFuture ? 'NOTIFICATION_SCHEDULED' : 'NOTIFICATION_QUEUED',
            entityType: 'NotificationJob',
            entityId: created.id,
            summary: {
                channels: created.channels,
                mode: created.mode,
                scheduledFor: created.scheduledFor,
            },
        });

        return created;
    });

    if (isFuture) {
        const delayMs = Math.max(0, scheduledDate.getTime() - Date.now());
        const bullJobId = `notif-${job.id}`;
        const queued = await enqueueSmsJob('SCHEDULED_NOTIFICATION', { jobId: job.id }, { delay: delayMs, jobId: bullJobId });
        if (queued) {
            await job.update({ bullJobId });
        } else {
            const timer = setTimeout(() => {
                executeNotificationJob(job.id).catch((e) => logger.error(e.message));
            }, Math.min(delayMs, 2147483647));
            inMemoryTimers.set(job.id, timer);
        }
    } else {
        setImmediate(() => {
            executeNotificationJob(job.id).catch((e) => logger.error(e.message));
        });
    }

    return { job, quietHoursWarning };
};

export const listNotificationJobs = async ({ academicYearId, tab = 'all', channel = null, query = {} }) => {
    const { page, limit, offset } = parsePagination(query, { defaultLimit: 20, maxLimit: 100 });
    const where = {};
    if (academicYearId) {
        where.academicYearId = academicYearId;
    }

    if (tab === 'scheduled') {
        where.status = 'SCHEDULED';
    } else if (tab === 'remaining') {
        where.status = { [Op.in]: ['QUEUED', 'PROCESSING'] };
    } else if (tab === 'sent') {
        where.status = { [Op.in]: ['SENT', 'CANCELED'] };
    } else if (tab === 'failed') {
        where.status = { [Op.in]: ['FAILED', 'PARTIAL'] };
    }

    if (channel && ['EMAIL', 'SMS', 'EMAIL + SMS'].includes(channel)) {
        where.channels = channel;
    }

    const { rows, count } = await NotificationJob.findAndCountAll({
        where,
        order: [['createdAt', 'DESC']],
        limit,
        offset,
    });

    return {
        items: rows,
        pagination: {
            total: count,
            page,
            limit,
            totalPages: Math.ceil(count / limit) || 1,
        },
    };
};

export const deleteOrCancelNotificationJob = async ({ id, academicYearId, req }) => {
    return sequelize.transaction(async (t) => {
        const where = { id };
        if (academicYearId) where.academicYearId = academicYearId;

        const job = await NotificationJob.findOne({ where, transaction: t });
        if (!job) {
            const err = new Error('Notification job not found');
            err.statusCode = 404;
            throw err;
        }

        if (inMemoryTimers.has(job.id)) {
            clearTimeout(inMemoryTimers.get(job.id));
            inMemoryTimers.delete(job.id);
        }

        if (job.bullJobId) {
            try {
                const queue = getSmsQueue();
                const bullJob = queue ? await queue.getJob(job.bullJobId) : null;
                if (bullJob) await bullJob.remove();
            } catch (qErr) {
                logger.warn(`[NotificationScheduler] BullMQ remove skipped: ${qErr.message}`);
            }
        }

        await recordAuditLog(req, {
            action: 'NOTIFICATION_DELETED',
            entityType: 'NotificationJob',
            entityId: job.id,
            summary: { previousStatus: job.status, channels: job.channels },
        });

        await job.destroy({ transaction: t });
        return { deleted: true, id: job.id };
    });
};

export const retryNotificationJob = async ({ id, academicYearId, req }) => {
    const where = { id };
    if (academicYearId) where.academicYearId = academicYearId;
    const job = await NotificationJob.findOne({ where });
    if (!job) {
        const err = new Error('Notification job not found');
        err.statusCode = 404;
        throw err;
    }

    await job.update({ status: 'QUEUED', errorSummary: null });
    await recordAuditLog(req, {
        action: 'NOTIFICATION_RETRIED',
        entityType: 'NotificationJob',
        entityId: job.id,
    });

    setImmediate(() => {
        executeNotificationJob(job.id).catch((e) => logger.error(e.message));
    });

    return job;
};
