'use strict';

export const DEFAULT_PASS_THRESHOLD = 33;

export const DEFAULT_GRADE_SCALE = [
    { minPercentage: 90, grade: 'A+' },
    { minPercentage: 80, grade: 'A' },
    { minPercentage: 70, grade: 'B' },
    { minPercentage: 60, grade: 'C' },
    { minPercentage: 33, grade: 'D' },
    { minPercentage: 0, grade: 'F' },
];

/**
 * Computes percentage, letter grade, and pass/fail status from a configurable grade scale.
 * Scale entries are sorted descending by minPercentage.
 */
export const computeGradeAndStatus = (
    marksObtained,
    maxMarks,
    isAbsent = false,
    gradeScale = DEFAULT_GRADE_SCALE,
    passThreshold = DEFAULT_PASS_THRESHOLD
) => {
    if (isAbsent) {
        return { marksObtained: 0, percentage: null, grade: 'F', status: 'FAILED' };
    }

    const numericMarks = marksObtained === null || marksObtained === undefined || marksObtained === ''
        ? null
        : parseFloat(marksObtained);

    if (numericMarks === null || Number.isNaN(numericMarks) || !maxMarks || maxMarks <= 0) {
        return { marksObtained: null, percentage: null, grade: null, status: null };
    }

    const percentage = parseFloat(((numericMarks / maxMarks) * 100).toFixed(2));
    const status = percentage >= passThreshold ? 'PASSED' : 'FAILED';

    const scale = Array.isArray(gradeScale) && gradeScale.length > 0
        ? [...gradeScale].sort((a, b) => Number(b.minPercentage) - Number(a.minPercentage))
        : DEFAULT_GRADE_SCALE;

    const matched = scale.find((tier) => percentage >= Number(tier.minPercentage));
    const grade = matched ? String(matched.grade) : 'F';

    return { marksObtained: numericMarks, percentage, grade, status };
};
