'use strict';

import { Op } from 'sequelize';
import PDFDocument from 'pdfkit';
import db from '../models/index.js';

const {
    Student,
    User,
    Classroom,
    ClassroomStudent,
    StudentInvoice,
    FeePayment,
    StudentAttendance,
    Exam,
    ExamSchedule,
    ExamResult,
    SchoolConfig,
} = db;

const escapeCsvCell = (val) => {
    const str = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
};

export const buildReportCsv = (headers, rows) => {
    const head = headers.map(escapeCsvCell).join(',');
    const body = rows.map((r) => r.map(escapeCsvCell).join(','));
    return [head, ...body].join('\n');
};

export const buildReportPdfBuffer = async ({ title, subtitle, headers, rows }) => {
    const cfg = await SchoolConfig.findOne({ attributes: ['schoolName'] });
    const schoolName = cfg?.schoolName || 'School ERP';

    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 36 });
        const chunks = [];
        doc.on('data', (c) => chunks.push(c));
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        doc.on('error', reject);

        doc.fontSize(15).font('Helvetica-Bold').text(schoolName, { align: 'center' });
        doc.moveDown(0.2);
        doc.fontSize(12).font('Helvetica-Bold').text(title, { align: 'center' });
        if (subtitle) {
            doc.fontSize(9).font('Helvetica').fillColor('#555555').text(subtitle, { align: 'center' });
        }
        doc.fillColor('#111111').moveDown(0.8);

        const pageWidth = doc.page.width - 72;
        const colWidth = pageWidth / Math.max(1, headers.length);

        const drawHeader = () => {
            const y = doc.y;
            doc.rect(36, y, pageWidth, 20).fill('#f1f5f9');
            doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(8);
            headers.forEach((h, i) => {
                doc.text(String(h), 40 + i * colWidth, y + 6, {
                    width: colWidth - 6,
                    ellipsis: true,
                    lineBreak: false,
                });
            });
            doc.y = y + 22;
        };

        drawHeader();
        doc.font('Helvetica').fontSize(8).fillColor('#1e293b');

        rows.slice(0, 500).forEach((row, idx) => {
            if (doc.y > doc.page.height - 50) {
                doc.addPage({ size: 'A4', layout: 'landscape', margin: 36 });
                drawHeader();
                doc.font('Helvetica').fontSize(8).fillColor('#1e293b');
            }
            const y = doc.y;
            if (idx % 2 === 1) {
                doc.rect(36, y, pageWidth, 18).fill('#f8fafc');
                doc.fillColor('#1e293b');
            }
            row.forEach((cell, i) => {
                doc.text(String(cell ?? '—'), 40 + i * colWidth, y + 5, {
                    width: colWidth - 6,
                    ellipsis: true,
                    lineBreak: false,
                });
            });
            doc.y = y + 18;
        });

        doc.moveDown(0.8);
        doc.fontSize(7.5).fillColor('#64748b').text(`Generated on ${new Date().toLocaleString('en-IN')} • Total rows: ${rows.length}`, 36);
        doc.end();
    });
};

/**
 * 1. Fee Defaulter List
 */
