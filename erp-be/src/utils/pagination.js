'use strict';

/**
 * Parses and clamps pagination query params safely.
 */
export function parsePagination(query = {}, { defaultLimit = 20, maxLimit = 100 } = {}) {
    const rawPage = Number.parseInt(String(query.page ?? '1'), 10);
    const rawLimit = Number.parseInt(String(query.limit ?? String(defaultLimit)), 10);

    const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
    const limit =
        Number.isFinite(rawLimit) && rawLimit >= 1
            ? Math.min(rawLimit, maxLimit)
            : defaultLimit;
    const offset = (page - 1) * limit;

    return { page, limit, offset };
}

/**
 * Validates sortBy against an explicit allow-list and normalizes sortOrder to ASC/DESC.
 * Prevents SQL injection or Sequelize errors on arbitrary ORDER columns.
 */
export function parseSort(
    query = {},
    allowedColumns = ['createdAt'],
    defaultColumn = 'createdAt',
    defaultDir = 'DESC'
) {
    const allowedSet = new Set(allowedColumns);
    const requestedCol = typeof query.sortBy === 'string' ? query.sortBy.trim() : '';
    const sortBy = allowedSet.has(requestedCol) ? requestedCol : defaultColumn;

    const requestedDir = typeof query.sortOrder === 'string' ? query.sortOrder.trim().toUpperCase() : '';
    const sortOrder = requestedDir === 'ASC' || requestedDir === 'DESC' ? requestedDir : defaultDir;

    return [sortBy, sortOrder];
}

export function buildPaginationMeta(total, page, limit) {
    const safeTotal = Number(total || 0);
    return {
        total: safeTotal,
        page,
        limit,
        pages: Math.max(1, Math.ceil(safeTotal / limit)),
    };
}
