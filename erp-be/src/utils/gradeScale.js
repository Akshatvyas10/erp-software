'use strict';

export const DEFAULT_PASS_THRESHOLD = 33;

export const DEFAULT_GRADE_SCALE = [
    { grade: 'A1', minPercentage: 91, maxPercentage: 100, gradePoint: 10, remarks: 'Outstanding' },
    { grade: 'A2', minPercentage: 81, maxPercentage: 90, gradePoint: 9, remarks: 'Excellent' },
    { grade: 'B1', minPercentage: 71, maxPercentage: 80, gradePoint: 8, remarks: 'Very Good' },
    { grade: 'B2', minPercentage: 61, maxPercentage: 70, gradePoint: 7, remarks: 'Good' },
    { grade: 'C1', minPercentage: 51, maxPercentage: 60, gradePoint: 6, remarks: 'Above Average' },
    { grade: 'C2', minPercentage: 41, maxPercentage: 50, gradePoint: 5, remarks: 'Average' },
    { grade: 'D', minPercentage: 33, maxPercentage: 40, gradePoint: 4, remarks: 'Pass' },
    { grade: 'E', minPercentage: 0, maxPercentage: 32, gradePoint: 0, remarks: 'Needs Improvement' },
];

export const normalizeGradeScaleConfig = (raw, fallbackPassThreshold = DEFAULT_PASS_THRESHOLD) => {
    if (Array.isArray(raw) && raw.length > 0) {
        return {
            bands: raw,
            passingPercentage: fallbackPassThreshold,
            graceMarksAllowed: false,
            maxGraceMarks: 0,
            roundingRule: 'ROUND_NEAREST',
        };
    }
    if (raw && typeof raw === 'object' && Array.isArray(raw.bands) && raw.bands.length > 0) {
        return {
            bands: raw.bands,
            passingPercentage: Number(raw.passingPercentage ?? fallbackPassThreshold),
            graceMarksAllowed: Boolean(raw.graceMarksAllowed),
            maxGraceMarks: Number(raw.maxGraceMarks ?? 0),
            roundingRule: raw.roundingRule || 'ROUND_NEAREST',
        };
    }
    return {
        bands: DEFAULT_GRADE_SCALE,
        passingPercentage: fallbackPassThreshold,
        graceMarksAllowed: false,
        maxGraceMarks: 0,
        roundingRule: 'ROUND_NEAREST',
    };
};

const applyRounding = (pct, roundingRule) => {
    if (roundingRule === 'ROUND_UP') return Math.ceil(pct);
    if (roundingRule === 'ROUND_DOWN') return Math.floor(pct);
    if (roundingRule === 'ROUND_NEAREST') return Math.round(pct);
    return parseFloat(pct.toFixed(2));
};

/**
 * Computes percentage, letter grade, and pass/fail status from a configurable grade scale.
 * Supports both legacy array format and structured { bands, passingPercentage, roundingRule }.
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

    const numericMarks =
        marksObtained === null || marksObtained === undefined || marksObtained === ''
            ? null
            : parseFloat(marksObtained);

    if (numericMarks === null || Number.isNaN(numericMarks) || !maxMarks || maxMarks <= 0) {
        return { marksObtained: null, percentage: null, grade: null, status: null };
    }

    const cfg = normalizeGradeScaleConfig(gradeScale, passThreshold);
    const effectivePass = Number.isFinite(cfg.passingPercentage) ? cfg.passingPercentage : passThreshold;
    const rawPct = (numericMarks / maxMarks) * 100;
    const percentage = applyRounding(rawPct, cfg.roundingRule);
    const status = percentage >= effectivePass ? 'PASSED' : 'FAILED';

    const sortedBands = [...cfg.bands].sort((a, b) => Number(b.minPercentage) - Number(a.minPercentage));
    const matched = sortedBands.find((tier) => {
        const min = Number(tier.minPercentage);
        const max = tier.maxPercentage !== undefined ? Number(tier.maxPercentage) : 100;
        return percentage >= min && percentage <= max;
    }) || sortedBands.find((tier) => percentage >= Number(tier.minPercentage));

    const grade = matched ? String(matched.grade) : 'F';

    return { marksObtained: numericMarks, percentage, grade, status };
};
