'use strict';

import { createRequire } from 'module';
import { ZipArchive } from 'archiver';
import { Op } from 'sequelize';
import db from '../models/index.js';
import { recordAuditLog } from './audit.service.js';

const require = createRequire(import.meta.url);
const ExcelJS = require('exceljs');

const {
    AcademicYear,
    AcademicClass,
    AdmissionApplication,
    AdmissionForm,
    BuildingBlock,
    CalendarEvent,
    Classroom,
    ClassroomStudent,
    ClassroomSubject,
    CoScholasticAssessment,
    Department,
    Exam,
    ExamResult,
    ExamSchedule,
    FeeHead,
    FeePayment,
    FeePaymentReversal,
    FeeRefund,
    FeeStructure,
    FeeStructureDiscount,
    FeeStructureItem,
    Homework,
    LeaveType,
    SalarySlip,
    SchoolConfig,
    Student,
    StudentAttendance,
    StudentConcession,
    StudentInvoice,
    StudentLeaveRequest,
    Subject,
    SystemAuditLog,
    Teacher,
    TeacherAttendance,
    TeacherLeaveRequest,
    Timetable,
    User,
} = db;

export const EXPORT_MODULE_KEYS = [
    'session_summary',
    'students',
    'teachers',
    'classes',
    'subjects',
    'fee_structures',
    'invoices_payments',
    'attendance',
    'exams_results',
    'payroll',
    'other_session_data',
    'admissions',
    'audit_trail',
];

const CURRENCY_FORMAT = '₹#,##0.00';
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const formatUserName = (user) => {
    if (!user) return '';
    return `${user.firstName || ''} ${user.lastName || ''}`.trim();
};

const formatDateOnly = (val) => {
    if (!val) return '';
    if (val instanceof Date) return val.toISOString().slice(0, 10);
    return String(val).slice(0, 10);
};

const formatIstTimestamp = (val) => {
    if (!val) return '';
    const d = val instanceof Date ? val : new Date(val);
    if (Number.isNaN(d.getTime())) return String(val);
    return d.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: 'short',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: true,
    }) + ' IST';
};

const maskLast4 = (val, prefix = 'XXXX-') => {
    const raw = String(val ?? '').replace(/\s+/g, '');
    if (!raw) return 'N/A';
    if (raw.length <= 4) return `${prefix}${raw}`;
    return `${prefix}${raw.slice(-4)}`;
};

const maskGovId = (val) => {
    const raw = String(val ?? '').replace(/\s+/g, '');
    if (!raw) return 'N/A';
    if (raw.length >= 12) return `XXXX-XXXX-${raw.slice(-4)}`;
    if (raw.length > 4) return `XXXXXX${raw.slice(-4)}`;
    return maskLast4(raw);
};

const formatAddress = (addr) => {
    if (!addr) return 'N/A';
    if (typeof addr === 'string') return addr || 'N/A';
    if (typeof addr === 'object') {
        const parts = [addr.line1, addr.line2, addr.street, addr.city, addr.state, addr.pincode, addr.country]
            .filter(Boolean);
        return parts.length ? parts.join(', ') : 'N/A';
    }
    return 'N/A';
};

const formatPreviousSchool = (prev) => {
    if (!prev) return 'N/A';
    if (typeof prev === 'string') return prev || 'N/A';
    if (typeof prev === 'object') {
        const parts = [prev.schoolName || prev.name, prev.lastClass || prev.class, prev.board, prev.tcNumber]
            .filter(Boolean);
        return parts.length ? parts.join(' | ') : 'N/A';
    }
    return 'N/A';
};

const getSessionYearMonthPairs = (startDateStr, endDateStr) => {
    const start = new Date(`${String(startDateStr).slice(0, 10)}T00:00:00Z`);
    const end = new Date(`${String(endDateStr).slice(0, 10)}T00:00:00Z`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
        return [];
    }
    const pairs = [];
    const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), 1));
    const endMonth = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1));
    let guard = 0;
    while (cursor <= endMonth && guard < 36) {
        pairs.push({
            year: cursor.getUTCFullYear(),
            month: cursor.getUTCMonth() + 1,
        });
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
        guard += 1;
    }
    return pairs;
};

const buildPayrollPeriodWhere = (academicYear) => {
    const pairs = getSessionYearMonthPairs(academicYear.startDate, academicYear.endDate);
    if (!pairs.length) {
        return { id: null };
    }
    return {
        [Op.or]: pairs.map((p) => ({ year: p.year, month: p.month })),
    };
};

