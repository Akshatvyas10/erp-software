'use strict';

import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import db from '../models/index.js';
const { User, Role, Permission } = db;
import { signAccessToken, signRefreshToken, verifyRefreshToken, signResetToken } from '../utils/tokenUtils.js';
import { success, error } from '../utils/apiResponse.js';
import logger from '../utils/logger.js';
import permissionEmitter from '../events/permissionEmitter.js';
import { notifyLoginOtp } from '../services/notification.service.js';
import { recordAuditLog } from '../services/audit.service.js';
import {
    createSession,
    validateSession,
    revokeSession,
    revokeAllUserSessions,
    blacklistAccessToken
} from '../services/session.service.js';

const MAX_LOGIN_ATTEMPTS = 5;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const isProd = process.env.NODE_ENV === 'production';

// ─── helpers ─────────────────────────────────────────────────────────────────

const getRefreshCookieOptions = (remember = true) => ({
    httpOnly: true,
    secure: isProd,
    sameSite: process.env.COOKIE_SAME_SITE || (isProd ? 'none' : 'lax'),
    maxAge: remember ? 7 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000,
    path: '/api/auth',
});

const buildTokenPayload = (user, roles, permissions) => ({
    sub: user.id,
    userId: user.userId,
    email: user.email,
    roles,
    permissions,
});

const loadUserWithRoles = async (userId) => {
    return User.findOne({
        where: { id: userId, isActive: true },
        include: [
            {
                model: Role,
                as: 'Roles',
                where: { isActive: true },
                required: false,
                through: { attributes: [] },
                include: [
                    {
                        model: Permission,
                        as: 'Permissions',
                        through: { attributes: [] },
                        required: false,
                    },
                ],
            },
            {
                model: db.Teacher,
                as: 'teacherProfile',
                attributes: ['id']
            }
        ],
    });
};

const findUserByIdentifier = async (rawIdentifier, { activeOnly = false } = {}) => {
    const identifier = String(rawIdentifier || '').trim();
    if (!identifier) return null;
    const identityOr = [
        { userId: { [Op.iLike]: identifier } },
        { email: identifier.toLowerCase() },
        { phone: identifier },
    ];
    return User.findOne({
        where: activeOnly ? { [Op.and]: [{ isActive: true }, { [Op.or]: identityOr }] } : { [Op.or]: identityOr },
    });
};

