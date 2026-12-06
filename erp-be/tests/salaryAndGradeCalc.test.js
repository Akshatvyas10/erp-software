import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateSalary } from '../src/utils/salaryCalc.js';
import { computeGradeAndStatus, DEFAULT_GRADE_SCALE } from '../src/utils/gradeScale.js';

test('calculateSalary — fixed_monthly deducts absent and half_day accurately', () => {
    const teacher = {
        salaryType: 'fixed_monthly',
        fixedMonthlySalary: 30000,
        hourlyRate: 0,
        bankName: 'SBI',
        accountNumber: '1234',
        ifscCode: 'SBIN0001',
    };
    const attendance = [
        { status: 'present', hoursWorked: 8 },
        { status: 'present', hoursWorked: 8 },
        { status: 'present', hoursWorked: 8 },
        { status: 'present', hoursWorked: 8 },
        { status: 'present', hoursWorked: 8 },
        { status: 'present', hoursWorked: 8 },
        { status: 'on_leave', hoursWorked: 0 },
        { status: 'half_day', hoursWorked: 4 },
        { status: 'absent', hoursWorked: 0 },
        { status: 'absent', hoursWorked: 0 },
    ]; // 10 working days -> perDay = 3000; 2 absent (6000) + 1 half_day (1500) = 7500 deduction

    const result = calculateSalary(teacher, attendance, 10, 2026);
    assert.equal(result.totalWorkingDays, 10);
    assert.equal(result.presentDays, 6);
    assert.equal(result.absentDays, 2);
    assert.equal(result.halfDays, 1);
    assert.equal(result.leaveDays, 1);
    assert.equal(result.grossSalary, 30000);
    assert.equal(result.totalDeductions, 7500);
    assert.equal(result.netSalary, 22500);
});

test('calculateSalary — hourly computes totalHoursWorked * hourlyRate', () => {
    const teacher = {
        salaryType: 'hourly',
        fixedMonthlySalary: 0,
        hourlyRate: 500,
    };
    const attendance = [
        { status: 'present', hoursWorked: 6 },
        { status: 'half_day', hoursWorked: 3.5 },
    ];

    const result = calculateSalary(teacher, attendance, 10, 2026);
    assert.equal(result.totalHoursWorked, 9.5);
    assert.equal(result.grossSalary, 4750);
    assert.equal(result.totalDeductions, 0);
    assert.equal(result.netSalary, 4750);
});

test('computeGradeAndStatus — default grade scale & absent handling', () => {
    assert.deepEqual(computeGradeAndStatus(95, 100, false, DEFAULT_GRADE_SCALE), {
        marksObtained: 95,
        percentage: 95,
        grade: 'A+',
        status: 'PASSED',
    });
    assert.deepEqual(computeGradeAndStatus(32, 100, false, DEFAULT_GRADE_SCALE), {
        marksObtained: 32,
        percentage: 32,
        grade: 'F',
        status: 'FAILED',
    });
    assert.deepEqual(computeGradeAndStatus(null, 100, true, DEFAULT_GRADE_SCALE), {
        marksObtained: 0,
        percentage: null,
        grade: 'F',
        status: 'FAILED',
    });
});

test('computeGradeAndStatus — respects custom DB-configured grade scale', () => {
    const customScale = [
        { minPercentage: 95, grade: 'O' },
        { minPercentage: 75, grade: 'E' },
        { minPercentage: 40, grade: 'P' },
        { minPercentage: 0, grade: 'F' },
    ];
    const res = computeGradeAndStatus(96, 100, false, customScale, 40);
    assert.equal(res.grade, 'O');
    assert.equal(res.status, 'PASSED');

    const failRes = computeGradeAndStatus(38, 100, false, customScale, 40);
    assert.equal(failRes.grade, 'F');
    assert.equal(failRes.status, 'FAILED');
});