const addFormattedSheet = (workbook, rawTitle, columns, rows, options = {}) => {
    const {
        currencyKeys = [],
        percentKeys = [],
        totalsRow = null,
        sessionBanner = null,
    } = options;

    const safeTitle = String(rawTitle || 'Sheet')
        .replace(/[:\\/?*[\]]/g, '-')
        .slice(0, 31);

    const headerRowIdx = sessionBanner ? 2 : 1;
    const sheet = workbook.addWorksheet(safeTitle, {
        views: [{ state: 'frozen', ySplit: headerRowIdx }],
    });

    if (sessionBanner) {
        const bannerRow = sheet.addRow([sessionBanner]);
        bannerRow.height = 22;
        if (columns.length > 1) {
            sheet.mergeCells(1, 1, 1, columns.length);
        }
        const cell = bannerRow.getCell(1);
        cell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
    }

    sheet.columns = columns.map((col) => ({
        header: sessionBanner ? undefined : col.header,
        key: col.key,
        width: col.width || Math.max(14, Math.min(40, col.header.length + 6)),
    }));

    let headerRow;
    if (sessionBanner) {
        headerRow = sheet.addRow(columns.map((c) => c.header));
    } else {
        headerRow = sheet.getRow(1);
    }

    headerRow.height = 24;
    headerRow.eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
        cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FF1E293B' },
        };
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.border = {
            bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        };
    });

    const currencySet = new Set(currencyKeys);
    const percentSet = new Set(percentKeys);

    rows.forEach((row, index) => {
        const added = sheet.addRow(row);
        columns.forEach((col, cIdx) => {
            const cell = added.getCell(cIdx + 1);
            if (currencySet.has(col.key) && typeof cell.value === 'number') {
                cell.numFmt = CURRENCY_FORMAT;
            } else if (percentSet.has(col.key) && typeof cell.value === 'number') {
                cell.numFmt = '0.00"%"';
            }
            if (index % 2 === 1) {
                cell.fill = {
                    type: 'pattern',
                    pattern: 'solid',
                    fgColor: { argb: 'FFF8FAFC' },
                };
            }
        });
    });

    if (totalsRow) {
        const totalAdded = sheet.addRow(totalsRow);
        totalAdded.height = 22;
        columns.forEach((col, cIdx) => {
            const cell = totalAdded.getCell(cIdx + 1);
            cell.font = { bold: true, size: 11, color: { argb: 'FF0F172A' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
            cell.border = {
                top: { style: 'medium', color: { argb: 'FF64748B' } },
                bottom: { style: 'double', color: { argb: 'FF64748B' } },
            };
            if (currencySet.has(col.key) && typeof cell.value === 'number') {
                cell.numFmt = CURRENCY_FORMAT;
            } else if (percentSet.has(col.key) && typeof cell.value === 'number') {
                cell.numFmt = '0.00"%"';
            }
        });
    }

    if (columns.length > 0) {
        sheet.autoFilter = {
            from: { row: headerRowIdx, column: 1 },
            to: { row: Math.max(headerRowIdx, headerRowIdx + rows.length), column: columns.length },
        };
    }

    sheet.columns.forEach((col, idx) => {
        let maxLen = String(columns[idx]?.header || '').length + 4;
        col.eachCell?.({ includeEmpty: false }, (cell, rowNum) => {
            if (sessionBanner && rowNum === 1) return;
            const len = String(cell.value ?? '').length;
            if (len + 3 > maxLen) maxLen = len + 3;
        });
        col.width = Math.max(12, Math.min(44, maxLen));
    });

    return sheet;
};

const workbookToBuffer = async (workbook) => {
    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
};

const getSessionClassroomIds = async (academicYearId) => {
    const rows = await Classroom.findAll({
        where: { academicYearId },
        attributes: ['id'],
        raw: true,
    });
    return rows.map((r) => r.id);
};

const getSessionAdmissionsWhere = async (academicYear) => {
    const classroomIds = await getSessionClassroomIds(academicYear.id);
    const formIds = classroomIds.length
        ? (
              await AdmissionForm.findAll({
                  where: { classroomId: { [Op.in]: classroomIds } },
                  attributes: ['id'],
                  raw: true,
              })
          ).map((f) => f.id)
        : [];

    const startDt = new Date(`${formatDateOnly(academicYear.startDate)}T00:00:00Z`);
    const endDt = new Date(`${formatDateOnly(academicYear.endDate)}T23:59:59Z`);

    if (formIds.length) {
        return {
            [Op.or]: [
                { formId: { [Op.in]: formIds } },
                { createdAt: { [Op.between]: [startDt, endDt] } },
            ],
        };
    }
    return { createdAt: { [Op.between]: [startDt, endDt] } };
};

export const getSessionExportCounts = async ({ academicYearId }) => {
    const academicYear = await AcademicYear.findByPk(academicYearId);
    if (!academicYear) {
        const err = new Error('Academic session not found');
        err.statusCode = 404;
        throw err;
    }

    const classroomIds = await getSessionClassroomIds(academicYearId);
    const examScheduleIds = (
        await ExamSchedule.findAll({
            where: { academicYearId },
            attributes: ['id'],
            raw: true,
        })
    ).map((e) => e.id);

    const invoiceIds = (
        await StudentInvoice.findAll({
            where: { academicYearId },
            attributes: ['id'],
            raw: true,
        })
    ).map((i) => i.id);

    const admissionWhere = await getSessionAdmissionsWhere(academicYear);

    const [
        studentsCount,
        teachersCount,
        classesCount,
        subjectsCount,
        feeStructuresCount,
        invoicesCount,
        paymentsCount,
        studentAttendanceCount,
        teacherAttendanceCount,
        examResultsCount,
        payrollCount,
        calendarEventsCount,
        studentLeavesCount,
        homeworkCount,
        teacherLeavesCount,
        timetableCount,
        admissionsCount,
        auditCount,
    ] = await Promise.all([
        ClassroomStudent.count({ where: { academicYearId } }),
        Teacher.count(),
        Classroom.count({ where: { academicYearId } }),
        classroomIds.length ? ClassroomSubject.count({ where: { classroomId: { [Op.in]: classroomIds } } }) : 0,
        FeeStructure.count({ where: { academicYearId } }),
        StudentInvoice.count({ where: { academicYearId } }),
        invoiceIds.length ? FeePayment.count({ where: { studentInvoiceId: { [Op.in]: invoiceIds } } }) : 0,
        StudentAttendance.count({ where: { academicYearId } }),
        TeacherAttendance.count({
            where: {
                date: {
                    [Op.between]: [formatDateOnly(academicYear.startDate), formatDateOnly(academicYear.endDate)],
                },
            },
        }),
        examScheduleIds.length
            ? ExamResult.count({
                  include: [
                      {
                          model: Exam,
                          as: 'exam',
                          where: { examScheduleId: { [Op.in]: examScheduleIds } },
                          attributes: [],
                          required: true,
                      },
                  ],
              })
            : 0,
        SalarySlip.count({ where: buildPayrollPeriodWhere(academicYear) }),
        CalendarEvent.count({ where: { academicYearId } }),
        StudentLeaveRequest.count({ where: { academicYearId } }),
        Homework.count({ where: { academicYearId } }),
        TeacherLeaveRequest.count({ where: { academicYearId } }),
        Timetable.count({ where: { academicYearId } }),
        AdmissionApplication.count({ where: admissionWhere }),
        SystemAuditLog.count({ where: { academicYearId } }),
    ]);

    return {
        academicYear: {
            id: academicYear.id,
            name: academicYear.name,
            startDate: academicYear.startDate,
            endDate: academicYear.endDate,
            status: academicYear.status,
            isCurrent: academicYear.isCurrent,
        },
        counts: {
            session_summary: 1,
            students: studentsCount,
            teachers: teachersCount,
            classes: classesCount,
            subjects: subjectsCount,
            fee_structures: feeStructuresCount,
            invoices_payments: invoicesCount + paymentsCount,
            attendance: studentAttendanceCount + teacherAttendanceCount,
            exams_results: examResultsCount,
            payroll: payrollCount,
            other_session_data:
                calendarEventsCount + studentLeavesCount + homeworkCount + teacherLeavesCount + timetableCount,
            admissions: admissionsCount,
            audit_trail: auditCount,
        },
    };
};

const buildSessionSummaryWorkbook = async (academicYear, actorUser) => {
    const [config, studentsCount, teachersCount, invoices, slips] = await Promise.all([
        SchoolConfig.findOne({ attributes: ['schoolName', 'schoolCode', 'affiliationNumber'] }),
        ClassroomStudent.count({ where: { academicYearId: academicYear.id } }),
        Teacher.count(),
        StudentInvoice.findAll({
            where: { academicYearId: academicYear.id },
            attributes: ['totalAmount', 'paidAmount', 'concessionAmount', 'balanceAmount'],
            raw: true,
        }),
        SalarySlip.findAll({
            where: buildPayrollPeriodWhere(academicYear),
            attributes: ['netSalary', 'paymentStatus'],
            raw: true,
        }),
    ]);

    const totalBilled = invoices.reduce((sum, i) => sum + Number(i.totalAmount || 0), 0);
    const totalCollected = invoices.reduce((sum, i) => sum + Number(i.paidAmount || 0), 0);
    const totalConcession = invoices.reduce((sum, i) => sum + Number(i.concessionAmount || 0), 0);
    const totalPending = invoices.reduce((sum, i) => sum + Number(i.balanceAmount || 0), 0);
    const totalPayrollDisbursed = slips
        .filter((s) => String(s.paymentStatus || '').toLowerCase() === 'paid')
        .reduce((sum, s) => sum + Number(s.netSalary || 0), 0);

    const exportedBy = actorUser
        ? `${formatUserName(actorUser) || actorUser.email || 'Admin'} (${actorUser.email || ''})`.trim()
        : 'System Admin';

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Session Summary',
        [
            { header: 'Metric / Detail', key: 'metric', width: 34 },
            { header: 'Value', key: 'value', width: 40 },
        ],
        [
            { metric: 'School Name', value: config?.schoolName || 'School ERP' },
            { metric: 'Academic Session', value: academicYear.name },
            {
                metric: 'Session Date Range',
                value: `${formatDateOnly(academicYear.startDate)} → ${formatDateOnly(academicYear.endDate)}`,
            },
            { metric: 'Exported By', value: exportedBy },
            { metric: 'Export Timestamp (IST)', value: formatIstTimestamp(new Date()) },
            { metric: 'Total Enrolled Students', value: studentsCount },
            { metric: 'Total Staff / Teachers', value: teachersCount },
            { metric: 'Total Billed (₹)', value: totalBilled },
            { metric: 'Total Collected (₹)', value: totalCollected },
            { metric: 'Total Concession (₹)', value: totalConcession },
            { metric: 'Total Pending Dues (₹)', value: totalPending },
            { metric: 'Total Payroll Disbursed (₹)', value: totalPayrollDisbursed },
        ],
        {
            sessionBanner: `${config?.schoolName || 'School ERP'} — Session ${academicYear.name} Executive Backup Summary`,
        }
    );

    const sheet = wb.getWorksheet('Session Summary');
    for (let r = 10; r <= 14; r += 1) {
        const cell = sheet.getRow(r).getCell(2);
        if (typeof cell.value === 'number') {
            cell.numFmt = CURRENCY_FORMAT;
        }
    }

    return workbookToBuffer(wb);
};

const buildStudentsWorkbook = async (academicYear) => {
    const enrollments = await ClassroomStudent.findAll({
        where: { academicYearId: academicYear.id },
        include: [
            {
                model: Student,
                as: 'student',
                include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName', 'email', 'phone', 'isActive'] }],
            },
            {
                model: Classroom,
                as: 'classroom',
                attributes: ['name', 'section'],
            },
        ],
        order: [['createdAt', 'ASC']],
    });

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Students',
        [
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Enrollment No', key: 'enrollmentNumber' },
            { header: 'Full Name', key: 'fullName' },
            { header: 'Class', key: 'className' },
            { header: 'Section', key: 'section' },
            { header: 'Roll No', key: 'rollNumber' },
            { header: 'Gender', key: 'gender' },
            { header: 'DOB', key: 'dob' },
            { header: 'Blood Group', key: 'bloodGroup' },
            { header: 'Email', key: 'email' },
            { header: 'Phone', key: 'phone' },
            { header: 'Guardian Name', key: 'guardianName' },
            { header: 'Guardian Relationship', key: 'guardianRelationship' },
            { header: 'Guardian Phone', key: 'guardianPhone' },
            { header: 'Guardian Email', key: 'guardianEmail' },
            { header: 'Current Address', key: 'currentAddress' },
            { header: 'Permanent Address', key: 'permanentAddress' },
            { header: 'Transportation Mode', key: 'transportationMode' },
            { header: 'Government ID / APAAR', key: 'governmentId' },
            { header: 'Medical Notes', key: 'medicalNotes' },
            { header: 'Fee Quota', key: 'feeQuota' },
            { header: 'Fee Advance Credit (₹)', key: 'feeAdvanceCredit' },
            { header: 'Previous School Details', key: 'previousSchoolDetails' },
            { header: 'TC Status', key: 'tcStatus' },
            { header: 'Status', key: 'status' },
        ],
        enrollments.map((en) => {
            const s = en.student || {};
            const c = en.classroom || {};
            const u = s.account || {};
            return {
                admissionNumber: s.admissionNumber || '',
                enrollmentNumber: s.enrollmentNumber || '',
                fullName: formatUserName(u),
                className: c.name || s.grade || '',
                section: c.section || s.section || '',
                rollNumber: en.rollNumber ?? '',
                gender: s.gender || '',
                dob: formatDateOnly(s.dateOfBirth),
                bloodGroup: s.bloodGroup || 'N/A',
                email: u.email || '',
                phone: u.phone || '',
                guardianName: s.guardianName || '',
                guardianRelationship: s.guardianRelationship || 'N/A',
                guardianPhone: s.guardianPhone || '',
                guardianEmail: s.guardianEmail || 'N/A',
                currentAddress: formatAddress(s.currentAddress || s.address),
                permanentAddress: formatAddress(s.permanentAddress),
                transportationMode: s.transportationMode || 'N/A',
                governmentId: maskGovId(s.governmentId),
                medicalNotes: s.medicalNotes || 'N/A',
                feeQuota: s.feeQuota || 'GENERAL',
                feeAdvanceCredit: Number(s.feeAdvanceCredit || 0),
                previousSchoolDetails: formatPreviousSchool(s.previousSchoolDetails),
                tcStatus: s.transferCertificateUrl ? 'Uploaded' : 'N/A',
                status: s.status || (u.isActive ? 'ACTIVE' : 'INACTIVE'),
            };
        }),
        {
            currencyKeys: ['feeAdvanceCredit'],
            sessionBanner: `Session ${academicYear.name} — Enrolled Students Directory`,
        }
    );
    return workbookToBuffer(wb);
};

