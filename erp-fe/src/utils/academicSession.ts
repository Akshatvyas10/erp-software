export interface AcademicSessionLike {
  id?: string;
  name?: string;
  startDate?: string | null;
  endDate?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  isCurrent?: boolean;
}

export interface SessionDateParts {
  year: number;
  monthIndex: number; // 0-11
  day: number;
}

export interface SessionMonthDescriptor {
  key: string; // YYYY-MM
  label: string; // e.g. 'Jul'
  year: number;
  shortLabel: string; // e.g. 'Jul 2027'
  monthNumber: number; // 1-12
}

const MONTH_SHORT_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  timeZone: 'UTC',
});

/**
 * Parses a DATEONLY ('YYYY-MM-DD'), ISO timestamp, or Date into calendar parts
 * using UTC-safe string extraction so dates never shift across timezones.
 */
export function parseSessionDateParts(raw?: string | Date | null): SessionDateParts | null {
  if (!raw) return null;

  if (typeof raw === 'string') {
    const match = raw.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return {
        year: Number(match[1]),
        monthIndex: Number(match[2]) - 1,
        day: Number(match[3]),
      };
    }
  }

  const parsed = raw instanceof Date ? raw : new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;

  return {
    year: parsed.getUTCFullYear(),
    monthIndex: parsed.getUTCMonth(),
    day: parsed.getUTCDate(),
  };
}

/**
 * Formats { year, monthIndex, day } into 'YYYY-MM-DD'.
 */
export function formatDatePartsISO(parts: SessionDateParts): string {
  const mm = String(parts.monthIndex + 1).padStart(2, '0');
  const dd = String(parts.day).padStart(2, '0');
  return `${parts.year}-${mm}-${dd}`;
}

/**
 * Computes standard academic year label from startDate and endDate (e.g. '2026-27' or '2026').
 */
export function formatAcademicYearNameFromDates(
  startDate?: string | Date | null,
  endDate?: string | Date | null
): string {
  const start = parseSessionDateParts(startDate);
  const end = parseSessionDateParts(endDate);
  if (!start || !end) return '';
  if (start.year === end.year) return `${start.year}`;
  return `${start.year}-${String(end.year).slice(-2)}`;
}

/**
 * Dynamic fallback session label when backend academic years haven't loaded yet.
 */
export function getFallbackSessionName(refDate: Date = new Date()): string {
  const year = refDate.getFullYear();
  return `${year}-${String(year + 1).slice(-2)}`;
}

/**
 * Derives the full ordered list of months spanned by a session's startDate through endDate inclusive.
 * Supports custom start/end months and variable-length sessions (e.g. 10, 12, 13, 14+ months).
 */
export function getSessionMonths(
  session?: AcademicSessionLike | null,
  maxMonths = 36
): SessionMonthDescriptor[] {
  const rawStart = session?.startDate ?? session?.start_date;
  const rawEnd = session?.endDate ?? session?.end_date;

  const start = parseSessionDateParts(rawStart);
  const end = parseSessionDateParts(rawEnd);

  let startYear: number;
  let startMonthIdx: number;
  let totalMonths: number;

  if (start && end) {
    const startOrdinal = start.year * 12 + start.monthIndex;
    const endOrdinal = end.year * 12 + end.monthIndex;
    if (endOrdinal < startOrdinal) return [];
    startYear = start.year;
    startMonthIdx = start.monthIndex;
    totalMonths = Math.min(maxMonths, endOrdinal - startOrdinal + 1);
  } else if (start) {
    startYear = start.year;
    startMonthIdx = start.monthIndex;
    totalMonths = 12;
  } else {
    const now = new Date();
    startYear = now.getUTCFullYear();
    startMonthIdx = now.getUTCMonth();
    totalMonths = 12;
  }

  const cols: SessionMonthDescriptor[] = [];
  for (let i = 0; i < totalMonths; i++) {
    const d = new Date(Date.UTC(startYear, startMonthIdx + i, 1));
    const yr = d.getUTCFullYear();
    const mIdx = d.getUTCMonth();
    const label = MONTH_SHORT_FORMATTER.format(d);
    cols.push({
      key: `${yr}-${String(mIdx + 1).padStart(2, '0')}`,
      label,
      year: yr,
      shortLabel: `${label} ${yr}`,
      monthNumber: mIdx + 1,
    });
  }

  return cols;
}

/**
 * Formats a session's actual month range, e.g. "May 2027 – Apr 2028".
 */
export function formatSessionMonthRange(session?: AcademicSessionLike | null): string {
  const rawStart = session?.startDate ?? session?.start_date;
  const rawEnd = session?.endDate ?? session?.end_date;
  if (!rawStart && !rawEnd) return session?.name || '';

  const months = getSessionMonths(session);
  if (months.length === 0) return session?.name || '';

  const first = months[0];
  const last = months[months.length - 1];
  return `${first.shortLabel} – ${last.shortLabel}`;
}

/**
 * Derives evenly spaced installment label hints (e.g. 'Sep 2027', 'Dec 2027')
 * based on the actual session start & end months rather than hardcoded Apr-Mar quarters.
 */
