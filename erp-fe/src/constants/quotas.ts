import type { FeeQuota } from '@/types/erp';

/**
 * Centralized Fee Quota enum, options, and display labels (single source of truth).
 * Legacy discount values (e.g. 'GENERAL', 'SIBLING_DISCOUNT', 'EWS') remain mapped
 * so existing database rows render with consistent labels.
 */

export const FEE_QUOTA = {
  REGULAR: 'REGULAR',
  STAFF_CHILD: 'STAFF_CHILD',
  SCHOLARSHIP_HALF: 'SCHOLARSHIP_HALF',
  SCHOLARSHIP_FULL: 'SCHOLARSHIP_FULL',
} as const;

export const STUDENT_QUOTA_VALUES = [
  FEE_QUOTA.REGULAR,
  FEE_QUOTA.STAFF_CHILD,
  FEE_QUOTA.SCHOLARSHIP_HALF,
  FEE_QUOTA.SCHOLARSHIP_FULL,
] as const;

export const QUOTA_LABELS: Record<string, string> = {
  REGULAR: 'Regular',
  GENERAL: 'Regular',
  STAFF_CHILD: 'Staff Child',
  SCHOLARSHIP_HALF: 'Half Scholarship (50%)',
  SCHOLARSHIP_FULL: 'Full Scholarship (100%)',
  SIBLING_DISCOUNT: 'Sibling Discount',
  EWS: 'EWS Quota',
  RTE: 'RTE Quota',
  OTHER: 'Other Special',
};

export const QUOTA_BADGE_CLASSES: Record<FeeQuota, string> = {
  REGULAR: 'bg-muted text-muted-foreground',
  STAFF_CHILD: 'bg-sky-500/10 text-sky-600 border-sky-500/20',
  SCHOLARSHIP_HALF: 'bg-amber-500/10 text-amber-600 border-amber-500/20',
  SCHOLARSHIP_FULL: 'bg-emerald-500/10 text-emerald-600 border-emerald-500/20',
};

export const STUDENT_QUOTA_OPTIONS: Array<{
  value: FeeQuota;
  label: string;
  badgeClass: string;
}> = STUDENT_QUOTA_VALUES.map((value) => ({
  value,
  label: QUOTA_LABELS[value],
  badgeClass: QUOTA_BADGE_CLASSES[value],
}));

export const DISCOUNT_QUOTA_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'REGULAR', label: QUOTA_LABELS.REGULAR },
  { value: 'STAFF_CHILD', label: QUOTA_LABELS.STAFF_CHILD },
  { value: 'SCHOLARSHIP_HALF', label: QUOTA_LABELS.SCHOLARSHIP_HALF },
  { value: 'SCHOLARSHIP_FULL', label: QUOTA_LABELS.SCHOLARSHIP_FULL },
  { value: 'SIBLING_DISCOUNT', label: QUOTA_LABELS.SIBLING_DISCOUNT },
  { value: 'EWS', label: QUOTA_LABELS.EWS },
  { value: 'RTE', label: QUOTA_LABELS.RTE },
  { value: 'OTHER', label: QUOTA_LABELS.OTHER },
];

export function getQuotaLabel(quota?: string | null): string {
  const key = String(quota || FEE_QUOTA.REGULAR).trim().toUpperCase();
  return QUOTA_LABELS[key] || key.replace(/_/g, ' ');
}