const buildTeachersWorkbook = async (academicYear) => {
    const teachers = await Teacher.findAll({
        include: [
            { model: User, as: 'account', attributes: ['firstName', 'lastName', 'email', 'phone', 'isActive'] },
        ],
        order: [['createdAt', 'ASC']],
    });

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Teachers & Staff',
        [
            { header: 'Teacher ID', key: 'teacherId' },
            { header: 'Employee No', key: 'employeeNumber' },
            { header: 'Full Name', key: 'fullName' },
            { header: 'Department', key: 'department' },
            { header: 'Designation', key: 'designation' },
            { header: 'Qualification', key: 'qualification' },
            { header: 'Assigned Subjects', key: 'subjects' },
            { header: 'Employment Type', key: 'employmentType' },
            { header: 'Email', key: 'email' },
            { header: 'Phone', key: 'phone' },
            { header: 'Joining Date', key: 'joiningDate' },
            { header: 'Salary Type', key: 'salaryType' },
            { header: 'Monthly Salary (₹)', key: 'fixedMonthlySalary' },
            { header: 'Hourly Rate (₹)', key: 'hourlyRate' },
            { header: 'Casual Leave Bal', key: 'casualLeaveBalance' },
            { header: 'Sick Leave Bal', key: 'sickLeaveBalance' },
            { header: 'Bank Name', key: 'bankName' },
            { header: 'Account Holder', key: 'accountHolderName' },
            { header: 'Bank Account No', key: 'accountNumber' },
            { header: 'Bank Branch', key: 'bankBranch' },
            { header: 'IFSC Code', key: 'ifscCode' },
            { header: 'PAN No', key: 'panNo' },
            { header: 'Aadhaar No', key: 'aadhaarNo' },
            { header: 'Emergency Contact', key: 'emergencyContactName' },
            { header: 'Emergency Phone', key: 'emergencyContactPhone' },
            { header: 'Current Address', key: 'currentAddress' },
            { header: 'Permanent Address', key: 'permanentAddress' },
            { header: 'Status', key: 'status' },
        ],
        teachers.map((t) => ({
            teacherId: t.teacherId || '',
            employeeNumber: t.employeeNumber || '',
            fullName: formatUserName(t.account),
            department: t.department || 'N/A',
            designation: t.designation || 'N/A',
            qualification: t.qualification || 'N/A',
            subjects: Array.isArray(t.subjects) ? t.subjects.join(', ') : t.subjects || 'N/A',
            employmentType: t.employmentType || '',
            email: t.account?.email || '',
            phone: t.phone || t.account?.phone || '',
            joiningDate: formatDateOnly(t.joiningDate),
            salaryType: t.salaryType || 'fixed_monthly',
            fixedMonthlySalary: Number(t.fixedMonthlySalary || 0),
            hourlyRate: Number(t.hourlyRate || 0),
            casualLeaveBalance: Number(t.casualLeaveBalance ?? 0),
            sickLeaveBalance: Number(t.sickLeaveBalance ?? 0),
            bankName: t.bankName || 'N/A',
            accountHolderName: t.accountHolderName || 'N/A',
            accountNumber: maskLast4(t.accountNumber),
            bankBranch: t.bankBranch || 'N/A',
            ifscCode: t.ifscCode || 'N/A',
            panNo: maskGovId(t.panNo),
            aadhaarNo: maskGovId(t.aadhaarNo),
            emergencyContactName: t.emergencyContactName || 'N/A',
            emergencyContactPhone: t.emergencyContactPhone || 'N/A',
            currentAddress: formatAddress(t.currentAddress),
            permanentAddress: formatAddress(t.permanentAddress),
            status: t.account?.isActive === false ? 'INACTIVE' : 'ACTIVE',
        })),
        {
            currencyKeys: ['fixedMonthlySalary', 'hourlyRate'],
            sessionBanner: `Session ${academicYear.name} — Teachers & Staff Directory (Sensitive IDs Masked)`,
        }
    );
    return workbookToBuffer(wb);
};

