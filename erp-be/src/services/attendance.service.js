'use strict';

import { Op } from 'sequelize';
import db from '../models/index.js';
import { recordAuditLog } from './audit.service.js';

const { TeacherAttendance, sequelize } = db;

export const getTeacherMonthlyAttendance = async (teacherId, month, year) => {
    const m = parseInt(month, 10) || new Date().getMonth() + 1;
    const y = parseInt(year, 10) || new Date().getFullYear();

    const start = `${y}-${String(m).padStart(2, '0')}-01`;
    const end = new Date(y, m, 0).toISOString().split('T')[0];

    const records = await TeacherAttendance.findAll({
        where: { teacherId, date: { [Op.between]: [start, end] } },
        order: [['date', 'ASC']],
    });

    const summary = {
        present: records.filter((r) => r.status === 'present').length,
        absent: records.filter((r) => r.status === 'absent').length,
        halfDay: records.filter((r) => r.status === 'half_day').length,
        onLeave: records.filter((r) => r.status === 'on_leave').length,
        late: records.filter((r) => r.status === 'late').length,
        totalHours: records.reduce((s, r) => s + parseFloat(r.hoursWorked || 0), 0).toFixed(2),
    };

    return { records, summary, month: m, year: y };
};

export const markTeacherAttendance = async ({
    teacherId,
    date,
    checkIn,
    checkOut,
    status = 'present',
    leaveType = 'none',
    remarks = '',
    hoursWorked,
    actorUserId = null,
    academicYearId = null,
    req = null,
}) => {
    let hours = hoursWorked;
    if (!hours && checkIn && checkOut) {
        const [ih, im] = String(checkIn).split(':').map(Number);
        const [oh, om] = String(checkOut).split(':').map(Number);
        hours = (oh * 60 + om - (ih * 60 + im)) / 60;
        if (hours < 0) hours = 0;
    }

    return sequelize.transaction(async (transaction) => {
        const [record, created] = await TeacherAttendance.upsert(
            {
                teacherId,
                date,
                checkIn,
                checkOut,
                hoursWorked: hours ? parseFloat(hours).toFixed(2) : null,
                status,
                leaveType,
                source: 'manual',
                remarks,
            },
            { returning: true, transaction }
        );

        await recordAuditLog({
            actorUserId,
            action: created ? 'STAFF_ATTENDANCE_MARKED' : 'STAFF_ATTENDANCE_UPDATED',
            entityType: 'TeacherAttendance',
            entityId: record?.id || null,
            academicYearId,
            summary: { teacherId, date, status },
            req,
            transaction,
        });

        return { record, created };
    });
};
