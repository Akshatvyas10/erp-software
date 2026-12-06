'use strict';

import db from '../models/index.js';
import logger from '../utils/logger.js';

const { SystemAuditLog } = db;

/**
 * Records a structured audit log entry in PostgreSQL (system_audit_logs) and Winston.
 * Never throws on logging failure so primary business transactions remain resilient
 * unless a transaction is explicitly passed and fails.
 */
export async function recordAuditLog({
    actorUserId = null,
    action,
    entityType,
    entityId = null,
    academicYearId = null,
    summary = null,
    req = null,
    transaction = null,
}) {
    const ipAddress = req
        ? String(req.ip || req.headers?.['x-forwarded-for'] || '').slice(0, 64) || null
        : null;
    const userAgent = req
        ? String(req.headers?.['user-agent'] || '').slice(0, 255) || null
        : null;

    logger.info(`[Audit] ${action} on ${entityType}`, {
        actorUserId,
        entityId,
        academicYearId,
        summary,
    });

    try {
        await SystemAuditLog.create(
            {
                actorUserId,
                action,
                entityType,
                entityId: entityId ? String(entityId) : null,
                academicYearId,
                summary,
                ipAddress,
                userAgent,
            },
            transaction ? { transaction } : undefined
        );
    } catch (err) {
        logger.warn(`[Audit] Failed to persist SystemAuditLog for ${action}: ${err.message}`);
    }
}
