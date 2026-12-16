'use strict';

/**
 * Centralized Fee Quota enum & label definitions (single source of truth).
 * Keeps legacy DB values ('GENERAL', 'SIBLING_DISCOUNT', 'EWS', 'RTE', 'OTHER')
 * compatible while standardizing student quotas and display labels.
 */

export const STUDENT_FEE_QUOTA = Object.freeze({
    REGULAR: 'REGULAR',
    STAFF_CHILD: 'STAFF_CHILD',
    SCHOLARSHIP_HALF: 'SCHOLARSHIP_HALF',
    SCHOLARSHIP_FULL: 'SCHOLARSHIP_FULL',
});

export const STUDENT_FEE_QUOTAS = Object.freeze(Object.values(STUDENT_FEE_QUOTA));

export const DISCOUNT_QUOTAS = Object.freeze([
    'REGULAR',
    'GENERAL',
    'STAFF_CHILD',
    'SCHOLARSHIP_HALF',
    'SCHOLARSHIP_FULL',
    'SIBLING_DISCOUNT',
    'EWS',
    'RTE',
    'OTHER',
]);

export const QUOTA_LABELS = Object.freeze({
    REGULAR: 'Regular',
    GENERAL: 'Regular',
    STAFF_CHILD: 'Staff Child',
    SCHOLARSHIP_HALF: 'Half Scholarship (50%)',
    SCHOLARSHIP_FULL: 'Full Scholarship (100%)',
    SIBLING_DISCOUNT: 'Sibling Discount',
    EWS: 'EWS Quota',
    RTE: 'RTE Quota',
    OTHER: 'Other Special',
});

/**
 * Normalizes legacy quota values (e.g., 'GENERAL' -> 'REGULAR') for comparisons.
 */
export function normalizeQuota(value) {
    const upper = String(value || 'REGULAR').trim().toUpperCase();
    if (upper === 'GENERAL') return STUDENT_FEE_QUOTA.REGULAR;
    return upper;
}

export function getQuotaLabel(value) {
    const upper = String(value || 'REGULAR').trim().toUpperCase();
    return QUOTA_LABELS[upper] || upper.replace(/_/g, ' ');
}

export default {
    STUDENT_FEE_QUOTA,
    STUDENT_FEE_QUOTAS,
    DISCOUNT_QUOTAS,
    QUOTA_LABELS,
    normalizeQuota,
    getQuotaLabel,
};