const buildClassesWorkbook = async (academicYear) => {
    const [classrooms, enrollments] = await Promise.all([
        Classroom.findAll({
            where: { academicYearId: academicYear.id },
            include: [
                { model: Department, as: 'departmentRef', attributes: ['name'] },
                { model: BuildingBlock, as: 'buildingBlockRef', attributes: ['name'] },
                {
                    model: Teacher,
                    as: 'classTeacher',
                    attributes: ['teacherId'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                },
                {
                    model: Student,
                    as: 'maleMonitor',
                    attributes: ['admissionNumber'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                },
                {
                    model: Student,
                    as: 'femaleMonitor',
                    attributes: ['admissionNumber'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                },
            ],
            order: [
                ['name', 'ASC'],
                ['section', 'ASC'],
            ],
        }),
        ClassroomStudent.findAll({
            where: { academicYearId: academicYear.id },
            attributes: ['classroomId'],
            raw: true,
        }),
    ]);

    const enrolledCounts = {};
    enrollments.forEach((e) => {
        enrolledCounts[e.classroomId] = (enrolledCounts[e.classroomId] || 0) + 1;
    });

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Classes & Sections',
        [
            { header: 'Academic Year', key: 'academicYear' },
            { header: 'Class Name', key: 'name' },
            { header: 'Section', key: 'section' },
            { header: 'Department', key: 'department' },
            { header: 'Class Teacher', key: 'classTeacher' },
            { header: 'Building / Block', key: 'buildingBlock' },
            { header: 'Room No', key: 'roomNumber' },
            { header: 'Max Capacity', key: 'maxCapacity' },
            { header: 'Enrolled Students', key: 'enrolledCount' },
            { header: 'Vacant Seats', key: 'vacantSeats' },
            { header: 'Class Monitor (Boy)', key: 'maleMonitor' },
            { header: 'Class Monitor (Girl)', key: 'femaleMonitor' },
            { header: 'Status', key: 'status' },
        ],
        classrooms.map((c) => {
            const maxCap = Number(c.maxCapacity || 0);
            const enrolled = enrolledCounts[c.id] || 0;
            return {
                academicYear: academicYear.name,
                name: c.name || '',
                section: c.section || '',
                department: c.departmentRef?.name || c.department || 'N/A',
                classTeacher: c.classTeacher
                    ? `${formatUserName(c.classTeacher.account)} (${c.classTeacher.teacherId || ''})`.trim()
                    : 'Unassigned',
                buildingBlock: c.buildingBlockRef?.name || c.buildingBlock || 'N/A',
                roomNumber: c.roomNumber || 'N/A',
                maxCapacity: maxCap,
                enrolledCount: enrolled,
                vacantSeats: Math.max(0, maxCap - enrolled),
                maleMonitor: c.maleMonitor ? formatUserName(c.maleMonitor.account) : 'N/A',
                femaleMonitor: c.femaleMonitor ? formatUserName(c.femaleMonitor.account) : 'N/A',
                status: c.status || 'ACTIVE',
            };
        }),
        { sessionBanner: `Session ${academicYear.name} — Classes, Sections & Capacity` }
    );
    return workbookToBuffer(wb);
};

const buildSubjectsWorkbook = async (academicYear) => {
    const [mappings, timetables] = await Promise.all([
        ClassroomSubject.findAll({
            include: [
                {
                    model: Classroom,
                    as: 'classroom',
                    where: { academicYearId: academicYear.id },
                    attributes: ['name', 'section'],
                    required: true,
                },
                {
                    model: Subject,
                    as: 'subject',
                    attributes: ['name', 'code', 'type', 'isActive'],
                },
                {
                    model: Teacher,
                    as: 'teacher',
                    attributes: ['teacherId'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                },
            ],
        }),
        Timetable.findAll({
            where: { academicYearId: academicYear.id },
            attributes: ['classroomSubjectId'],
            raw: true,
        }),
    ]);

    const weeklySlotCounts = {};
    timetables.forEach((tt) => {
        weeklySlotCounts[tt.classroomSubjectId] = (weeklySlotCounts[tt.classroomSubjectId] || 0) + 1;
    });

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Subjects Mapping',
        [
            { header: 'Class', key: 'className' },
            { header: 'Section', key: 'section' },
            { header: 'Subject Name', key: 'subjectName' },
            { header: 'Subject Code', key: 'subjectCode' },
            { header: 'Subject Type', key: 'subjectType' },
            { header: 'Assigned Teacher', key: 'teacherName' },
            { header: 'Teacher ID', key: 'teacherId' },
            { header: 'Weekly Periods', key: 'weeklyPeriods' },
            { header: 'Subject Status', key: 'subjectActive' },
        ],
        mappings.map((m) => ({
            className: m.classroom?.name || '',
            section: m.classroom?.section || '',
            subjectName: m.subject?.name || '',
            subjectCode: m.subject?.code || '',
            subjectType: m.subject?.type || '',
            teacherName: formatUserName(m.teacher?.account) || 'Unassigned',
            teacherId: m.teacher?.teacherId || 'N/A',
            weeklyPeriods: weeklySlotCounts[m.id] || 0,
            subjectActive: m.subject?.isActive === false ? 'INACTIVE' : 'ACTIVE',
        })),
        { sessionBanner: `Session ${academicYear.name} — Subject Mapping & Weekly Workload` }
    );
    return workbookToBuffer(wb);
};

const buildFeeStructuresWorkbook = async (academicYear) => {
    const [heads, structures] = await Promise.all([
        FeeHead.findAll({ order: [['name', 'ASC']] }),
        FeeStructure.findAll({
            where: { academicYearId: academicYear.id },
            include: [
                { model: AcademicClass, as: 'academicClass', attributes: ['name'] },
                {
                    model: FeeStructureItem,
                    as: 'items',
                    include: [{ model: FeeHead, as: 'feeHead', attributes: ['name', 'code'] }],
                },
                { model: FeeStructureDiscount, as: 'discounts' },
            ],
        }),
    ]);

    const wb = new ExcelJS.Workbook();
    const itemRows = [];
    const discountRows = [];

    structures.forEach((fs) => {
        const items = fs.items || [];
        const totalAnnualFee = items.reduce((sum, item) => sum + Number(item.amount || 0), 0);
        const classLabel = fs.academicClass?.name || 'All';

        if (!items.length) {
            itemRows.push({
                structureName: fs.name || '',
                className: classLabel,
                quota: fs.quota || 'ALL',
                feeHead: 'N/A',
                amount: 0,
                totalAnnualFee,
                frequency: fs.frequency || '',
                dueDayOfMonth: fs.dueDayOfMonth ?? '',
                lateFinePerDay: Number(fs.lateFinePerDay || 0),
                minimumPaymentAmount: Number(fs.minimumPaymentAmount || 0),
                allowBelowMinimum: fs.allowBelowMinimum ? 'Yes' : 'No',
                status: fs.status || 'ACTIVE',
            });
        } else {
            items.forEach((item) => {
                itemRows.push({
                    structureName: fs.name || '',
                    className: classLabel,
                    quota: fs.quota || 'ALL',
                    feeHead: item.feeHead?.name || '',
                    amount: Number(item.amount || 0),
                    totalAnnualFee,
                    frequency: item.frequency || fs.frequency || '',
                    dueDayOfMonth: fs.dueDayOfMonth ?? '',
                    lateFinePerDay: Number(fs.lateFinePerDay || 0),
                    minimumPaymentAmount: Number(fs.minimumPaymentAmount || 0),
                    allowBelowMinimum: fs.allowBelowMinimum ? 'Yes' : 'No',
                    status: fs.status || 'ACTIVE',
                });
            });
        }

        (fs.discounts || []).forEach((d) => {
            discountRows.push({
                structureName: fs.name || '',
                className: classLabel,
                quota: d.quota || 'ALL',
                discountType: d.discountType || '',
                discountValue: Number(d.discountValue || 0),
                scope: d.scope || 'ALL_HEADS',
            });
        });
    });

    addFormattedSheet(
        wb,
        'Fee Structures',
        [
            { header: 'Structure Name', key: 'structureName' },
            { header: 'Class', key: 'className' },
            { header: 'Quota', key: 'quota' },
            { header: 'Fee Head', key: 'feeHead' },
            { header: 'Amount (₹)', key: 'amount' },
            { header: 'Total Structure Fee (₹)', key: 'totalAnnualFee' },
            { header: 'Frequency', key: 'frequency' },
            { header: 'Due Day', key: 'dueDayOfMonth' },
            { header: 'Late Fine / Day (₹)', key: 'lateFinePerDay' },
            { header: 'Min Payment (₹)', key: 'minimumPaymentAmount' },
            { header: 'Allow Below Min', key: 'allowBelowMinimum' },
            { header: 'Status', key: 'status' },
        ],
        itemRows,
        {
            currencyKeys: ['amount', 'totalAnnualFee', 'lateFinePerDay', 'minimumPaymentAmount'],
            sessionBanner: `Session ${academicYear.name} — Fee Structures`,
        }
    );

    addFormattedSheet(
        wb,
        'Fee Heads',
        [
            { header: 'Fee Head Name', key: 'name' },
            { header: 'Code', key: 'code' },
            { header: 'Description', key: 'description' },
            { header: 'Refundable', key: 'isRefundable' },
            { header: 'Status', key: 'status' },
        ],
        heads.map((h) => ({
            name: h.name || '',
            code: h.code || '',
            description: h.description || '',
            isRefundable: h.isRefundable ? 'Yes' : 'No',
            status: h.status || 'ACTIVE',
        }))
    );

    addFormattedSheet(
        wb,
        'Discounts & Concessions',
        [
            { header: 'Structure Name', key: 'structureName' },
            { header: 'Class', key: 'className' },
            { header: 'Quota', key: 'quota' },
            { header: 'Discount Type', key: 'discountType' },
            { header: 'Discount Value', key: 'discountValue' },
            { header: 'Scope', key: 'scope' },
        ],
        discountRows
    );

    return workbookToBuffer(wb);
};

const buildInvoicesPaymentsWorkbook = async (academicYear) => {
    const invoices = await StudentInvoice.findAll({
        where: { academicYearId: academicYear.id },
        include: [
            {
                model: Student,
                as: 'student',
                attributes: ['admissionNumber'],
                include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
            },
            { model: Classroom, as: 'classroom', attributes: ['name', 'section'] },
            { model: User, as: 'createdBy', attributes: ['firstName', 'lastName', 'email'] },
        ],
        order: [['createdAt', 'ASC']],
    });

    const invoiceIds = invoices.map((i) => i.id);
    const payments = invoiceIds.length
        ? await FeePayment.findAll({
              where: { studentInvoiceId: { [Op.in]: invoiceIds } },
              include: [
                  {
                      model: Student,
                      as: 'student',
                      attributes: ['admissionNumber'],
                      include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                  },
                  { model: StudentInvoice, as: 'invoice', attributes: ['invoiceNumber', 'title'] },
                  { model: User, as: 'collectedBy', attributes: ['firstName', 'lastName'] },
                  { model: FeePaymentReversal, as: 'reversal', attributes: ['reason', 'reversedAmount'] },
              ],
              order: [['paymentDate', 'DESC']],
          })
        : [];

    const paymentIds = payments.map((p) => p.id);
    const [refunds, concessions] = await Promise.all([
        paymentIds.length
            ? FeeRefund.findAll({
                  where: { paymentId: { [Op.in]: paymentIds } },
                  include: [
                      {
                          model: Student,
                          as: 'student',
                          attributes: ['admissionNumber'],
                          include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                      },
                      { model: FeePayment, as: 'originalPayment', attributes: ['receiptNumber'] },
                      { model: User, as: 'requestedBy', attributes: ['firstName', 'lastName'] },
                      { model: User, as: 'approvedBy', attributes: ['firstName', 'lastName'] },
                  ],
                  order: [['createdAt', 'DESC']],
              })
            : [],
        StudentConcession.findAll({
            where: { academicYearId: academicYear.id },
            order: [['createdAt', 'DESC']],
        }),
    ]);

    const concessionStudentIds = [...new Set(concessions.map((c) => c.studentId).filter(Boolean))];
    const concessionFeeHeadIds = [...new Set(concessions.map((c) => c.feeHeadId).filter(Boolean))];
    const concessionUserIds = [
        ...new Set(concessions.flatMap((c) => [c.requestedById, c.approvedById]).filter(Boolean)),
    ];

    const [conStudents, conHeads, conUsers] = await Promise.all([
        concessionStudentIds.length
            ? Student.findAll({
                  where: { id: { [Op.in]: concessionStudentIds } },
                  attributes: ['id', 'admissionNumber'],
                  include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
              })
            : [],
        concessionFeeHeadIds.length
            ? FeeHead.findAll({ where: { id: { [Op.in]: concessionFeeHeadIds } }, attributes: ['id', 'name'], raw: true })
            : [],
        concessionUserIds.length
            ? User.findAll({
                  where: { id: { [Op.in]: concessionUserIds } },
                  attributes: ['id', 'firstName', 'lastName'],
                  raw: true,
              })
            : [],
    ]);

    const studentMap = new Map(conStudents.map((s) => [s.id, s]));
    const headMap = new Map(conHeads.map((h) => [h.id, h.name]));
    const userMap = new Map(conUsers.map((u) => [u.id, formatUserName(u)]));

    const wb = new ExcelJS.Workbook();

    const invoiceRows = invoices.map((inv) => ({
        invoiceNumber: inv.invoiceNumber || '',
        title: inv.title || '',
        periodKey: inv.periodKey || 'N/A',
        admissionNumber: inv.student?.admissionNumber || '',
        studentName: formatUserName(inv.student?.account),
        className: inv.classroom ? `${inv.classroom.name} ${inv.classroom.section || ''}`.trim() : '',
        subtotal: Number(inv.subtotal || 0),
        discountAmount: Number(inv.discountAmount || 0),
        concessionAmount: Number(inv.concessionAmount || 0),
        lateFineAmount: Number(inv.lateFineCalculated || inv.fineAmount || 0),
        waivedFineAmount: Number(inv.waivedFineAmount || 0),
        fineWaiverReason: inv.fineWaiverReason || 'N/A',
        totalAmount: Number(inv.totalAmount || 0),
        paidAmount: Number(inv.paidAmount || 0),
        balanceAmount: Number(inv.balanceAmount || 0),
        dueDate: formatDateOnly(inv.dueDate),
        createdBy: formatUserName(inv.createdBy) || inv.createdBy?.email || 'System',
        status: inv.status || '',
    }));

    addFormattedSheet(
        wb,
        'Student Invoices',
        [
            { header: 'Invoice No', key: 'invoiceNumber' },
            { header: 'Title', key: 'title' },
            { header: 'Period / Month', key: 'periodKey' },
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Class', key: 'className' },
            { header: 'Subtotal (₹)', key: 'subtotal' },
            { header: 'Discount (₹)', key: 'discountAmount' },
            { header: 'Concession (₹)', key: 'concessionAmount' },
            { header: 'Late Fine (₹)', key: 'lateFineAmount' },
            { header: 'Waived Fine (₹)', key: 'waivedFineAmount' },
            { header: 'Fine Waiver Reason', key: 'fineWaiverReason' },
            { header: 'Total Amount (₹)', key: 'totalAmount' },
            { header: 'Paid Amount (₹)', key: 'paidAmount' },
            { header: 'Balance Due (₹)', key: 'balanceAmount' },
            { header: 'Due Date', key: 'dueDate' },
            { header: 'Created By', key: 'createdBy' },
            { header: 'Status', key: 'status' },
        ],
        invoiceRows,
        {
            currencyKeys: [
                'subtotal',
                'discountAmount',
                'concessionAmount',
                'lateFineAmount',
                'waivedFineAmount',
                'totalAmount',
                'paidAmount',
                'balanceAmount',
            ],
            sessionBanner: `Session ${academicYear.name} — Student Invoices Ledger`,
            totalsRow: {
                invoiceNumber: 'TOTAL',
                title: `${invoiceRows.length} Invoice(s)`,
                subtotal: invoiceRows.reduce((s, r) => s + r.subtotal, 0),
                discountAmount: invoiceRows.reduce((s, r) => s + r.discountAmount, 0),
                concessionAmount: invoiceRows.reduce((s, r) => s + r.concessionAmount, 0),
                lateFineAmount: invoiceRows.reduce((s, r) => s + r.lateFineAmount, 0),
                waivedFineAmount: invoiceRows.reduce((s, r) => s + r.waivedFineAmount, 0),
                totalAmount: invoiceRows.reduce((s, r) => s + r.totalAmount, 0),
                paidAmount: invoiceRows.reduce((s, r) => s + r.paidAmount, 0),
                balanceAmount: invoiceRows.reduce((s, r) => s + r.balanceAmount, 0),
            },
        }
    );

    const paymentRows = payments.map((p) => ({
        receiptNumber: p.receiptNumber || '',
        invoiceNumber: p.invoice?.invoiceNumber || '',
        admissionNumber: p.student?.admissionNumber || '',
        studentName: formatUserName(p.student?.account),
        amountPaid: Number(p.amountPaid || 0),
        advanceCreditAmount: Number(p.advanceCreditAmount || 0),
        paymentMode: p.paymentMode || '',
        paymentDate: formatDateOnly(p.paymentDate),
        paidByName: p.paidByName || 'N/A',
        collectedBy: formatUserName(p.collectedBy) || 'System',
        referenceNumber: p.referenceNumber || 'N/A',
        isReversed: p.isReversed ? 'Yes' : 'No',
        reversalReason: p.reversalReason || p.reversal?.reason || 'N/A',
        notes: p.notes || '',
        status: p.status || '',
    }));

    addFormattedSheet(
        wb,
        'Fee Payments',
        [
            { header: 'Receipt No', key: 'receiptNumber' },
            { header: 'Invoice No', key: 'invoiceNumber' },
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Amount Paid (₹)', key: 'amountPaid' },
            { header: 'Advance Credit Used (₹)', key: 'advanceCreditAmount' },
            { header: 'Payment Mode', key: 'paymentMode' },
            { header: 'Payment Date', key: 'paymentDate' },
            { header: 'Paid By', key: 'paidByName' },
            { header: 'Collected By', key: 'collectedBy' },
            { header: 'Reference / UTR', key: 'referenceNumber' },
            { header: 'Reversed?', key: 'isReversed' },
            { header: 'Reversal Reason', key: 'reversalReason' },
            { header: 'Notes', key: 'notes' },
            { header: 'Status', key: 'status' },
        ],
        paymentRows,
        {
            currencyKeys: ['amountPaid', 'advanceCreditAmount'],
            sessionBanner: `Session ${academicYear.name} — Fee Payments & Receipts`,
            totalsRow: {
                receiptNumber: 'TOTAL',
                invoiceNumber: `${paymentRows.length} Receipt(s)`,
                amountPaid: paymentRows.reduce((s, r) => s + r.amountPaid, 0),
                advanceCreditAmount: paymentRows.reduce((s, r) => s + r.advanceCreditAmount, 0),
            },
        }
    );

    const refundRows = refunds.map((rf) => ({
        refundVoucherNumber: rf.refundVoucherNumber || '',
        receiptNumber: rf.originalPayment?.receiptNumber || '',
        admissionNumber: rf.student?.admissionNumber || '',
        studentName: formatUserName(rf.student?.account),
        refundType: rf.refundType || '',
        amount: Number(rf.amount || 0),
        paymentMode: rf.paymentMode || '',
        transactionReference: rf.transactionReference || 'N/A',
        requestedBy: formatUserName(rf.requestedBy) || 'System',
        approvedBy: formatUserName(rf.approvedBy) || 'Pending',
        disbursedAt: formatDateOnly(rf.disbursedAt),
        reason: rf.reason || '',
        status: rf.status || '',
    }));

    addFormattedSheet(
        wb,
        'Fee Refunds',
        [
            { header: 'Voucher No', key: 'refundVoucherNumber' },
            { header: 'Original Receipt', key: 'receiptNumber' },
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Refund Type', key: 'refundType' },
            { header: 'Refund Amount (₹)', key: 'amount' },
            { header: 'Mode', key: 'paymentMode' },
            { header: 'Transaction Ref', key: 'transactionReference' },
            { header: 'Requested By', key: 'requestedBy' },
            { header: 'Approved By', key: 'approvedBy' },
            { header: 'Disbursed Date', key: 'disbursedAt' },
            { header: 'Reason', key: 'reason' },
            { header: 'Status', key: 'status' },
        ],
        refundRows,
        {
            currencyKeys: ['amount'],
            totalsRow: {
                refundVoucherNumber: 'TOTAL',
                receiptNumber: `${refundRows.length} Refund(s)`,
                amount: refundRows.reduce((s, r) => s + r.amount, 0),
            },
        }
    );

    const concessionRows = concessions.map((c) => {
        const st = studentMap.get(c.studentId);
        return {
            admissionNumber: st?.admissionNumber || '',
            studentName: formatUserName(st?.account),
            feeHead: headMap.get(c.feeHeadId) || 'All Fee Heads',
            discountType: c.discountType || '',
            discountValue: Number(c.discountValue || 0),
            reason: c.reason || '',
            requestedBy: userMap.get(c.requestedById) || 'N/A',
            approvedBy: userMap.get(c.approvedById) || 'Pending',
            approvedAt: formatDateOnly(c.approvedAt),
            status: c.status || '',
        };
    });

    addFormattedSheet(
        wb,
        'Student Concessions',
        [
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Fee Head', key: 'feeHead' },
            { header: 'Discount Type', key: 'discountType' },
            { header: 'Value', key: 'discountValue' },
            { header: 'Reason', key: 'reason' },
            { header: 'Requested By', key: 'requestedBy' },
            { header: 'Approved By', key: 'approvedBy' },
            { header: 'Approved Date', key: 'approvedAt' },
            { header: 'Status', key: 'status' },
        ],
        concessionRows
    );

    return workbookToBuffer(wb);
};

const buildAttendanceWorkbook = async (academicYear) => {
    const [studentRecords, teacherRecords] = await Promise.all([
        StudentAttendance.findAll({
            where: { academicYearId: academicYear.id },
            include: [
                {
                    model: Student,
                    as: 'student',
                    attributes: ['admissionNumber'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                },
                { model: Classroom, as: 'classroom', attributes: ['name', 'section'] },
            ],
            order: [['attendanceDate', 'DESC']],
        }),
        TeacherAttendance.findAll({
            where: {
                date: {
                    [Op.between]: [formatDateOnly(academicYear.startDate), formatDateOnly(academicYear.endDate)],
                },
            },
            include: [
                {
                    model: Teacher,
                    as: 'teacher',
                    attributes: ['teacherId'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                },
            ],
            order: [['date', 'DESC']],
        }),
    ]);

    const studentSummaryMap = new Map();
    studentRecords.forEach((r) => {
        const key = r.studentId;
        if (!studentSummaryMap.has(key)) {
            studentSummaryMap.set(key, {
                admissionNumber: r.student?.admissionNumber || '',
                studentName: formatUserName(r.student?.account),
                className: r.classroom ? `${r.classroom.name} ${r.classroom.section || ''}`.trim() : '',
                totalDays: 0,
                presentDays: 0,
                absentDays: 0,
            });
        }
        const entry = studentSummaryMap.get(key);
        entry.totalDays += 1;
        const st = String(r.status || '').toLowerCase();
        if (st === 'present' || st === 'late') {
            entry.presentDays += 1;
        } else if (st === 'absent') {
            entry.absentDays += 1;
        }
    });

    const staffSummaryMap = new Map();
    teacherRecords.forEach((r) => {
        const key = r.teacherId;
        if (!staffSummaryMap.has(key)) {
            staffSummaryMap.set(key, {
                teacherId: r.teacher?.teacherId || '',
                fullName: formatUserName(r.teacher?.account),
                presentDays: 0,
                absentDays: 0,
                halfDays: 0,
                leaveDays: 0,
            });
        }
        const entry = staffSummaryMap.get(key);
        const st = String(r.status || '').toLowerCase();
        if (st === 'present' || st === 'late') entry.presentDays += 1;
        else if (st === 'absent') entry.absentDays += 1;
        else if (st === 'half_day') entry.halfDays += 1;
        else if (st === 'on_leave') entry.leaveDays += 1;
    });

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Student Attendance',
        [
            { header: 'Date', key: 'attendanceDate' },
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Class', key: 'className' },
            { header: 'Status', key: 'status' },
            { header: 'Remarks', key: 'remarks' },
        ],
        studentRecords.map((r) => ({
            attendanceDate: formatDateOnly(r.attendanceDate),
            admissionNumber: r.student?.admissionNumber || '',
            studentName: formatUserName(r.student?.account),
            className: r.classroom ? `${r.classroom.name} ${r.classroom.section || ''}`.trim() : '',
            status: r.status || '',
            remarks: r.remarks || '',
        })),
        { sessionBanner: `Session ${academicYear.name} — Student Daily Attendance` }
    );

    addFormattedSheet(
        wb,
        'Staff Attendance',
        [
            { header: 'Date', key: 'date' },
            { header: 'Teacher ID', key: 'teacherId' },
            { header: 'Staff Name', key: 'fullName' },
            { header: 'Status', key: 'status' },
            { header: 'Check-In Time', key: 'checkIn' },
            { header: 'Check-Out Time', key: 'checkOut' },
            { header: 'Hours Worked', key: 'hoursWorked' },
            { header: 'Leave Type', key: 'leaveType' },
            { header: 'Source', key: 'source' },
            { header: 'Remarks', key: 'remarks' },
        ],
        teacherRecords.map((r) => ({
            date: formatDateOnly(r.date),
            teacherId: r.teacher?.teacherId || '',
            fullName: formatUserName(r.teacher?.account),
            status: r.status || '',
            checkIn: r.checkIn || 'N/A',
            checkOut: r.checkOut || 'N/A',
            hoursWorked: r.hoursWorked ?? 0,
            leaveType: r.leaveType || 'none',
            source: r.source || '',
            remarks: r.remarks || '',
        }))
    );

    addFormattedSheet(
        wb,
        'Student Attendance Summary',
        [
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Class', key: 'className' },
            { header: 'Total Days', key: 'totalDays' },
            { header: 'Present Days', key: 'presentDays' },
            { header: 'Absent Days', key: 'absentDays' },
            { header: 'Attendance %', key: 'attendancePercent' },
        ],
        Array.from(studentSummaryMap.values()).map((s) => ({
            ...s,
            attendancePercent: s.totalDays > 0 ? Number(((s.presentDays / s.totalDays) * 100).toFixed(2)) : 0,
        })),
        { percentKeys: ['attendancePercent'] }
    );

    addFormattedSheet(
        wb,
        'Staff Attendance Summary',
        [
            { header: 'Teacher ID', key: 'teacherId' },
            { header: 'Staff Name', key: 'fullName' },
            { header: 'Present Days', key: 'presentDays' },
            { header: 'Absent Days', key: 'absentDays' },
            { header: 'Half Days', key: 'halfDays' },
            { header: 'Leave Days', key: 'leaveDays' },
        ],
        Array.from(staffSummaryMap.values())
    );

    return workbookToBuffer(wb);
};

const computeOverallGrade = (pct) => {
    if (pct >= 91) return 'A1';
    if (pct >= 81) return 'A2';
    if (pct >= 71) return 'B1';
    if (pct >= 61) return 'B2';
    if (pct >= 51) return 'C1';
    if (pct >= 41) return 'C2';
    if (pct >= 33) return 'D';
    return 'E';
};

const buildExamsResultsWorkbook = async (academicYear) => {
    const schedules = await ExamSchedule.findAll({
        where: { academicYearId: academicYear.id },
        attributes: ['id', 'name', 'type'],
    });
    const scheduleIds = schedules.map((s) => s.id);

    const [results, coScholastic] = scheduleIds.length
        ? await Promise.all([
              ExamResult.findAll({
                  include: [
                      {
                          model: Exam,
                          as: 'exam',
                          where: { examScheduleId: { [Op.in]: scheduleIds } },
                          include: [
                              { model: ExamSchedule, as: 'examSchedule', attributes: ['name', 'type'] },
                              { model: Subject, as: 'subject', attributes: ['name', 'code'] },
                              { model: Classroom, as: 'classroom', attributes: ['id', 'name', 'section'] },
                          ],
                          required: true,
                      },
                      {
                          model: Student,
                          as: 'student',
                          attributes: ['id', 'admissionNumber'],
                          include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                      },
                  ],
              }),
              CoScholasticAssessment.findAll({
                  where: { examScheduleId: { [Op.in]: scheduleIds } },
                  include: [
                      { model: ExamSchedule, as: 'schedule', attributes: ['name'] },
                      {
                          model: Student,
                          as: 'student',
                          attributes: ['admissionNumber'],
                          include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                      },
                  ],
              }),
          ])
        : [[], []];

    const overallMap = new Map();
    results.forEach((r) => {
        const classId = r.exam?.classroom?.id || 'ALL';
        const key = `${classId}::${r.studentId}`;
        if (!overallMap.has(key)) {
            overallMap.set(key, {
                classId,
                className: r.exam?.classroom
                    ? `${r.exam.classroom.name} ${r.exam.classroom.section || ''}`.trim()
                    : '',
                admissionNumber: r.student?.admissionNumber || '',
                studentName: formatUserName(r.student?.account),
                obtained: 0,
                maxTotal: 0,
            });
        }
        const entry = overallMap.get(key);
        entry.obtained += Number(r.marksObtained || 0);
        entry.maxTotal += Number(r.exam?.maxMarks || 0);
    });

    const overallList = Array.from(overallMap.values()).map((o) => {
        const pct = o.maxTotal > 0 ? Number(((o.obtained / o.maxTotal) * 100).toFixed(2)) : 0;
        return {
            ...o,
            overallPercent: pct,
            overallGrade: computeOverallGrade(pct),
            rank: 0,
        };
    });

    const byClass = new Map();
    overallList.forEach((item) => {
        if (!byClass.has(item.classId)) byClass.set(item.classId, []);
        byClass.get(item.classId).push(item);
    });
    byClass.forEach((list) => {
        list.sort((a, b) => b.overallPercent - a.overallPercent);
        list.forEach((item, idx) => {
            item.rank = idx + 1;
        });
    });

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Exam Marks & Results',
        [
            { header: 'Exam Schedule', key: 'scheduleName' },
            { header: 'Exam Type', key: 'examType' },
            { header: 'Exam Date', key: 'examDate' },
            { header: 'Class', key: 'className' },
            { header: 'Subject', key: 'subjectName' },
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Marks Obtained', key: 'marksObtained' },
            { header: 'Max Marks', key: 'maxMarks' },
            { header: 'Percentage %', key: 'percentage' },
            { header: 'Grade', key: 'grade' },
            { header: 'Pass / Fail', key: 'passFail' },
            { header: 'Absent', key: 'isAbsent' },
            { header: 'Remarks', key: 'remarks' },
        ],
        results.map((r) => {
            const maxM = Number(r.exam?.maxMarks || 0);
            const obt = Number(r.marksObtained || 0);
            const pct =
                r.percentage != null
                    ? Number(r.percentage)
                    : maxM > 0
                      ? Number(((obt / maxM) * 100).toFixed(2))
                      : 0;
            return {
                scheduleName: r.exam?.examSchedule?.name || '',
                examType: r.exam?.examSchedule?.type || '',
                examDate: formatDateOnly(r.exam?.date),
                className: r.exam?.classroom
                    ? `${r.exam.classroom.name} ${r.exam.classroom.section || ''}`.trim()
                    : '',
                subjectName: r.exam?.subject?.name || '',
                admissionNumber: r.student?.admissionNumber || '',
                studentName: formatUserName(r.student?.account),
                marksObtained: r.marksObtained ?? '',
                maxMarks: r.exam?.maxMarks ?? '',
                percentage: pct,
                grade: r.grade || '',
                passFail: r.isAbsent ? 'ABSENT' : pct >= 33 ? 'PASS' : 'FAIL',
                isAbsent: r.isAbsent ? 'Yes' : 'No',
                remarks: r.remarks || '',
            };
        }),
        { percentKeys: ['percentage'], sessionBanner: `Session ${academicYear.name} — Exam Marks & Results` }
    );

    addFormattedSheet(
        wb,
        'Co-Scholastic CCE',
        [
            { header: 'Exam Schedule', key: 'scheduleName' },
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Work Education', key: 'workEducation' },
            { header: 'Art Education', key: 'artEducation' },
            { header: 'Health & Physical', key: 'healthPhysical' },
            { header: 'Discipline', key: 'discipline' },
            { header: 'Attitude & Values', key: 'attitudeValues' },
            { header: 'Teacher Remarks', key: 'teacherRemarks' },
        ],
        coScholastic.map((c) => ({
            scheduleName: c.schedule?.name || '',
            admissionNumber: c.student?.admissionNumber || '',
            studentName: formatUserName(c.student?.account),
            workEducation: c.workEducation || '',
            artEducation: c.artEducation || '',
            healthPhysical: c.healthPhysical || '',
            discipline: c.discipline || '',
            attitudeValues: c.attitudeValues || '',
            teacherRemarks: c.teacherRemarks || '',
        }))
    );

    addFormattedSheet(
        wb,
        'Student Overall Result Summary',
        [
            { header: 'Class', key: 'className' },
            { header: 'Class Rank', key: 'rank' },
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Marks Obtained', key: 'obtained' },
            { header: 'Total Max Marks', key: 'maxTotal' },
            { header: 'Overall %', key: 'overallPercent' },
            { header: 'Overall Grade', key: 'overallGrade' },
        ],
        overallList,
        { percentKeys: ['overallPercent'] }
    );

    return workbookToBuffer(wb);
};

const buildPayrollWorkbook = async (academicYear) => {
    const slips = await SalarySlip.findAll({
        where: buildPayrollPeriodWhere(academicYear),
        include: [
            {
                model: Teacher,
                as: 'teacher',
                attributes: ['teacherId', 'employeeNumber'],
                include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
            },
        ],
        order: [
            ['year', 'DESC'],
            ['month', 'DESC'],
        ],
    });

    const paidByIds = [...new Set(slips.map((s) => s.paidBy).filter(Boolean))];
    const paidByUsers = paidByIds.length
        ? await User.findAll({
              where: { id: { [Op.in]: paidByIds } },
              attributes: ['id', 'firstName', 'lastName'],
              raw: true,
          })
        : [];
    const paidByMap = new Map(paidByUsers.map((u) => [u.id, formatUserName(u)]));

    const rows = slips.map((s) => {
        const paidFrom =
            s.paidFromAccount && typeof s.paidFromAccount === 'object'
                ? `${s.paidFromAccount.bankName || ''} ${maskLast4(s.paidFromAccount.accountNumber, '•')}`.trim()
                : String(s.paidFromAccount || 'N/A');
        return {
            month: s.month,
            year: s.year,
            teacherId: s.teacher?.teacherId || '',
            employeeNumber: s.teacher?.employeeNumber || '',
            fullName: formatUserName(s.teacher?.account),
            totalWorkingDays: Number(s.totalWorkingDays || 0),
            presentDays: Number(s.presentDays || 0),
            absentDays: Number(s.absentDays || 0),
            leaveDays: Number(s.leaveDays || 0),
            halfDays: Number(s.halfDays || 0),
            basicSalary: Number(s.basicSalary || 0),
            grossSalary: Number(s.grossSalary || s.basicSalary || 0),
            pfDeduction: Number(s.pfDeduction || 0),
            esiDeduction: Number(s.esiDeduction || 0),
            tdsDeduction: Number(s.tdsDeduction || 0),
            professionalTax: Number(s.professionalTax || 0),
            absentAndLeaveDeduction: Number(s.absentDeduction || 0) + Number(s.unpaidLeaveDeduction || 0),
            otherDeductions: Number(s.otherDeductions || 0),
            totalDeductions: Number(s.totalDeductions || 0),
            netSalary: Number(s.netSalary || 0),
            paidFromAccount: paidFrom || 'N/A',
            bankName: s.bankName || 'N/A',
            accountNumber: maskLast4(s.accountNumber),
            ifscCode: s.ifscCode || 'N/A',
            paidBy: paidByMap.get(s.paidBy) || 'N/A',
            paymentStatus: s.paymentStatus || '',
            paymentDate: formatDateOnly(s.paymentDate),
            remarks: s.remarks || '',
        };
    });

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Salary Slips',
        [
            { header: 'Month', key: 'month' },
            { header: 'Year', key: 'year' },
            { header: 'Teacher ID', key: 'teacherId' },
            { header: 'Employee No', key: 'employeeNumber' },
            { header: 'Staff Name', key: 'fullName' },
            { header: 'Working Days', key: 'totalWorkingDays' },
            { header: 'Present Days', key: 'presentDays' },
            { header: 'Absent Days', key: 'absentDays' },
            { header: 'Leave Days', key: 'leaveDays' },
            { header: 'Half Days', key: 'halfDays' },
            { header: 'Basic Salary (₹)', key: 'basicSalary' },
            { header: 'Gross Salary (₹)', key: 'grossSalary' },
            { header: 'PF (₹)', key: 'pfDeduction' },
            { header: 'ESI (₹)', key: 'esiDeduction' },
            { header: 'TDS (₹)', key: 'tdsDeduction' },
            { header: 'Prof. Tax (₹)', key: 'professionalTax' },
            { header: 'Absent/Leave Ded (₹)', key: 'absentAndLeaveDeduction' },
            { header: 'Other Ded (₹)', key: 'otherDeductions' },
            { header: 'Total Deductions (₹)', key: 'totalDeductions' },
            { header: 'Net Salary (₹)', key: 'netSalary' },
            { header: 'Paid From Bank', key: 'paidFromAccount' },
            { header: 'Staff Bank', key: 'bankName' },
            { header: 'Staff Account No', key: 'accountNumber' },
            { header: 'IFSC Code', key: 'ifscCode' },
            { header: 'Paid By', key: 'paidBy' },
            { header: 'Payment Status', key: 'paymentStatus' },
            { header: 'Payment Date', key: 'paymentDate' },
            { header: 'Remarks', key: 'remarks' },
        ],
        rows,
        {
            currencyKeys: [
                'basicSalary',
                'grossSalary',
                'pfDeduction',
                'esiDeduction',
                'tdsDeduction',
                'professionalTax',
                'absentAndLeaveDeduction',
                'otherDeductions',
                'totalDeductions',
                'netSalary',
            ],
            sessionBanner: `Session ${academicYear.name} — Salary Slips & Statutory Deductions`,
            totalsRow: {
                month: 'TOTAL',
                year: `${rows.length} Slip(s)`,
                basicSalary: rows.reduce((s, r) => s + r.basicSalary, 0),
                grossSalary: rows.reduce((s, r) => s + r.grossSalary, 0),
                pfDeduction: rows.reduce((s, r) => s + r.pfDeduction, 0),
                esiDeduction: rows.reduce((s, r) => s + r.esiDeduction, 0),
                tdsDeduction: rows.reduce((s, r) => s + r.tdsDeduction, 0),
                professionalTax: rows.reduce((s, r) => s + r.professionalTax, 0),
                absentAndLeaveDeduction: rows.reduce((s, r) => s + r.absentAndLeaveDeduction, 0),
                otherDeductions: rows.reduce((s, r) => s + r.otherDeductions, 0),
                totalDeductions: rows.reduce((s, r) => s + r.totalDeductions, 0),
                netSalary: rows.reduce((s, r) => s + r.netSalary, 0),
            },
        }
    );

    return workbookToBuffer(wb);
};

const buildOtherSessionDataWorkbook = async (academicYear) => {
    const academicYearId = academicYear.id;
    const [events, leaves, homework, staffLeaves, timetables] = await Promise.all([
        CalendarEvent.findAll({ where: { academicYearId }, order: [['start_date', 'ASC']] }),
        StudentLeaveRequest.findAll({
            where: { academicYearId },
            include: [
                {
                    model: Student,
                    as: 'student',
                    attributes: ['admissionNumber'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                },
            ],
            order: [['created_at', 'DESC']],
        }),
        Homework.findAll({
            where: { academicYearId },
            include: [
                { model: Classroom, as: 'classroom', attributes: ['name', 'section'] },
                { model: Subject, as: 'subject', attributes: ['name'] },
                {
                    model: Teacher,
                    as: 'teacher',
                    attributes: ['teacherId'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                },
            ],
            order: [['created_at', 'DESC']],
        }),
        TeacherLeaveRequest.findAll({
            where: { academicYearId },
            include: [
                {
                    model: Teacher,
                    as: 'teacher',
                    attributes: ['teacherId'],
                    include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                },
                { model: LeaveType, as: 'leaveType', attributes: ['name'] },
                { model: User, as: 'decider', attributes: ['firstName', 'lastName'] },
            ],
            order: [['created_at', 'DESC']],
        }),
        Timetable.findAll({
            where: { academicYearId },
            include: [
                {
                    model: ClassroomSubject,
                    as: 'classroomSubject',
                    include: [
                        { model: Classroom, as: 'classroom', attributes: ['name', 'section'] },
                        { model: Subject, as: 'subject', attributes: ['name'] },
                        {
                            model: Teacher,
                            as: 'teacher',
                            attributes: ['teacherId'],
                            include: [{ model: User, as: 'account', attributes: ['firstName', 'lastName'] }],
                        },
                    ],
                },
            ],
            order: [
                ['dayOfWeek', 'ASC'],
                ['startTime', 'ASC'],
            ],
        }),
    ]);

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Calendar Events',
        [
            { header: 'Title', key: 'title' },
            { header: 'Category', key: 'type' },
            { header: 'Day Type', key: 'dayType' },
            { header: 'Start Date', key: 'startDate' },
            { header: 'End Date', key: 'endDate' },
            { header: 'Location', key: 'location' },
            { header: 'Target Audience', key: 'targetAudience' },
            { header: 'Status', key: 'status' },
        ],
        events.map((e) => ({
            title: e.title || '',
            type: e.type || '',
            dayType: e.day_type || 'N/A',
            startDate: formatDateOnly(e.start_date),
            endDate: formatDateOnly(e.end_date),
            location: e.location || 'N/A',
            targetAudience: e.target_audience || 'ALL',
            status: e.status || 'ACTIVE',
        })),
        { sessionBanner: `Session ${academicYear.name} — Calendar Events` }
    );

    addFormattedSheet(
        wb,
        'Student Leaves',
        [
            { header: 'Admission No', key: 'admissionNumber' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Category', key: 'category' },
            { header: 'From Date', key: 'fromDate' },
            { header: 'To Date', key: 'toDate' },
            { header: 'Total Days', key: 'totalDays' },
            { header: 'Reason', key: 'reason' },
            { header: 'Status', key: 'status' },
            { header: 'Action By', key: 'actionByName' },
            { header: 'Decision Remark', key: 'decisionRemark' },
            { header: 'Decided At', key: 'decidedAt' },
        ],
        leaves.map((l) => ({
            admissionNumber: l.student?.admissionNumber || '',
            studentName: formatUserName(l.student?.account),
            category: l.category || '',
            fromDate: formatDateOnly(l.fromDate),
            toDate: formatDateOnly(l.toDate),
            totalDays: Number(l.totalDays || 0),
            reason: l.reason || '',
            status: l.status || '',
            actionByName: l.actionByName || 'Pending',
            decisionRemark: l.decisionRemark || 'N/A',
            decidedAt: formatIstTimestamp(l.decidedAt) || 'N/A',
        }))
    );

    addFormattedSheet(
        wb,
        'Homework',
        [
            { header: 'Title', key: 'title' },
            { header: 'Class', key: 'className' },
            { header: 'Subject', key: 'subjectName' },
            { header: 'Assigned By Teacher', key: 'teacherName' },
            { header: 'Due Date', key: 'dueDate' },
            { header: 'Status', key: 'status' },
            { header: 'Description', key: 'description' },
        ],
        homework.map((h) => ({
            title: h.title || '',
            className: h.classroom ? `${h.classroom.name} ${h.classroom.section || ''}`.trim() : '',
            subjectName: h.subject?.name || '',
            teacherName: formatUserName(h.teacher?.account) || 'N/A',
            dueDate: formatDateOnly(h.dueDate),
            status: h.status || 'PUBLISHED',
            description: h.description || '',
        }))
    );

    addFormattedSheet(
        wb,
        'Staff Leaves',
        [
            { header: 'Teacher ID', key: 'teacherId' },
            { header: 'Staff Name', key: 'staffName' },
            { header: 'Leave Type', key: 'leaveType' },
            { header: 'From Date', key: 'fromDate' },
            { header: 'To Date', key: 'toDate' },
            { header: 'Total Days', key: 'totalDays' },
            { header: 'Reason', key: 'reason' },
            { header: 'Status', key: 'status' },
            { header: 'Approved / Decided By', key: 'decidedBy' },
            { header: 'Decision Remark', key: 'decisionRemark' },
        ],
        staffLeaves.map((sl) => ({
            teacherId: sl.teacher?.teacherId || '',
            staffName: formatUserName(sl.teacher?.account),
            leaveType: sl.leaveType?.name || 'Leave',
            fromDate: formatDateOnly(sl.fromDate),
            toDate: formatDateOnly(sl.toDate),
            totalDays: Number(sl.totalDays || 0),
            reason: sl.reason || '',
            status: sl.status || '',
            decidedBy: sl.actionByName || formatUserName(sl.decider) || 'Pending',
            decisionRemark: sl.decisionRemark || 'N/A',
        }))
    );

    addFormattedSheet(
        wb,
        'Timetable',
        [
            { header: 'Class', key: 'className' },
            { header: 'Day', key: 'day' },
            { header: 'Start Time', key: 'startTime' },
            { header: 'End Time', key: 'endTime' },
            { header: 'Subject', key: 'subjectName' },
            { header: 'Teacher', key: 'teacherName' },
        ],
        timetables.map((tt) => {
            const cs = tt.classroomSubject;
            const c = cs?.classroom;
            return {
                className: c ? `${c.name} ${c.section || ''}`.trim() : '',
                day: DAY_NAMES[tt.dayOfWeek] || String(tt.dayOfWeek ?? ''),
                startTime: tt.startTime || '',
                endTime: tt.endTime || '',
                subjectName: cs?.subject?.name || '',
                teacherName: formatUserName(cs?.teacher?.account) || 'Unassigned',
            };
        })
    );

    return workbookToBuffer(wb);
};

const buildAdmissionsWorkbook = async (academicYear) => {
    const where = await getSessionAdmissionsWhere(academicYear);
    const applications = await AdmissionApplication.findAll({
        where,
        include: [
            {
                model: AdmissionForm,
                as: 'form',
                include: [{ model: Classroom, as: 'classroom', attributes: ['name', 'section'] }],
            },
        ],
        order: [['createdAt', 'DESC']],
    });

    const convertedIds = [...new Set(applications.map((a) => a.convertedStudentId).filter(Boolean))];
    const classIds = [...new Set(applications.map((a) => a.preferredClassId).filter(Boolean))];

    const [convertedStudents, preferredClasses] = await Promise.all([
        convertedIds.length
            ? Student.findAll({
                  where: { id: { [Op.in]: convertedIds } },
                  attributes: ['id', 'admissionNumber'],
                  raw: true,
              })
            : [],
        classIds.length
            ? AcademicClass.findAll({
                  where: { id: { [Op.in]: classIds } },
                  attributes: ['id', 'name'],
                  raw: true,
              })
            : [],
    ]);

    const convertedMap = new Map(convertedStudents.map((s) => [s.id, s.admissionNumber]));
    const classMap = new Map(preferredClasses.map((c) => [c.id, c.name]));

    const rows = applications.map((app) => ({
        applicationNo: String(app.id).slice(0, 8).toUpperCase(),
        studentName: `${app.studentFirstName || ''} ${app.studentLastName || ''}`.trim(),
        appliedClass:
            app.form?.classroom
                ? `${app.form.classroom.name} ${app.form.classroom.section || ''}`.trim()
                : classMap.get(app.preferredClassId) || 'N/A',
        admissionFeeAmount: Number(app.admissionFeeAmount || 0),
        admissionFeeStatus: app.admissionFeeStatus || 'UNPAID',
        status: app.status || 'PENDING',
        convertedAdmissionNo: convertedMap.get(app.convertedStudentId) || 'N/A',
        appliedAt: formatDateOnly(app.createdAt),
    }));

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Admissions',
        [
            { header: 'Application No', key: 'applicationNo' },
            { header: 'Student Name', key: 'studentName' },
            { header: 'Applied Class', key: 'appliedClass' },
            { header: 'Admission Fee Paid (₹)', key: 'admissionFeeAmount' },
            { header: 'Fee Status', key: 'admissionFeeStatus' },
            { header: 'Status', key: 'status' },
            { header: 'Converted Admission No', key: 'convertedAdmissionNo' },
            { header: 'Applied Date', key: 'appliedAt' },
        ],
        rows,
        {
            currencyKeys: ['admissionFeeAmount'],
            sessionBanner: `Session ${academicYear.name} — Admission Applications`,
            totalsRow: {
                applicationNo: 'TOTAL',
                studentName: `${rows.length} Application(s)`,
                admissionFeeAmount: rows.reduce((s, r) => s + r.admissionFeeAmount, 0),
            },
        }
    );

    return workbookToBuffer(wb);
};

const buildAuditTrailWorkbook = async (academicYear) => {
    const logs = await SystemAuditLog.findAll({
        where: { academicYearId: academicYear.id },
        order: [['createdAt', 'DESC']],
        limit: 5000,
        raw: true,
    });

    const actorIds = [...new Set(logs.map((l) => l.actorUserId).filter(Boolean))];
    const actors = actorIds.length
        ? await User.findAll({
              where: { id: { [Op.in]: actorIds } },
              attributes: ['id', 'firstName', 'lastName', 'email'],
              raw: true,
          })
        : [];
    const actorMap = new Map(actors.map((u) => [u.id, `${formatUserName(u)} (${u.email || ''})`.trim()]));

    const wb = new ExcelJS.Workbook();
    addFormattedSheet(
        wb,
        'Audit Trail',
        [
            { header: 'Timestamp (IST)', key: 'timestampIst' },
            { header: 'Actor', key: 'actor' },
            { header: 'Action', key: 'action' },
            { header: 'Entity Type', key: 'entityType' },
            { header: 'Entity ID', key: 'entityId' },
            { header: 'Summary', key: 'summary' },
            { header: 'IP Address', key: 'ipAddress' },
        ],
        logs.map((l) => ({
            timestampIst: formatIstTimestamp(l.createdAt),
            actor: actorMap.get(l.actorUserId) || 'System',
            action: l.action || '',
            entityType: l.entityType || '',
            entityId: l.entityId || 'N/A',
            summary: l.summary || '',
            ipAddress: l.ipAddress || 'N/A',
        })),
        { sessionBanner: `Session ${academicYear.name} — System Audit Trail` }
    );

    return workbookToBuffer(wb);
};

const MODULE_BUILDERS = {
    session_summary: {
        filename: '00_session_summary.xlsx',
        build: (ay, user) => buildSessionSummaryWorkbook(ay, user),
    },
    students: {
        filename: '01_students.xlsx',
        build: (ay) => buildStudentsWorkbook(ay),
    },
    teachers: {
        filename: '02_teachers_staff.xlsx',
        build: (ay) => buildTeachersWorkbook(ay),
    },
    classes: {
        filename: '03_classes_sections.xlsx',
        build: (ay) => buildClassesWorkbook(ay),
    },
    subjects: {
        filename: '04_subjects_mapping.xlsx',
        build: (ay) => buildSubjectsWorkbook(ay),
    },
    fee_structures: {
        filename: '05_fee_structures_heads.xlsx',
        build: (ay) => buildFeeStructuresWorkbook(ay),
    },
    invoices_payments: {
        filename: '06_invoices_payments.xlsx',
        build: (ay) => buildInvoicesPaymentsWorkbook(ay),
    },
    attendance: {
        filename: '07_attendance_records.xlsx',
        build: (ay) => buildAttendanceWorkbook(ay),
    },
    exams_results: {
        filename: '08_exams_results.xlsx',
        build: (ay) => buildExamsResultsWorkbook(ay),
    },
    payroll: {
        filename: '09_salary_payroll.xlsx',
        build: (ay) => buildPayrollWorkbook(ay),
    },
    other_session_data: {
        filename: '10_other_session_data.xlsx',
        build: (ay) => buildOtherSessionDataWorkbook(ay),
    },
    admissions: {
        filename: '11_admissions.xlsx',
        build: (ay) => buildAdmissionsWorkbook(ay),
    },
    audit_trail: {
        filename: '12_audit_trail.xlsx',
        build: (ay) => buildAuditTrailWorkbook(ay),
    },
};

export const streamSessionExportZip = async ({ req, res, academicYearId, modules }) => {
    const academicYear = await AcademicYear.findByPk(academicYearId);
    if (!academicYear) {
        const err = new Error('Academic session not found');
        err.statusCode = 404;
        throw err;
    }

    const selectedModules = modules.filter((m) => Boolean(MODULE_BUILDERS[m]));
    if (!selectedModules.length) {
        const err = new Error('Select at least one valid export module');
        err.statusCode = 400;
        throw err;
    }

    const safeSession = String(academicYear.name || 'session').replace(/[^a-zA-Z0-9_-]/g, '_');
    const dateStamp = new Date().toISOString().slice(0, 10);
    const zipFilename = `session-export-${safeSession}-${dateStamp}.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);

    const archive = new ZipArchive({ zlib: { level: 9 } });
    archive.on('error', (archiveErr) => {
        if (!res.headersSent) {
            res.status(500).json({ success: false, message: archiveErr.message });
        } else {
            res.end();
        }
    });
    archive.pipe(res);

    for (const key of selectedModules) {
        const builder = MODULE_BUILDERS[key];
        const xlsxBuffer = await builder.build(academicYear, req.user || null);
        archive.append(xlsxBuffer, { name: builder.filename });
    }

    await recordAuditLog({
        actorUserId: req.user?.id || null,
        action: 'SESSION_DATA_EXPORTED',
        entityType: 'AcademicYear',
        entityId: academicYear.id,
        academicYearId: academicYear.id,
        summary: `Exported session data (${academicYear.name}) modules: ${selectedModules.join(', ')}`,
        req,
    });

    await archive.finalize();
};