export const getFeeDefaultersReport = async ({ academicYearId, classroomId = null, minDue = 0 }) => {
    const invWhere = {
        status: { [Op.in]: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
    };
    if (academicYearId) invWhere.academicYearId = academicYearId;

    const invoices = await StudentInvoice.findAll({
        where: invWhere,
        include: [
            {
                model: Student,
                as: 'student',
                attributes: ['id', 'studentId', 'admissionNumber', 'guardianName', 'guardianPhone'],
                include: [
                    { model: User, as: 'account', attributes: ['firstName', 'lastName', 'email'] },
                    {
                        model: ClassroomStudent,
                        as: 'classroomEnrollments',
                        required: Boolean(classroomId),
                        where: classroomId ? { classroomId } : undefined,
                        include: [{ model: Classroom, as: 'classroom', attributes: ['id', 'name', 'section'] }],
                    },
                ],
            },
        ],
        order: [['dueDate', 'ASC']],
    });

    const grouped = new Map();
    for (const inv of invoices) {
        const stu = inv.student;
        if (!stu) continue;
        if (classroomId && (!stu.classroomEnrollments || stu.classroomEnrollments.length === 0)) continue;

        const due = Math.max(0, Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0));
        if (due <= 0) continue;

        const prev = grouped.get(stu.id) || {
            studentId: stu.id,
            admissionNumber: stu.admissionNumber || stu.studentId || '—',
            studentName: `${stu.account?.firstName || ''} ${stu.account?.lastName || ''}`.trim() || 'Student',
            classroom: stu.classroomEnrollments?.[0]?.classroom
                ? `${stu.classroomEnrollments[0].classroom.name} - ${stu.classroomEnrollments[0].classroom.section}`
                : 'Unassigned',
            guardianPhone: stu.guardianPhone || '—',
            invoiceCount: 0,
            totalBilled: 0,
            totalPaid: 0,
            totalDue: 0,
            earliestDueDate: inv.dueDate || '—',
        };

        prev.invoiceCount += 1;
        prev.totalBilled = parseFloat((prev.totalBilled + Number(inv.totalAmount || 0)).toFixed(2));
        prev.totalPaid = parseFloat((prev.totalPaid + Number(inv.paidAmount || 0)).toFixed(2));
        prev.totalDue = parseFloat((prev.totalDue + due).toFixed(2));
        if (inv.dueDate && (prev.earliestDueDate === '—' || inv.dueDate < prev.earliestDueDate)) {
            prev.earliestDueDate = inv.dueDate;
        }
        grouped.set(stu.id, prev);
    }

    const minAmount = Number(minDue || 0);
    const rows = Array.from(grouped.values())
        .filter((r) => r.totalDue >= minAmount)
        .sort((a, b) => b.totalDue - a.totalDue);

    return {
        title: 'Fee Defaulter List',
        headers: ['Admission No', 'Student Name', 'Class', 'Guardian Phone', 'Pending Invoices', 'Billed (INR)', 'Paid (INR)', 'Balance Due (INR)', 'Oldest Due Date'],
        rows: rows.map((r) => [
            r.admissionNumber,
            r.studentName,
            r.classroom,
            r.guardianPhone,
            r.invoiceCount,
            r.totalBilled.toFixed(2),
            r.totalPaid.toFixed(2),
            r.totalDue.toFixed(2),
            r.earliestDueDate,
        ]),
        items: rows,
        summary: {
            defaulterCount: rows.length,
            totalOutstanding: parseFloat(rows.reduce((s, r) => s + r.totalDue, 0).toFixed(2)),
        },
    };
};

/**
 * 2. Daily / Monthly Collection Register
 */
export const getCollectionRegisterReport = async ({ academicYearId, fromDate = null, toDate = null, paymentMode = null }) => {
    const payWhere = { status: 'SUCCESS' };
    if (paymentMode && paymentMode !== 'all') payWhere.paymentMode = paymentMode;
    if (fromDate && toDate) {
        payWhere.paymentDate = { [Op.between]: [fromDate, toDate] };
    } else if (fromDate) {
        payWhere.paymentDate = { [Op.gte]: fromDate };
    } else if (toDate) {
        payWhere.paymentDate = { [Op.lte]: toDate };
    }

    const payments = await FeePayment.findAll({
        where: payWhere,
        include: [
            {
                model: StudentInvoice,
                as: 'invoice',
                required: true,
                where: academicYearId ? { academicYearId } : undefined,
                attributes: ['id', 'invoiceNumber', 'title'],
            },
            {
                model: Student,
                as: 'student',
                attributes: ['id', 'admissionNumber'],
                include: [
                    { model: User, as: 'account', attributes: ['firstName', 'lastName'] },
                    {
                        model: ClassroomStudent,
                        as: 'classroomEnrollments',
                        required: false,
                        include: [{ model: Classroom, as: 'classroom', attributes: ['name', 'section'] }],
                    },
                ],
            },
        ],
        order: [['paymentDate', 'DESC'], ['createdAt', 'DESC']],
    });

    const items = payments.map((p) => {
        const room = p.student?.classroomEnrollments?.[0]?.classroom;
        return {
            receiptNumber: p.receiptNumber,
            paymentDate: p.paymentDate,
            admissionNumber: p.student?.admissionNumber || '—',
            studentName: `${p.student?.account?.firstName || ''} ${p.student?.account?.lastName || ''}`.trim() || 'Student',
            classroom: room ? `${room.name} - ${room.section}` : '—',
            invoiceNumber: p.invoice?.invoiceNumber || '—',
            paymentMode: p.paymentMode,
            amount: Number(p.amount || 0),
        };
    });

    return {
        title: 'Fee Collection Register',
        headers: ['Receipt No', 'Date', 'Admission No', 'Student Name', 'Class', 'Invoice No', 'Mode', 'Amount (INR)'],
        rows: items.map((r) => [
            r.receiptNumber,
            r.paymentDate,
            r.admissionNumber,
            r.studentName,
            r.classroom,
            r.invoiceNumber,
            r.paymentMode,
            r.amount.toFixed(2),
        ]),
        items,
        summary: {
            receiptCount: items.length,
            totalCollected: parseFloat(items.reduce((s, r) => s + r.amount, 0).toFixed(2)),
        },
    };
};