const createAndSendLoginOtp = async (user, req) => {
    const otp = String(crypto.randomInt(100000, 1000000));
    const otpHash = crypto.createHash('sha256').update(otp).digest('hex');
    otpStore.set(user.id, { otpHash, expiresAt: Date.now() + OTP_TTL_MS, attempts: 0 });

    let channelLabel = 'Email / SMS';
    let channelsUsed = [];
    try {
        const dispatchResult = await notifyLoginOtp({
            email: user.email || null,
            phone: user.phone || null,
            userName: `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.userId,
            otp,
        });
        channelLabel = dispatchResult?.channelLabel || channelLabel;
        channelsUsed = dispatchResult?.channelsUsed || [];
    } catch (notifyErr) {
        logger.warn(`[Auth OTP] Dispatch warning for ${user.userId}: ${notifyErr.message}`);
    }

    if (process.env.NODE_ENV !== 'production' && channelsUsed.length === 0) {
        logger.info(`[Auth OTP Dev] OTP for ${user.userId}: ${otp}`);
    }

    await recordAuditLog({
        actorUserId: user.id,
        action: 'AUTH_OTP_REQUESTED',
        entityType: 'User',
        entityId: user.id,
        summary: { channelLabel },
        req,
    });

    return { channelLabel };
};

const issueAuthSession = async ({ req, res, user, remember, auditAction = null, message = 'Login successful' }) => {
    const fullUser = await loadUserWithRoles(user.id);
    const roles = fullUser.Roles ? fullUser.Roles.map((r) => r.name) : [];
    const permissions = fullUser.Roles
        ? [...new Set(fullUser.Roles.flatMap((r) => (r.Permissions || []).map((p) => p.name)))]
        : [];

    const payload = buildTokenPayload(fullUser, roles, permissions);
    const accessToken = signAccessToken(payload);
    const refreshToken = signRefreshToken({ sub: user.id });

    const decodedRefresh = verifyRefreshToken(refreshToken);
    await createSession(user.id, decodedRefresh.jti, {
        ip: req.ip,
        userAgent: req.headers['user-agent'],
    });

    const hashedRefresh = await bcrypt.hash(refreshToken, 10);
    const existingTokens = user.refreshTokenHash
        ? user.refreshTokenHash.split('||').filter(Boolean)
        : [];
    const updatedTokens = [...existingTokens.slice(-4), hashedRefresh].join('||');

    await user.update({
        loginAttempts: 0,
        lockedUntil: null,
        lastLoginAt: new Date(),
        refreshTokenHash: updatedTokens,
    });

    res.cookie('refreshToken', refreshToken, getRefreshCookieOptions(remember));
    permissionEmitter.emit('user:login', { userId: user.id });

    if (auditAction) {
        await recordAuditLog({
            actorUserId: user.id,
            action: auditAction,
            entityType: 'User',
            entityId: user.id,
            summary: { userId: user.userId },
            req,
        });
    }

    logger.info(`User logged in: ${user.userId}`);

    return success(res, {
        accessToken,
        user: fullUser.toSafeJSON(),
    }, message);
};

// ─── POST /api/auth/login ─────────────────────────────────────────────────────
const login = async (req, res, next) => {
    try {
        const { userId, password, remember } = req.body;
        const user = await findUserByIdentifier(userId, { activeOnly: true });
        if (!user) return error(res, 'Invalid credentials', 401);

        if (user.isLocked()) {
            const minutesLeft = Math.ceil((user.lockedUntil - Date.now()) / 60000);
            return error(res, `Account locked. Try again in ${minutesLeft} minute(s).`, 403);
        }

        const isValid = await user.validatePassword(password);

        if (!isValid) {
            const attempts = user.loginAttempts + 1;
            const updates = { loginAttempts: attempts };
            if (attempts >= MAX_LOGIN_ATTEMPTS) {
                updates.lockedUntil = new Date(Date.now() + LOCK_DURATION_MS);
                updates.loginAttempts = 0;
                await user.update(updates);
                return error(res, 'Too many failed attempts. Account locked for 15 minutes.', 403);
            }
            await user.update(updates);
            return error(res, `Invalid credentials. ${MAX_LOGIN_ATTEMPTS - attempts} attempt(s) remaining.`, 401);
        }

        if (user.mfaEnabled) {
            const { channelLabel } = await createAndSendLoginOtp(user, req);
            return success(
                res,
                { requiresOtp: true, channelLabel, userId: user.userId },
                `2FA verification required. A 6-digit OTP has been sent via ${channelLabel}.`
            );
        }

        return issueAuthSession({ req, res, user, remember, message: 'Login successful' });

    } catch (err) {
        next(err);
    }
};

// ─── POST /api/auth/refresh ───────────────────────────────────────────────────
const refresh = async (req, res, next) => {
    try {
        const token = req.cookies?.refreshToken;
        if (!token) return error(res, 'Refresh token missing', 401);

        let decoded;
        try { decoded = verifyRefreshToken(token); }
        catch { return error(res, 'Invalid or expired refresh token', 401); }

        // 1. Verify Redis session (or DB refreshTokenHash fallback in non-prod when Redis is offline)
        let isSessionActive = await validateSession(decoded.sub, decoded.jti);
        const user = await User.findOne({ where: { id: decoded.sub, isActive: true } });
        if (!user) return error(res, 'User not found or deactivated', 401);

        if (!isSessionActive && !isProd && user.refreshTokenHash) {
            const hashes = user.refreshTokenHash.split('||').filter(Boolean);
            for (const h of hashes) {
                if (await bcrypt.compare(token, h)) {
                    isSessionActive = true;
                    break;
                }
            }
        }

        if (!isSessionActive) {
            return error(res, 'Session expired or invalidated. Please log in again.', 401);
        }

        // 2. Rotate session in Redis: Revoke old refresh token, generate new paired tokens
        await revokeSession(user.id, decoded.jti);

        const fullUser = await loadUserWithRoles(user.id);
        const roles = fullUser.Roles ? fullUser.Roles.map((r) => r.name) : [];
        const permissions = fullUser.Roles
            ? [...new Set(fullUser.Roles.flatMap((r) => (r.Permissions || []).map((p) => p.name)))]
            : [];

        const newAccessToken = signAccessToken(buildTokenPayload(fullUser, roles, permissions));
        const newRefreshToken = signRefreshToken({ sub: user.id });
        const newDecodedRefresh = verifyRefreshToken(newRefreshToken);

        await createSession(user.id, newDecodedRefresh.jti, {
            ip: req.ip,
            userAgent: req.headers['user-agent'],
        });

        res.cookie('refreshToken', newRefreshToken, getRefreshCookieOptions(true));

        // ── Fire refresh event → keep permission cache warm ────────────────────
        permissionEmitter.emit('user:refresh', { userId: user.id });

        return success(res, { accessToken: newAccessToken }, 'Token refreshed');
    } catch (err) {
        next(err);
    }
};

// ─── POST /api/auth/logout ────────────────────────────────────────────────────
const logout = async (req, res, next) => {
    try {
        const refreshToken = req.cookies?.refreshToken;

        // 1. Blacklist active access token in Redis
        if (req.tokenJti && req.tokenExp) {
            await blacklistAccessToken(req.tokenJti, req.tokenExp);
        }

        // 2. Revoke refresh token session in Redis
        if (refreshToken) {
            try {
                const decoded = verifyRefreshToken(refreshToken);
                if (decoded && decoded.jti) {
                    await revokeSession(decoded.sub, decoded.jti);
                }
            } catch {
                // Ignore expired token decoding error on logout
            }
        }

        if (req.user) {
            await User.update({ refreshTokenHash: null }, { where: { id: req.user.id } });
        }

        res.clearCookie('refreshToken', { path: '/api/auth' });

        // ── Fire logout event → bust permission cache ───────────────────────────
        if (req.user) {
            permissionEmitter.emit('user:logout', { userId: req.user.id });
            logger.info(`User logged out: ${req.user.userId}`);
        }

        return success(res, null, 'Logged out successfully');
    } catch (err) {
        next(err);
    }
};

// ─── POST /api/auth/logout-all ────────────────────────────────────────────────
const logoutAll = async (req, res, next) => {
    try {
        if (req.tokenJti && req.tokenExp) {
            await blacklistAccessToken(req.tokenJti, req.tokenExp);
        }

        await revokeAllUserSessions(req.user.id);
        await User.update({ refreshTokenHash: null }, { where: { id: req.user.id } });
        res.clearCookie('refreshToken', { path: '/api/auth' });
        permissionEmitter.emit('user:logout', { userId: req.user.id });
        return success(res, null, 'Logged out from all devices');
    } catch (err) {
        next(err);
    }
};

// ─── GET /api/auth/me ─────────────────────────────────────────────────────────
const me = async (req, res, next) => {
    try {
        const user = await loadUserWithRoles(req.user.id);
        if (!user) return error(res, 'User not found', 404);

        const roles = user.Roles ? user.Roles.map((r) => r.name) : [];
        const permissions = user.Roles
            ? [...new Set(user.Roles.flatMap((r) => (r.Permissions || []).map((p) => p.name)))]
            : [];

        return success(res, { user: user.toSafeJSON(), roles, permissions });
    } catch (err) {
        next(err);
    }
};

// ─── POST /api/auth/forgot-password ──────────────────────────────────────────
const forgotPassword = async (req, res, next) => {
    try {
        const rawIdentifier = (req.body.identifier || req.body.email || '').trim();
        if (!rawIdentifier) {
            return error(res, 'Username, email or mobile number is required', 422);
        }

        // Look up by email, userId (username), or phone
        const user = await User.findOne({
            where: {
                [Op.or]: [
                    { email: rawIdentifier.toLowerCase() },
                    { userId: rawIdentifier },
                    { phone: rawIdentifier },
                ],
                isActive: true,
            },
        });

        // If account does not exist, return an explicit 404 error message
        if (!user) {
            return error(
                res,
                'No account found. Check your username, email or mobile number and try again.',
                404
            );
        }

        // Security check: verify the user has a valid registered email address
        if (!user.email || !user.email.includes('@')) {
            return error(
                res,
                'This account does not have a verified email address associated for password reset. Please contact administration.',
                400
            );
        }

        const resetToken = signResetToken({ sub: user.id, email: user.email });
        const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5173').replace(/\/$/, '');
        const resetLink = `${frontendUrl}/reset-password?token=${resetToken}`;

        try {
            const { notifyPasswordReset } = await import('../services/notification.service.js');
            await notifyPasswordReset({
                email: user.email,
                phone: user.phone || null,
                resetLink,
            });
        } catch (emailErr) {
            logger.error(`[ForgotPassword] Failed to send email to ${user.email}: ${emailErr.message}`);
            return error(res, 'Failed to send password reset email. Please try again later.', 500);
        }

        return success(
            res,
            null,
            `Password reset link has been sent to your registered email address (${user.email.replace(/(.{2})(.*)(?=@)/, '$1***')}).`
        );
    } catch (err) {
        next(err);
    }
};

// ─── POST /api/auth/reset-password ───────────────────────────────────────────
const resetPassword = async (req, res, next) => {
    try {
        const { token, newPassword } = req.body;
        if (!token || !newPassword) {
            return error(res, 'Token and new password are required', 422);
        }

        if (newPassword.length < 6) {
            return error(res, 'Password must be at least 6 characters', 422);
        }

        let decoded;
        try {
            const { verifyResetToken } = await import('../utils/tokenUtils.js');
            decoded = verifyResetToken(token);
        } catch (err) {
            return error(res, 'Invalid or expired reset token', 400);
        }

        const user = await User.findByPk(decoded.sub);
        if (!user || !user.isActive) {
            return error(res, 'User not found or inactive', 404);
        }

        user.password = newPassword;
        user.refreshTokenHash = null; // Invalidate existing sessions in DB
        user.loginAttempts = 0;
        user.lockedUntil = null;
        await user.save();

        // Revoke all active Redis sessions
        await revokeAllUserSessions(user.id);

        logger.info(`[ResetPassword] Password reset successfully and sessions invalidated for user: ${user.userId}`);
        return success(res, null, 'Password reset successfully. You can now login with your new password.');
    } catch (err) {
        next(err);
    }
};

// In-memory OTP store (keyed by user.id) with 10-minute TTL and attempt limit
const otpStore = new Map();
const OTP_TTL_MS = 10 * 60 * 1000;

/**
 * POST /api/auth/request-otp
 * Generates and dispatches a 6-digit login OTP via Email/SMS (governed by SchoolConfig).
 */
const requestLoginOtp = async (req, res, next) => {
    try {
        const identifier = String(req.body.userId || req.body.identifier || '').trim();
        if (!identifier) return error(res, 'User ID, email, or phone is required', 400);

        const user = await findUserByIdentifier(identifier);

        // Always return generic success message to prevent user enumeration
        if (!user || !user.isActive) {
            return success(res, { channelLabel: 'Email / SMS' }, 'If the account is active, a 6-digit OTP has been sent.');
        }

        const { channelLabel } = await createAndSendLoginOtp(user, req);
        return success(res, { channelLabel }, 'If the account is active, a 6-digit OTP has been sent.');
    } catch (err) {
        next(err);
    }
};

/**
 * POST /api/auth/verify-otp
 * Verifies a 6-digit OTP and issues an authenticated JWT + refresh cookie session.
 */
const verifyLoginOtp = async (req, res, next) => {
    try {
        const identifier = String(req.body.userId || req.body.identifier || '').trim();
        const otp = String(req.body.otp || '').trim();
        const remember = Boolean(req.body.remember);

        if (!identifier || !otp) return error(res, 'User identifier and OTP are required', 400);

        const user = await findUserByIdentifier(identifier);
        if (!user || !user.isActive) return error(res, 'Invalid or expired OTP', 401);

        const record = otpStore.get(user.id);
        if (!record || record.expiresAt < Date.now()) {
            otpStore.delete(user.id);
            return error(res, 'OTP expired or not requested. Please request a new OTP.', 401);
        }

        if (record.attempts >= 5) {
            otpStore.delete(user.id);
            return error(res, 'Too many invalid OTP attempts. Please request a new OTP.', 429);
        }

        const candidateHash = crypto.createHash('sha256').update(otp).digest('hex');
        if (candidateHash !== record.otpHash) {
            record.attempts += 1;
            return error(res, 'Invalid OTP code', 401);
        }

        otpStore.delete(user.id);

        return issueAuthSession({
            req,
            res,
            user,
            remember,
            auditAction: 'AUTH_OTP_LOGIN_SUCCESS',
            message: 'OTP login successful',
        });
    } catch (err) {
        next(err);
    }
};

export { login, refresh, logout, logoutAll, me, forgotPassword, resetPassword, requestLoginOtp, verifyLoginOtp };

