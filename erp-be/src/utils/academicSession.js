'use strict';

const MONTH_SHORT_FORMATTER = new Intl.DateTimeFormat('en-US', {
    month: 'short',
    timeZone: 'UTC',
});

/**
 * Safely extracts calendar { year, monthIndex (0-11), day } from a DATEONLY string,
 * ISO timestamp, or Date instance without local timezone shift.
 */
export const parseDateParts = (rawDate) => {
    if (!rawDate) return null;

    if (typeof rawDate === 'string') {
        const match = rawDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) {
            return {
                year: Number(match[1]),
                monthIndex: Number(match[2]) - 1,
                day: Number(match[3]),
            };
        }
    }

    const parsed = rawDate instanceof Date ? rawDate : new Date(rawDate);
    if (Number.isNaN(parsed.getTime())) return null;

    return {
        year: parsed.getUTCFullYear(),
        monthIndex: parsed.getUTCMonth(),
        day: parsed.getUTCDate(),
    };
};

/**
 * Formats { year, monthIndex, day } into an ISO YYYY-MM-DD string.
 */
export const formatDateOnly = ({ year, monthIndex, day }) => {
    const mm = String(monthIndex + 1).padStart(2, '0');
    const dd = String(day).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
};

/**
 * Resolves standard display name for an Academic Year from start & end dates.
 * e.g., 2026-04-01 -> 2027-03-31 results in "2026-27"
 * e.g., 2026-01-01 -> 2026-12-31 results in "2026"
 */
export const formatAcademicYearName = (startDate, endDate) => {
    const start = parseDateParts(startDate);
    const end = parseDateParts(endDate);
    if (!start || !end) return '';

    if (start.year === end.year) {
        return `${start.year}`;
    }
    const endShort = String(end.year).slice(-2);
    return `${start.year}-${endShort}`;
};

/**
 * Dynamic fallback label when no AcademicYear row is configured yet.
 */
export const deriveFallbackAcademicYearName = (refDate = new Date()) => {
    const year = refDate.getUTCFullYear();
    const nextShort = String(year + 1).slice(-2);
    return `${year}-${nextShort}`;
};

/**
 * Generates ordered month descriptors from session startDate to endDate inclusive.
 * Never hardcodes Apr-Mar or a 12-month ceiling (caps at 36 months for safety).
 */
export const getSessionMonths = (sessionOrRange, maxMonths = 36) => {
    const rawStart = sessionOrRange?.startDate ?? sessionOrRange?.start_date;
    const rawEnd = sessionOrRange?.endDate ?? sessionOrRange?.end_date;

    const start = parseDateParts(rawStart);
    const end = parseDateParts(rawEnd);

    if (!start) {
        return [];
    }

    const endOrdinal = end ? (end.year * 12 + end.monthIndex) : (start.year * 12 + start.monthIndex + 11);
    const startOrdinal = start.year * 12 + start.monthIndex;

    if (endOrdinal < startOrdinal) {
        return [];
    }

    const totalMonths = Math.min(maxMonths, endOrdinal - startOrdinal + 1);
    const months = [];

    for (let i = 0; i < totalMonths; i++) {
        const d = new Date(Date.UTC(start.year, start.monthIndex + i, 1));
        const yr = d.getUTCFullYear();
        const mIdx = d.getUTCMonth();
        const label = MONTH_SHORT_FORMATTER.format(d);
        months.push({
            key: `${yr}-${String(mIdx + 1).padStart(2, '0')}`,
            label,
            year: yr,
            shortLabel: `${label} ${yr}`,
            monthIndex: mIdx,
            monthNumber: mIdx + 1,
        });
    }

    return months;
};

/**
 * Returns total number of calendar months covered by a session (fallback 12 when dates missing).
 */
export const getSessionMonthCount = (sessionOrRange, fallback = 12) => {
    const months = getSessionMonths(sessionOrRange);
    return months.length > 0 ? months.length : fallback;
};

/**
 * Formats a human-readable month range like "Jul 2027 – Jun 2028" from session startDate/endDate.
 */
export const formatSessionMonthRange = (sessionOrRange) => {
    const months = getSessionMonths(sessionOrRange);
    if (months.length === 0) return sessionOrRange?.name || '';
    const first = months[0];
    const last = months[months.length - 1];
    return `${first.shortLabel} – ${last.shortLabel}`;
};

/**
 * Computes elapsed month index (1..totalSessionMonths) within a session for accrual calculations.
 */
export const getElapsedSessionMonths = (sessionOrRange, targetDate = new Date()) => {
    const target = parseDateParts(targetDate) || {
        year: targetDate.getUTCFullYear(),
        monthIndex: targetDate.getUTCMonth(),
        day: targetDate.getUTCDate(),
    };
    const start = parseDateParts(sessionOrRange?.startDate ?? sessionOrRange?.start_date);
    const totalMonths = getSessionMonthCount(sessionOrRange, 12);

    if (!start) {
        return Math.max(1, Math.min(totalMonths, target.monthIndex + 1));
    }

    const diff = (target.year - start.year) * 12 + (target.monthIndex - start.monthIndex);
    return Math.max(1, Math.min(totalMonths, diff + 1));
};

/**
 * Computes a safe UTC Date at `monthOffset` (1-based) within the academic session,
 * clamped to the actual number of days in that target month and session endDate if present.
 */
export const resolveDateInSessionMonth = (sessionOrRange, monthOffset = 1, dayOfMonth = 15) => {
    const start = parseDateParts(sessionOrRange?.startDate ?? sessionOrRange?.start_date);
    const baseYear = start ? start.year : new Date().getUTCFullYear();
    const baseMonth = start ? start.monthIndex : new Date().getUTCMonth();

    const targetMonthDate = new Date(Date.UTC(baseYear, baseMonth + Math.max(0, monthOffset - 1), 1));
    const maxDay = new Date(
        Date.UTC(targetMonthDate.getUTCFullYear(), targetMonthDate.getUTCMonth() + 1, 0)
    ).getUTCDate();
    const clampedDay = Math.min(Math.max(1, dayOfMonth), maxDay);

    let resolved = new Date(
        Date.UTC(targetMonthDate.getUTCFullYear(), targetMonthDate.getUTCMonth(), clampedDay)
    );

    const end = parseDateParts(sessionOrRange?.endDate ?? sessionOrRange?.end_date);
    if (end) {
        const endBoundary = new Date(Date.UTC(end.year, end.monthIndex, end.day));
        if (resolved > endBoundary) {
            resolved = endBoundary;
        }
    }

    return resolved;
};