/**
 * 3. Attendance Percentage Register
 */
export const getAttendanceRegisterReport = async ({ academicYearId, classroomId = null, fromDate = null, toDate = null }) => {
    const attWhere = {};
    if (fromDate && toDate) attWhere.date = { [Op.between]: [fromDate, toDate] };
    else if (fromDate) attWhere.date = { [Op.gte]: fromDate };
    else if (toDate) attWhere.date = { [Op.lte]: toDate };

    const enrollments = await ClassroomStudent.findAll({
        where: classroomId ? { classroomId } : undefined,
        include: [
            {
                model: Classroom,
                as: 'classroom',
                required: true,
                where: academicYearId ? { academicYearId } : undefined,
                attributes: ['id', 'name', 'section'],
            },
            {
                model: Student,
                as: 'student',
                required: true,
                attributes: ['id', 'admissionNumber'],
                include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
            },
        ],
    });

    const studentIds = enrollments.map((e) => e.studentId);
    const records = studentIds.length
        ? await StudentAttendance.findAll({
              where: { ...attWhere, studentId: { [Op.in]: studentIds } },
              attributes: ['studentId', 'status'],
              raw: true,
          })
        : [];

    const statsByStudent = new Map();
    for (const r of records) {
        const cur = statsByStudent.get(r.studentId) || { total: 0, present: 0, absent: 0, late: 0 };
        cur.total += 1;
        if (r.status === 'present') cur.present += 1;
        else if (r.status === 'late') cur.late += 1;
        else if (r.status === 'absent') cur.absent += 1;
        statsByStudent.set(r.studentId, cur);
    }

    const items = enrollments.map((e) => {
        const st = statsByStudent.get(e.studentId) || { total: 0, present: 0, absent: 0, late: 0 };
        const pct = st.total > 0 ? parseFloat((((st.present + st.late) / st.total) * 100).toFixed(1)) : 100;
        return {
            admissionNumber: e.student?.admissionNumber || '—',
            studentName: `${e.student?.account?.firstName || ''} ${e.student?.account?.lastName || ''}`.trim() || 'Student',
            classroom: `${e.classroom.name} - ${e.classroom.section}`,
            rollNumber: e.rollNumber || '—',
            totalDays: st.total,
            presentDays: st.present,
            lateDays: st.late,
            absentDays: st.absent,
            attendancePct: pct,
        };
    });

    return {
        title: 'Attendance Percentage Register',
        headers: ['Admission No', 'Student Name', 'Class', 'Roll No', 'Total Days', 'Present', 'Late', 'Absent', 'Attendance %'],
        rows: items.map((r) => [
            r.admissionNumber,
            r.studentName,
            r.classroom,
            r.rollNumber,
            r.totalDays,
            r.presentDays,
            r.lateDays,
            r.absentDays,
            `${r.attendancePct}%`,
        ]),
        items,
        summary: {
            studentCount: items.length,
            avgAttendancePct: items.length
                ? parseFloat((items.reduce((s, r) => s + r.attendancePct, 0) / items.length).toFixed(1))
                : 0,
        },
    };
};

/**
 * 4. Strength / Gender / Category (Quota) Report
 */
