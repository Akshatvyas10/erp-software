'use strict';

import db from '../models/index.js';

const { SchoolConfig, AcademicYear } = db;

let cachedDefaultTenantId = null;
let cachedTenantFetchedAt = 0;
const TENANT_CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Attaches multi-tenant & active academic-year context (`req.tenantContext`) to authenticated requests.
 */
export const attachTenantContext = async (req, _res, next) => {
    try {
        const now = Date.now();
        if (!cachedDefaultTenantId || now - cachedTenantFetchedAt > TENANT_CACHE_TTL_MS) {
            const config = await SchoolConfig.findOne({ attributes: ['id'], raw: true });
            cachedDefaultTenantId = config?.id || null;
            cachedTenantFetchedAt = now;
        }

        const headerTenantId = typeof req.headers['x-tenant-id'] === 'string' ? req.headers['x-tenant-id'].trim() : null;
        const userTenantId = req.user?.tenantId || null;

        // Authenticated user's assigned tenant takes precedence over arbitrary headers
        const tenantId = userTenantId || headerTenantId || cachedDefaultTenantId;

        let academicYearId = typeof req.headers['x-academic-year-id'] === 'string'
            ? req.headers['x-academic-year-id'].trim()
            : (typeof req.query?.academicYearId === 'string' ? req.query.academicYearId : null);

        if (!academicYearId) {
            const activeYear = await AcademicYear.findOne({ where: { isCurrent: true }, attributes: ['id'], raw: true });
            academicYearId = activeYear?.id || null;
        }

        req.tenantContext = {
            tenantId,
            academicYearId,
        };

        next();
    } catch {
        req.tenantContext = { tenantId: cachedDefaultTenantId, academicYearId: null };
        next();
    }
};

export default attachTenantContext;