export function getSessionInstallmentHints(
  session?: AcademicSessionLike | null,
  count = 4
): Array<{ index: number; label: string; monthKey: string }> {
  const months = getSessionMonths(session);
  if (months.length === 0) return [];

  const result: Array<{ index: number; label: string; monthKey: string }> = [];
  for (let i = 1; i <= count; i++) {
    const idx = Math.min(
      months.length - 1,
      Math.max(0, Math.round((i * months.length) / count) - 1)
    );
    const target = months[idx];
    result.push({
      index: i,
      label: target.shortLabel,
      monthKey: target.key,
    });
  }
  return result;
}

/**
 * Suggests the next academic session's dates & label preserving the institution's
 * latest configured start/end months and day pattern instead of hardcoding Apr 1 - Mar 31.
 */
export function suggestNextSessionDates(
  existingYears: AcademicSessionLike[]
): {
  name: string;
  startDate: string;
  endDate: string;
  defaultSourceId: string;
} {
  const sorted = [...existingYears].sort((a, b) => {
    const aEnd = parseSessionDateParts(a.endDate ?? a.end_date);
    const bEnd = parseSessionDateParts(b.endDate ?? b.end_date);
    const aOrd = aEnd ? aEnd.year * 10000 + (aEnd.monthIndex + 1) * 100 + aEnd.day : 0;
    const bOrd = bEnd ? bEnd.year * 10000 + (bEnd.monthIndex + 1) * 100 + bEnd.day : 0;
    return bOrd - aOrd;
  });

  const latest = sorted[0];
  const current = existingYears.find((y) => y.isCurrent) || latest;

  const latestStart = parseSessionDateParts(latest?.startDate ?? latest?.start_date);
  const latestEnd = parseSessionDateParts(latest?.endDate ?? latest?.end_date);

  if (latestStart && latestEnd) {
    const nextStartYear = latestStart.year + 1;
    const yearDelta = latestEnd.year - latestStart.year;
    const nextEndYear = nextStartYear + yearDelta;

    const maxStartDay = new Date(Date.UTC(nextStartYear, latestStart.monthIndex + 1, 0)).getUTCDate();
    const maxEndDay = new Date(Date.UTC(nextEndYear, latestEnd.monthIndex + 1, 0)).getUTCDate();

    const startDate = formatDatePartsISO({
      year: nextStartYear,
      monthIndex: latestStart.monthIndex,
      day: Math.min(latestStart.day, maxStartDay),
    });
    const endDate = formatDatePartsISO({
      year: nextEndYear,
      monthIndex: latestEnd.monthIndex,
      day: Math.min(latestEnd.day, maxEndDay),
    });

    const name =
      nextStartYear === nextEndYear
        ? `${nextStartYear}`
        : `${nextStartYear}-${nextEndYear}`;

    return {
      name,
      startDate,
      endDate,
      defaultSourceId: current?.id || '',
    };
  }

  const now = new Date();
  const startYear = now.getFullYear();
  const startMonthIdx = now.getMonth();
  const endDateObj = new Date(Date.UTC(startYear, startMonthIdx + 12, 0));
  const startDate = formatDatePartsISO({ year: startYear, monthIndex: startMonthIdx, day: 1 });
  const endDate = formatDatePartsISO({
    year: endDateObj.getUTCFullYear(),
    monthIndex: endDateObj.getUTCMonth(),
    day: endDateObj.getUTCDate(),
  });
  const endYear = endDateObj.getUTCFullYear();

  return {
    name: startYear === endYear ? `${startYear}` : `${startYear}-${endYear}`,
    startDate,
    endDate,
    defaultSourceId: '',
  };
}

/**
 * Checks whether [startDate, endDate] overlaps with any existing session's range
 * (`existingStart <= newEnd && existingEnd >= newStart`), optionally excluding a session ID.
 * Returns the first conflicting session or null.
 */
export function findOverlappingSession<T extends AcademicSessionLike>(
  startDate: string | Date | null | undefined,
  endDate: string | Date | null | undefined,
  existingYears: T[],
  excludeId?: string | null
): T | null {
  const newStart = parseSessionDateParts(startDate);
  const newEnd = parseSessionDateParts(endDate);
  if (!newStart || !newEnd) return null;

  const normNewStart = formatDatePartsISO(newStart);
  const normNewEnd = formatDatePartsISO(newEnd);
  if (normNewStart >= normNewEnd) return null;

  for (const yr of existingYears) {
    if (excludeId && yr.id === excludeId) continue;
    const exStart = parseSessionDateParts(yr.startDate ?? yr.start_date);
    const exEnd = parseSessionDateParts(yr.endDate ?? yr.end_date);
    if (!exStart || !exEnd) continue;

    const normExStart = formatDatePartsISO(exStart);
    const normExEnd = formatDatePartsISO(exEnd);
    if (normExStart <= normNewEnd && normExEnd >= normNewStart) {
      return yr;
    }
  }
  return null;
}