export const getStrengthCategoryReport = async ({ academicYearId }) => {
    const classrooms = await Classroom.findAll({
        where: academicYearId ? { academicYearId } : undefined,
        include: [
            {
                model: ClassroomStudent,
                as: 'enrollments',
                required: false,
                include: [{ model: Student, as: 'student', attributes: ['id', 'gender', 'quota'] }],
            },
        ],
        order: [['name', 'ASC'], ['section', 'ASC']],
    });

    const items = classrooms.map((c) => {
        const rows = c.enrollments || [];
        let male = 0;
        let female = 0;
        let other = 0;
        const quotas = { GENERAL: 0, RTE: 0, STAFF: 0, MANAGEMENT: 0, EWS: 0, OTHER: 0 };

        for (const e of rows) {
            const g = String(e.student?.gender || '').toLowerCase();
            if (g === 'male') male += 1;
            else if (g === 'female') female += 1;
            else other += 1;

            const q = String(e.student?.quota || 'GENERAL').toUpperCase();
            quotas[q] = (quotas[q] || 0) + 1;
        }

        return {
            classroom: `${c.name} - ${c.section}`,
            total: rows.length,
            male,
            female,
            other,
            ...quotas,
        };
    });

    return {
        title: 'Class Strength, Gender & Quota Report',
        headers: ['Class / Section', 'Total', 'Male', 'Female', 'Other', 'GENERAL', 'RTE', 'EWS', 'STAFF', 'MANAGEMENT'],
        rows: items.map((r) => [
            r.classroom,
            r.total,
            r.male,
            r.female,
            r.other,
            r.GENERAL,
            r.RTE,
            r.EWS,
            r.STAFF,
            r.MANAGEMENT,
        ]),
        items,
        summary: {
            totalClassrooms: items.length,
            totalStudents: items.reduce((s, r) => s + r.total, 0),
        },
    };
};

/**
 * 5. Exam Toppers & Class Performance Report
 */
export const getExamToppersReport = async ({ academicYearId, examId = null, classroomId = null }) => {
    const examWhere = academicYearId ? { academicYearId } : undefined;
    const schedWhere = {};
    if (examId && examId !== 'all') schedWhere.examId = examId;
    if (classroomId && classroomId !== 'all') schedWhere.classroomId = classroomId;

    const results = await ExamResult.findAll({
        include: [
            {
                model: ExamSchedule,
                as: 'schedule',
                required: true,
                where: schedWhere,
                include: [
                    { model: Exam, as: 'exam', required: true, where: examWhere, attributes: ['id', 'name'] },
                    { model: Classroom, as: 'classroom', attributes: ['id', 'name', 'section'] },
                ],
            },
            {
                model: Student,
                as: 'student',
                required: true,
                attributes: ['id', 'admissionNumber'],
                include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
            },
        ],
    });

    const grouped = new Map();
    for (const r of results) {
        const key = `${r.studentId}_${r.schedule.examId}`;
        const cur = grouped.get(key) || {
            admissionNumber: r.student?.admissionNumber || '—',
            studentName: `${r.student?.account?.firstName || ''} ${r.student?.account?.lastName || ''}`.trim() || 'Student',
            examName: r.schedule?.exam?.name || 'Exam',
            classroom: r.schedule?.classroom ? `${r.schedule.classroom.name} - ${r.schedule.classroom.section}` : '—',
            obtained: 0,
            maxMarks: 0,
            subjectsCount: 0,
        };
        cur.obtained += Number(r.marksObtained || 0);
        cur.maxMarks += Number(r.schedule?.maxMarks || 100);
        cur.subjectsCount += 1;
        grouped.set(key, cur);
    }

    const items = Array.from(grouped.values())
        .map((r) => ({
            ...r,
            percentage: r.maxMarks > 0 ? parseFloat(((r.obtained / r.maxMarks) * 100).toFixed(2)) : 0,
        }))
        .sort((a, b) => b.percentage - a.percentage)
        .map((r, idx) => ({ rank: idx + 1, ...r }));

    return {
        title: 'Exam Toppers & Class Performance',
        headers: ['Rank', 'Admission No', 'Student Name', 'Exam', 'Class', 'Subjects', 'Obtained', 'Max Marks', 'Percentage'],
        rows: items.map((r) => [
            r.rank,
            r.admissionNumber,
            r.studentName,
            r.examName,
            r.classroom,
            r.subjectsCount,
            r.obtained.toFixed(1),
            r.maxMarks.toFixed(1),
            `${r.percentage}%`,
        ]),
        items,
        summary: {
            evaluatedStudents: items.length,
            topPercentage: items[0]?.percentage || 0,
        },
    };
};
