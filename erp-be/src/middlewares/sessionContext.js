'use strict';

import db from '../models/index.js';
import redisClient, { getRedisStatus } from '../config/redis.js';
import logger from '../utils/logger.js';

const { AcademicYear } = db;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CACHE_TTL_SEC = 300;
const memoryCache = new Map();

const getCached = async (key) => {
    if (getRedisStatus()) {
        const raw = await redisClient.get(key);
        return raw ? JSON.parse(raw) : null;
    }
    const entry = memoryCache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
        memoryCache.delete(key);
        return null;
    }
    return entry.value;
};

const setCached = async (key, value) => {
    if (getRedisStatus()) {
        await redisClient.setex(key, CACHE_TTL_SEC, JSON.stringify(value));
    } else {
        memoryCache.set(key, { value, expiresAt: Date.now() + CACHE_TTL_SEC * 1000 });
    }
};

export const invalidateSessionCache = async () => {
    const keys = ['academic_years:current', 'academic_years:all'];
    if (getRedisStatus()) {
        await redisClient.del(...keys);
    } else {
        keys.forEach((k) => memoryCache.delete(k));
    }
};

export const getCachedCurrentAcademicYear = async () => {
    const cached = await getCached('academic_years:current');
    if (cached) return cached;

    const current = await AcademicYear.findOne({
        where: { isCurrent: true },
        order: [['startDate', 'DESC']],
        raw: true,
    }) || await AcademicYear.findOne({
        order: [['startDate', 'DESC']],
        raw: true,
    });

    if (current) await setCached('academic_years:current', current);
    return current;
};

/**
 * Attaches req.academicYear and req.academicYearId from x-academic-year-id header
 * (or defaults to is_current = true). Enforces academic_session:view_previous when
 * targeting a non-current historical session.
 */
export const sessionContext = async (req, res, next) => {
    try {
        const current = await getCachedCurrentAcademicYear();
        const requestedId = req.headers['x-academic-year-id'];

        if (!requestedId || typeof requestedId !== 'string') {
            req.academicYear = current || null;
            req.academicYearId = current?.id || null;
            req.isActiveSession = Boolean(current?.isCurrent);
            req.isHistoricalSession = Boolean(
                current && (!current.isCurrent || current.status === 'CLOSED' || current.status === 'ARCHIVED')
            );
            return next();
        }

        if (!UUID_REGEX.test(requestedId)) {
            return res.status(400).json({ success: false, message: 'Invalid x-academic-year-id header' });
        }

        if (current && requestedId === current.id) {
            req.academicYear = current;
            req.academicYearId = current.id;
            req.isActiveSession = Boolean(current.isCurrent);
            req.isHistoricalSession = Boolean(
                !current.isCurrent || current.status === 'CLOSED' || current.status === 'ARCHIVED'
            );
            return next();
        }

        // Targeting a non-current session -> check RBAC if user is authenticated
        if (req.user) {
            const roles = (req.user.Roles || []).map((r) => String(r.name || r).toLowerCase());
            const isSuperAdmin = roles.includes('super_admin') || roles.includes('super admin');
            const perms = req.user.permissions || [];
            const canViewPrevious = isSuperAdmin || perms.includes('academic_session:view_previous');

            if (!canViewPrevious) {
                logger.warn(`[SessionContext] Unauthorized historical session access attempt by user ${req.user.id} for session ${requestedId}`);
                return res.status(403).json({
                    success: false,
                    message: 'You do not have permission to view previous academic sessions',
                });
            }
        }

        const target = await AcademicYear.findByPk(requestedId, { raw: true });
        if (!target) {
            return res.status(404).json({ success: false, message: 'Academic session not found' });
        }

        req.academicYear = target;
        req.academicYearId = target.id;
        req.isActiveSession = Boolean(target.isCurrent);
        req.isHistoricalSession = Boolean(
            !target.isCurrent || target.status === 'CLOSED' || target.status === 'ARCHIVED'
        );
        return next();
    } catch (err) {
        return next(err);
    }
};

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Blocks write operations (POST/PUT/PATCH/DELETE) when the request targets
 * a previous/inactive academic session.
 */
export const preventHistoricalSessionWrite = (req, res, next) => {
    if (WRITE_METHODS.has(req.method) && (req.isHistoricalSession || req.isActiveSession === false)) {
        return res.status(403).json({
            success: false,
            code: 'SESSION_READ_ONLY',
            message: 'Cannot create or modify records in a previous/inactive academic session. Switch to the active session first.',
        });
    }
    return next();
};

export const enforceActiveSessionWrite = preventHistoricalSessionWrite;

/**
 * Safely resolves and validates the target academicYearId from query param or sessionContext.
 * Throws a 400 Error if a non-UUID academicYearId query parameter is supplied.
 */
export const resolveSessionId = (req) => {
    const qId = req.query?.academicYearId;
    if (qId !== undefined && qId !== null && qId !== '' && qId !== 'ALL') {
        if (typeof qId !== 'string' || !UUID_REGEX.test(qId)) {
            const err = new Error('Invalid academicYearId query parameter');
            err.statusCode = 400;
            throw err;
        }
        return qId;
    }
    return req.academicYearId || null;
};

export default sessionContext;
