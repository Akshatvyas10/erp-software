'use strict';

/**
 * Pure salary calculation helper for a teacher for a given month/year based on attendance.
 */
export const calculateSalary = (teacher, attendanceRows, month, year) => {
    const totalWorkingDays = attendanceRows.length;
    const present = attendanceRows.filter((a) => a.status === 'present').length;
    const halfDays = attendanceRows.filter((a) => a.status === 'half_day').length;
    const onLeave = attendanceRows.filter((a) => a.status === 'on_leave').length;
    const absent = attendanceRows.filter((a) => a.status === 'absent').length;
    const totalHoursWorked = attendanceRows.reduce((sum, a) => sum + parseFloat(a.hoursWorked || 0), 0);

    let basicSalary = 0;
    let absentDeduction = 0;
    const unpaidLeaveDeduction = 0;

    if (teacher.salaryType === 'fixed_monthly') {
        const monthly = parseFloat(teacher.fixedMonthlySalary || 0);
        const perDay = totalWorkingDays > 0 ? monthly / totalWorkingDays : 0;

        basicSalary = monthly;
        absentDeduction = absent * perDay + halfDays * perDay * 0.5;
    } else {
        const rate = parseFloat(teacher.hourlyRate || 0);
        basicSalary = totalHoursWorked * rate;
    }

    const totalDeductions = absentDeduction + unpaidLeaveDeduction;
    const grossSalary = basicSalary;
    const netSalary = Math.max(0, grossSalary - totalDeductions);

    return {
        month,
        year,
        totalWorkingDays,
        presentDays: present,
        absentDays: absent,
        leaveDays: onLeave,
        halfDays,
        totalHoursWorked,
        salaryType: teacher.salaryType,
        basicSalary: parseFloat(basicSalary.toFixed(2)),
        hourlyRate: parseFloat(teacher.hourlyRate || 0),
        grossSalary: parseFloat(grossSalary.toFixed(2)),
        absentDeduction: parseFloat(absentDeduction.toFixed(2)),
        unpaidLeaveDeduction: parseFloat(unpaidLeaveDeduction.toFixed(2)),
        otherDeductions: 0,
        totalDeductions: parseFloat(totalDeductions.toFixed(2)),
        netSalary: parseFloat(netSalary.toFixed(2)),
        bankName: teacher.bankName,
        accountNumber: teacher.accountNumber,
        ifscCode: teacher.ifscCode,
    };
};
