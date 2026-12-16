'use strict';

import db from '../models/index.js';
import logger from '../utils/logger.js';
import { enqueueEmailJob } from '../queues/email.queue.js';
import { emailProcessors } from './email.service.js';
import { dispatchSms, normalizeIndianPhone } from './sms.service.js';

const { SchoolConfig, Student, Teacher, User, ClassroomStudent } = db;

/**
 * Reads global SMS & Email master feature toggles from SchoolConfig.
 */
export const getGlobalNotificationFlags = async () => {
    try {
        const config = await SchoolConfig.findOne({
            attributes: ['smsEnabled', 'emailEnabled', 'smsSettings', 'notificationFeatureToggles'],
            raw: true,
        });
        return {
            smsEnabled: Boolean(config?.smsEnabled),
            emailEnabled: config?.emailEnabled !== false,
            smsSettings: config?.smsSettings || null,
            featureToggles: config?.notificationFeatureToggles || {},
        };
    } catch (err) {
        logger.warn(`[Notification] Failed to read SchoolConfig flags: ${err.message}`);
        return { smsEnabled: false, emailEnabled: true, smsSettings: null, featureToggles: {} };
    }
};

/**
 * Dispatches an Email (via BullMQ queue with direct processor fallback)
 * and optional SMS notification, strictly gated by SchoolConfig global & per-feature toggles.
 * Returns explicit channel disclosure: channelsUsed, channelLabel, skipReasons.
 */
export const dispatchNotification = async ({
    featureKey = null,
    emailType = null,
    emailPayload = null,
    phone = null,
    smsMessage = null,
    smsTemplateId = null,
    allowEmail = true,
    allowSms = true,
}) => {
    const flags = await getGlobalNotificationFlags();
    const featureRule = featureKey ? flags.featureToggles?.[featureKey] : null;
    const featureEmailOn = featureRule ? featureRule.email !== false : true;
    const featureSmsOn = featureRule ? featureRule.sms !== false : true;

    const results = {
        email: null,
        sms: null,
        channelsUsed: [],
        channelLabel: 'NONE',
        skipReasons: [],
    };

    if (allowEmail && flags.emailEnabled && featureEmailOn && emailType && emailPayload) {
        try {
            const queued = await enqueueEmailJob(emailType, emailPayload);
            if (!queued && typeof emailProcessors[emailType] === 'function') {
                await emailProcessors[emailType](emailPayload);
                results.email = { dispatched: 'direct', type: emailType };
            } else {
                results.email = { dispatched: 'queued', type: emailType };
            }
            results.channelsUsed.push('EMAIL');
        } catch (err) {
            logger.error(`[Notification] Email dispatch failed (${emailType}): ${err.message}`);
            results.email = { error: err.message };
        }
    } else if (emailType && emailPayload) {
        const reason = !allowEmail
            ? 'EMAIL_DISABLED_BY_CALLER'
            : !flags.emailEnabled
              ? 'EMAIL_DISABLED_GLOBALLY'
              : 'EMAIL_DISABLED_FOR_FEATURE';
        results.email = { skipped: true, reason };
        results.skipReasons.push(reason);
    }

    if (allowSms && flags.smsEnabled && featureSmsOn && phone && smsMessage) {
        try {
            results.sms = await dispatchSms({
                to: phone,
                message: smsMessage,
                templateId: smsTemplateId,
                featureKey,
            });
            if (!results.sms?.skipped) {
                results.channelsUsed.push('SMS');
            } else if (results.sms?.reason) {
                results.skipReasons.push(results.sms.reason);
            }
        } catch (err) {
            logger.error(`[Notification] SMS dispatch failed: ${err.message}`);
            results.sms = { error: err.message };
        }
    } else if (phone && smsMessage) {
        const reason = !allowSms
            ? 'SMS_DISABLED_BY_CALLER'
            : !flags.smsEnabled
              ? 'SMS_DISABLED_GLOBALLY'
              : 'SMS_DISABLED_FOR_FEATURE';
        results.sms = { skipped: true, reason };
        results.skipReasons.push(reason);
    }

    results.channelLabel = results.channelsUsed.length > 0 ? results.channelsUsed.join(' + ') : 'NONE';
    logger.info(
        `[Notification] feature=${featureKey || 'GENERAL'} channels=${results.channelLabel}${
            results.skipReasons.length ? ` skipped=${results.skipReasons.join(',')}` : ''
        }`
    );

    return results;
};

