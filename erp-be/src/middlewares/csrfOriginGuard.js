'use strict';

import logger from '../utils/logger.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Origin / Referer CSRF guard for cookie-authenticated state-changing endpoints.
 * Allows requests with matching CORS origin or non-browser server-to-server calls without cookies.
 */
export const csrfOriginGuard = (allowedOrigins = []) => {
    const allowedSet = new Set(allowedOrigins.map((o) => String(o).replace(/\/+$/, '').toLowerCase()));

    return (req, res, next) => {
        if (SAFE_METHODS.has(req.method)) return next();

        // Skip if no cookies and Bearer token or biometric key is used
        const hasAuthCookie = Boolean(req.cookies?.refreshToken || req.cookies?.accessToken);
        const origin = req.headers.origin ? String(req.headers.origin).replace(/\/+$/, '').toLowerCase() : '';
        const referer = req.headers.referer ? String(req.headers.referer).toLowerCase() : '';

        if (!origin && !referer) {
            // Non-browser API clients (curl/Postman/webhook) without Origin/Referer
            if (hasAuthCookie && process.env.NODE_ENV === 'production') {
                logger.warn('[CSRF] Blocked cookie-bearing mutation without Origin/Referer', { path: req.originalUrl });
                return res.status(403).json({ success: false, message: 'Forbidden: Missing Origin header' });
            }
            return next();
        }

        const originAllowed = origin && (allowedSet.has(origin) || (process.env.NODE_ENV !== 'production' && origin.startsWith('http://localhost')));
        const refererAllowed =
            !origin &&
            referer &&
            (Array.from(allowedSet).some((a) => referer.startsWith(a)) ||
                (process.env.NODE_ENV !== 'production' && referer.startsWith('http://localhost')));

        if (originAllowed || refererAllowed) {
            return next();
        }

        logger.warn('[CSRF] Blocked cross-origin state-changing request', { origin, path: req.originalUrl });
        return res.status(403).json({
            success: false,
            message: 'CSRF validation failed: Origin not allowed',
            code: 'CSRF_ORIGIN_REJECTED',
        });
    };
};
