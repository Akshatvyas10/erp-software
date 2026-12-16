'use strict';

import db from '../models/index.js';
import logger from '../utils/logger.js';
import { decryptSecret } from '../utils/secretCrypto.js';
import { enqueueSmsJob } from '../queues/sms.queue.js';

const { SchoolConfig } = db;

/**
 * Normalizes Indian mobile numbers to E.164 (+91XXXXXXXXXX) and 12-digit (91XXXXXXXXXX).
 * Returns null if the number is invalid.
 */
export const normalizeIndianPhone = (rawPhone) => {
    if (!rawPhone) return null;
    const digitsOnly = String(rawPhone).replace(/\D/g, '');

    let tenDigit = null;
    if (digitsOnly.length === 10 && /^[6-9]\d{9}$/.test(digitsOnly)) {
        tenDigit = digitsOnly;
    } else if (digitsOnly.length === 11 && digitsOnly.startsWith('0') && /^[6-9]\d{9}$/.test(digitsOnly.slice(1))) {
        tenDigit = digitsOnly.slice(1);
    } else if (digitsOnly.length === 12 && digitsOnly.startsWith('91') && /^[6-9]\d{9}$/.test(digitsOnly.slice(2))) {
        tenDigit = digitsOnly.slice(2);
    }

    if (!tenDigit) {
        return null;
    }

    return {
        e164: `+91${tenDigit}`,
        digits: `91${tenDigit}`,
        tenDigit,
    };
};

/**
 * Resolves SMS gateway configuration from SchoolConfig with .env fallback.
 * Never logs or exposes API keys.
 */
const resolveSmsConfig = async () => {
    try {
        const config = await SchoolConfig.findOne({
            attributes: ['smsSettings'],
            raw: true,
        });
        const dbSms = config?.smsSettings || {};
        return {
            provider: dbSms.provider || process.env.SMS_PROVIDER || 'LOG',
            senderId: dbSms.senderId || process.env.SMS_SENDER_ID || 'SCHERP',
            baseUrl: dbSms.baseUrl || process.env.SMS_BASE_URL || '',
            apiKey: decryptSecret(dbSms.apiKey) || process.env.SMS_API_KEY || '',
            dltEntityId: dbSms.dltEntityId || process.env.SMS_DLT_ENTITY_ID || '',
            dltTemplates: dbSms.dltTemplates || {},
        };
    } catch {
        return {
            provider: process.env.SMS_PROVIDER || 'LOG',
            senderId: process.env.SMS_SENDER_ID || 'SCHERP',
            baseUrl: process.env.SMS_BASE_URL || '',
            apiKey: process.env.SMS_API_KEY || '',
            dltEntityId: process.env.SMS_DLT_ENTITY_ID || '',
            dltTemplates: {},
        };
    }
};

/**
 * Dispatches an SMS directly using the configured provider (LOG | MSG91 | TWILIO).
 */
export const sendSmsDirect = async ({ to, message, templateId = null, featureKey = null }) => {
    if (!to || !message) {
        return { skipped: true, reason: 'MISSING_PHONE_OR_MESSAGE' };
    }

    const normalized = normalizeIndianPhone(to);
    if (!normalized) {
        return { skipped: true, reason: 'INVALID_PHONE_NUMBER' };
    }

    const cfg = await resolveSmsConfig();
    const provider = String(cfg.provider || 'LOG').toUpperCase();
    const resolvedTemplateId = templateId || (featureKey ? cfg.dltTemplates?.[featureKey] : null) || null;

    if (provider === 'LOG' || !cfg.apiKey) {
        logger.info(
            `[SMS:${provider}] To=${normalized.e164} Sender=${cfg.senderId}${
                resolvedTemplateId ? ` Template=${resolvedTemplateId}` : ''
            } | ${message}`
        );
        return {
            dispatched: 'logged',
            provider,
            senderId: cfg.senderId,
            to: normalized.e164,
        };
    }

    if (provider === 'MSG91') {
        const endpoint = cfg.baseUrl || 'https://control.msg91.com/api/v5/flow/';
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                authkey: cfg.apiKey,
            },
            body: JSON.stringify({
                sender: cfg.senderId,
                ...(resolvedTemplateId ? { template_id: resolvedTemplateId } : {}),
                ...(cfg.dltEntityId ? { DLT_TE_ID: cfg.dltEntityId } : {}),
                mobiles: normalized.digits,
                message,
            }),
        });
        if (!res.ok) {
            throw new Error(`MSG91 responded with status ${res.status}`);
        }
        return { dispatched: 'sent', provider: 'MSG91', senderId: cfg.senderId, to: normalized.e164 };
    }

    if (provider === 'TWILIO') {
        if (!cfg.baseUrl) {
            throw new Error('Twilio baseUrl (Account Messages endpoint) is required');
        }
        const params = new URLSearchParams({
            To: normalized.e164,
            From: cfg.senderId,
            Body: message,
        });
        const res = await fetch(cfg.baseUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                Authorization: `Basic ${Buffer.from(cfg.apiKey).toString('base64')}`,
            },
            body: params.toString(),
        });
        if (!res.ok) {
            throw new Error(`Twilio responded with status ${res.status}`);
        }
        return { dispatched: 'sent', provider: 'TWILIO', senderId: cfg.senderId, to: normalized.e164 };
    }

    logger.info(`[SMS:${provider}] To=${normalized.e164} | ${message}`);
    return { dispatched: 'logged', provider, to: normalized.e164 };
};

/**
 * Enqueues SMS into BullMQ when Redis is available, with direct fallback.
 */
export const dispatchSms = async ({ to, message, templateId = null, featureKey = null }) => {
    const normalized = normalizeIndianPhone(to);
    if (!normalized) {
        return { skipped: true, reason: 'INVALID_PHONE_NUMBER' };
    }

    const payload = { to: normalized.e164, message, templateId, featureKey };
    const queued = await enqueueSmsJob(featureKey || 'SMS_DISPATCH', payload);
    if (queued) {
        return { dispatched: 'queued', to: normalized.e164 };
    }
    return sendSmsDirect(payload);
};
