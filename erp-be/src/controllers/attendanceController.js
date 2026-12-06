'use strict';

import { Op } from 'sequelize';
import db from '../models/index.js';
const { TeacherAttendance, Teacher, User } = db;
import { success, error } from '../utils/apiResponse.js';
import { getTeacherMonthlyAttendance, markTeacherAttendance } from '../services/attendance.service.js';

// ─── GET /api/attendance/teacher/:teacherId?month=&year= ─────────────────────
const getTeacherAttendance = async (req, res, next) => {
    try {
        const { teacherId } = req.params;
        const result = await getTeacherMonthlyAttendance(teacherId, req.query.month, req.query.year);
        return success(res, result);
    } catch (err) { next(err); }
};

// ─── POST /api/attendance/teacher — manual entry ─────────────────────────────
const markAttendance = async (req, res, next) => {
    try {
        const {
            teacherId, date, checkIn, checkOut,
            status = 'present', leaveType = 'none', remarks = '', hoursWorked,
        } = req.body;

        if (!teacherId || !date) return error(res, 'teacherId and date are required', 422);

        const { record, created } = await markTeacherAttendance({
            teacherId,
            date,
            checkIn,
            checkOut,
            status,
            leaveType,
            remarks,
            hoursWorked,
            actorUserId: req.user?.id || null,
            academicYearId: req.academicYearId || null,
            req,
        });

        return success(res, { record }, created ? 'Attendance marked' : 'Attendance updated', 201);
    } catch (err) { next(err); }
};

// ─── POST /api/attendance/biometric — biometric device hook ─────────────────
/**
 * Endpoint for authenticated biometric devices to push entry/exit times.
 * Device sends: { deviceId, employeeCode, timestamp, type: 'in'|'out' }
 */
const biometricEntry = async (req, res, next) => {
    try {
        const { deviceId, employeeCode, timestamp, type } = req.body;

        const teacher = await Teacher.findOne({
            where: { employeeNumber: employeeCode },
            attributes: ['id', 'dailyWorkingHours'],
        });
        if (!teacher) {
            logger.warn(`[BIOMETRIC] Ingestion failed: No teacher found with employeeCode ${employeeCode} on device ${deviceId || 'N/A'}`);
            return error(res, `No teacher found with employee code: ${employeeCode}`, 404);
        }

        const dt = new Date(timestamp);
        if (isNaN(dt.getTime())) {
            return error(res, 'Invalid timestamp provided', 400);
        }

        const date = dt.toISOString().split('T')[0];
        const time = dt.toTimeString().split(' ')[0]; // HH:MM:SS

        const existing = await TeacherAttendance.findOne({ where: { teacherId: teacher.id, date } });

        if (type === 'in') {
            // Deduplicate: If already checked in within last 2 minutes, ignore bounce
            if (existing && existing.checkIn) {
                const [ih, im, isec] = existing.checkIn.split(':').map(Number);
                const [nh, nm, nsec] = time.split(':').map(Number);
                const diffSecs = Math.abs((nh * 3600 + nm * 60 + (nsec || 0)) - (ih * 3600 + im * 60 + (isec || 0)));
                if (diffSecs < 120) {
                    return success(res, { record: existing }, 'Check-in duplicate ignored (bounced punch)');
                }
            }

            const [record] = await TeacherAttendance.upsert({
                teacherId: teacher.id,
                date,
                checkIn: existing?.checkIn ?? time,
                status: 'present',
                source: 'biometric',
                leaveType: 'none',
            }, { returning: true });
            
            logger.info(`[BIOMETRIC] Teacher ${employeeCode} checked in at ${time} on ${date} (Device: ${deviceId || 'default'})`);
            return success(res, { record }, 'Check-in recorded successfully');
        }

        if (type === 'out') {
            if (!existing) {
                return error(res, 'No check-in record found for this date. Check-in must precede check-out.', 422);
            }

            let hoursWorked = null;
            if (existing.checkIn) {
                const [ih, im] = existing.checkIn.split(':').map(Number);
                const [oh, om] = time.split(':').map(Number);
                const h = ((oh * 60 + om) - (ih * 60 + im)) / 60;
                hoursWorked = Math.max(0, h).toFixed(2);
            }

            await existing.update({ checkOut: time, hoursWorked, source: 'biometric' });
            logger.info(`[BIOMETRIC] Teacher ${employeeCode} checked out at ${time} on ${date} (Hours: ${hoursWorked})`);
            return success(res, { record: existing }, 'Check-out recorded successfully');
        }

        return error(res, 'type must be "in" or "out"', 422);
    } catch (err) { next(err); }
};

// ─── GET /api/attendance/teacher/:teacherId/today ─────────────────────────────
const getTodayAttendance = async (req, res, next) => {
    try {
        const today = new Date().toISOString().split('T')[0];
        const record = await TeacherAttendance.findOne({
            where: { teacherId: req.params.teacherId, date: today },
        });
        return success(res, { record, date: today });
    } catch (err) { next(err); }
};

export { getTeacherAttendance, markAttendance, biometricEntry, getTodayAttendance };