export const notifyStudentAbsence = async ({
    parentEmail,
    parentPhone,
    studentName,
    date,
    classroomName,
}) =>
    dispatchNotification({
        featureKey: 'STUDENT_ABSENCE',
        emailType: parentEmail ? 'STUDENT_ABSENCE_ALERT' : null,
        emailPayload: parentEmail ? { parentEmail, studentName, date, classroomName } : null,
        phone: parentPhone,
        smsMessage: `Absence Alert: ${studentName} (${classroomName || 'Class'}) was marked ABSENT on ${date}.`,
    });

export const notifyFeeReminder = async ({
    parentEmail,
    parentPhone,
    studentName,
    invoiceNumber,
    payableAmount,
    dueDate,
    periodKey,
}) =>
    dispatchNotification({
        featureKey: 'FEE_REMINDER',
        emailType: parentEmail ? 'FEE_REMINDER' : null,
        emailPayload: parentEmail
            ? { parentEmail, studentName, invoiceNumber, payableAmount, dueDate, periodKey }
            : null,
        phone: parentPhone,
        smsMessage: `Fee Reminder: INR ${Number(payableAmount || 0).toLocaleString('en-IN')} due on ${dueDate} for ${studentName} (Inv: ${invoiceNumber}).`,
    });

export const notifyFeeReceipt = async ({
    parentEmail,
    parentPhone,
    studentName,
    receiptNumber,
    amountPaid,
    paymentDate,
}) =>
    dispatchNotification({
        featureKey: 'FEE_RECEIPT',
        emailType: parentEmail ? 'SYSTEM_NOTIFICATION' : null,
        emailPayload: parentEmail
            ? {
                  email: parentEmail,
                  userName: studentName,
                  title: `Fee Receipt ${receiptNumber}`,
                  bodyText: `We have received INR ${Number(amountPaid || 0).toLocaleString('en-IN')} on ${paymentDate} for ${studentName}.`,
              }
            : null,
        phone: parentPhone,
        smsMessage: `Fee Receipt ${receiptNumber}: INR ${Number(amountPaid || 0).toLocaleString('en-IN')} received on ${paymentDate} for ${studentName}.`,
    });

export const notifyLeaveStatusUpdate = async ({
    recipientEmail,
    recipientPhone,
    recipientName,
    leaveType,
    fromDate,
    toDate,
    status,
    decisionRemark = '',
    isStudent = false,
}) =>
    dispatchNotification({
        featureKey: 'LEAVE_STATUS',
        emailType: recipientEmail ? (isStudent ? 'STUDENT_LEAVE_DECIDED' : 'TEACHER_LEAVE_DECIDED') : null,
        emailPayload: recipientEmail
            ? { recipientEmail, recipientName, leaveType, fromDate, toDate, status, decisionRemark }
            : null,
        phone: parentOrRecipientPhone(recipientPhone),
        smsMessage: `Leave ${status}: ${recipientName}'s ${leaveType || 'leave'} (${fromDate} to ${toDate}) has been ${status}.`,
    });

const parentOrRecipientPhone = (p) => p || null;

export const notifyHomeworkAssigned = async ({
    recipientEmail,
    recipientPhone,
    studentName,
    title,
    subjectName,
    dueDate,
}) =>
    dispatchNotification({
        featureKey: 'HOMEWORK_ASSIGNED',
        emailType: recipientEmail ? 'HOMEWORK_ASSIGNED' : null,
        emailPayload: recipientEmail ? { recipientEmail, studentName, title, subjectName, dueDate } : null,
        phone: recipientPhone,
        smsMessage: `New Homework (${subjectName || 'General'}): "${title}" due ${dueDate || 'soon'}.`,
    });

export const notifySalarySlip = async ({
    teacherEmail,
    teacherPhone,
    teacherName,
    month,
    year,
    netSalary,
}) =>
    dispatchNotification({
        featureKey: 'SALARY_SLIP',
        emailType: teacherEmail ? 'SALARY_SLIP_EMAIL' : null,
        emailPayload: teacherEmail ? { teacherEmail, teacherName, month, year, netSalary } : null,
        phone: teacherPhone,
        smsMessage: `Salary Slip (${month}/${year}): Net payable INR ${Number(netSalary || 0).toFixed(2)} processed for ${teacherName}.`,
    });

export const notifyLoginOtp = async ({ email, phone = null, userName = 'User', otp }) =>
    dispatchNotification({
        featureKey: 'AUTH_OTP_RESET',
        emailType: email ? 'LOGIN_OTP' : null,
        emailPayload: email ? { email, userName, otp } : null,
        phone,
        smsMessage: `Your School ERP verification OTP is ${otp}. Valid for 10 minutes. Do not share it.`,
    });

export const notifyPasswordReset = async ({ email, phone = null, resetLink }) =>
    dispatchNotification({
        featureKey: 'AUTH_OTP_RESET',
        emailType: email ? 'PASSWORD_RESET' : null,
        emailPayload: email ? { email, resetLink } : null,
        phone,
        smsMessage: `School ERP: A password reset link has been sent to your registered email.`,
    });

export const notifyAdmissionStatus = async ({
    parentEmail,
    parentPhone,
    studentName,
    status,
    applicationNumber = '',
}) =>
    dispatchNotification({
        featureKey: 'ADMISSION_STATUS',
        emailType: parentEmail ? 'SYSTEM_NOTIFICATION' : null,
        emailPayload: parentEmail
            ? {
                  email: parentEmail,
                  userName: studentName,
                  title: `Admission ${status}`,
                  bodyText: `Admission application${applicationNumber ? ` (${applicationNumber})` : ''} for ${studentName} is now ${status}.`,
              }
            : null,
        phone: parentPhone,
        smsMessage: `Admission Update: Application${applicationNumber ? ` (${applicationNumber})` : ''} for ${studentName} is ${status}.`,
    });

export const notifyExamPublished = async ({
    parentEmail,
    parentPhone,
    studentName,
    examName,
    status = 'PUBLISHED',
}) =>
    dispatchNotification({
        featureKey: 'EXAM_PUBLISH',
        emailType: parentEmail ? 'SYSTEM_NOTIFICATION' : null,
        emailPayload: parentEmail
            ? {
                  email: parentEmail,
                  userName: studentName,
                  title: `Exam ${status}: ${examName}`,
                  bodyText: `${examName} update (${status}) is now available for ${studentName} on the School ERP portal.`,
              }
            : null,
        phone: parentPhone,
        smsMessage: `Exam Update: ${examName} (${status}) for ${studentName} is now live on the School ERP portal.`,
    });

export const notifyWelcomeCredentials = async ({
    email,
    phone = null,
    userName,
    roleName = 'User',
}) =>
    dispatchNotification({
        featureKey: 'WELCOME_CREDENTIALS',
        emailType: email ? 'SYSTEM_NOTIFICATION' : null,
        emailPayload: email
            ? {
                  email,
                  userName,
                  title: `Welcome to School ERP (${roleName})`,
                  bodyText: `Your ${roleName} account has been created. Please sign in using your registered email (${email}).`,
              }
            : null,
        phone,
        smsMessage: `Welcome ${userName}! Your School ERP ${roleName} account is active. Sign in with ${email || 'your registered credentials'}.`,
    });

export const notifyRequestAccess = async ({
    adminEmail,
    requesterName,
    requesterEmail,
    reason = '',
}) =>
    dispatchNotification({
        featureKey: 'REQUEST_ACCESS',
        emailType: adminEmail ? 'SYSTEM_NOTIFICATION' : null,
        emailPayload: adminEmail
            ? {
                  email: adminEmail,
                  userName: 'Admin',
                  title: `New Access Request from ${requesterName}`,
                  bodyText: `${requesterName} (${requesterEmail}) requested ERP access.${reason ? ` Reason: ${reason}` : ''}`,
              }
            : null,
    });

/**
 * Dispatches Calendar Event notices strictly to the targeted audience
 * and only sends SMS when BOTH SchoolConfig.smsEnabled && event.sendSms are true.
 */
export const notifyCalendarEventNotice = async ({ event, academicYearId = null }) => {
    if (!event || event.status !== 'PUBLISHED') return { skipped: true, reason: 'EVENT_NOT_PUBLISHED' };

    const flags = await getGlobalNotificationFlags();
    const shouldSendSms = flags.smsEnabled && Boolean(event.sendSms);
    const shouldSendEmail = flags.emailEnabled;

    if (!shouldSendSms && !shouldSendEmail) {
        return { skipped: true, reason: 'NOTIFICATIONS_DISABLED' };
    }

    const audience = event.target_audience || 'ALL';
    const recipients = new Map();

    const addRecipient = (email, phone, name) => {
        const key = `${email || ''}|${phone || ''}`;
        if (!email && !phone) return;
        if (!recipients.has(key)) recipients.set(key, { email, phone, name: name || 'Member' });
    };

    if (audience === 'CLASS' && event.target_class_id) {
        const enrollWhere = { classroomId: event.target_class_id };
        if (academicYearId) enrollWhere.academicYearId = academicYearId;
        const enrollments = await ClassroomStudent.findAll({
            where: enrollWhere,
            include: [
                {
                    model: Student,
                    as: 'student',
                    attributes: ['id', 'guardianPhone', 'fatherPhone', 'motherPhone'],
                    include: [{ model: User, as: 'account', attributes: ['email', 'firstName', 'lastName'] }],
                },
            ],
        });
        for (const en of enrollments) {
            const st = en.student;
            addRecipient(
                st?.account?.email,
                st?.guardianPhone || st?.fatherPhone || st?.motherPhone,
                st?.account ? `${st.account.firstName || ''} ${st.account.lastName || ''}`.trim() : 'Student'
            );
        }
    } else {
        if (audience === 'ALL' || audience === 'STUDENTS') {
            const students = await Student.findAll({
                where: { status: 'ACTIVE' },
                attributes: ['id', 'guardianPhone', 'fatherPhone', 'motherPhone'],
                include: [{ model: User, as: 'account', attributes: ['email', 'firstName', 'lastName'] }],
            });
            for (const st of students) {
                addRecipient(
                    st?.account?.email,
                    st?.guardianPhone || st?.fatherPhone || st?.motherPhone,
                    st?.account ? `${st.account.firstName || ''} ${st.account.lastName || ''}`.trim() : 'Student'
                );
            }
        }
        if (audience === 'ALL' || audience === 'STAFF') {
            const teachers = await Teacher.findAll({
                attributes: ['id', 'phone'],
                include: [{ model: User, as: 'account', attributes: ['email', 'firstName', 'lastName'] }],
            });
            for (const t of teachers) {
                addRecipient(
                    t?.account?.email,
                    t?.phone,
                    t?.account ? `${t.account.firstName || ''} ${t.account.lastName || ''}`.trim() : 'Staff'
                );
            }
        }
    }

    const smsBody = `School Notice (${event.type}): ${event.title} on ${new Date(event.start_date).toISOString().slice(0, 10)}.`;
    const seenPhones = new Set();
    let dispatched = 0;

    for (const r of recipients.values()) {
        const normalizedPhone = normalizeIndianPhone(r.phone)?.e164 || null;
        const uniquePhone = normalizedPhone && !seenPhones.has(normalizedPhone) ? normalizedPhone : null;
        if (uniquePhone) {
            seenPhones.add(uniquePhone);
        }

        await dispatchNotification({
            featureKey: 'CALENDAR_EVENTS',
            allowEmail: shouldSendEmail,
            allowSms: shouldSendSms,
            emailType: r.email ? 'SYSTEM_NOTIFICATION' : null,
            emailPayload: r.email
                ? {
                      email: r.email,
                      userName: r.name,
                      title: `${event.type}: ${event.title}`,
                      bodyText: event.description || smsBody,
                  }
                : null,
            phone: uniquePhone,
            smsMessage: smsBody,
        });
        dispatched++;
    }

    return { dispatched, audience };
};
