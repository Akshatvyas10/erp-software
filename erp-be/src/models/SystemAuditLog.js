'use strict';

import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const SystemAuditLog = sequelize.define('SystemAuditLog', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
    },
    actorUserId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'actor_user_id',
    },
    action: {
        type: DataTypes.STRING(80),
        allowNull: false,
    },
    entityType: {
        type: DataTypes.STRING(80),
        allowNull: false,
        field: 'entity_type',
    },
    entityId: {
        type: DataTypes.STRING(80),
        allowNull: true,
        field: 'entity_id',
    },
    academicYearId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'academic_year_id',
    },
    summary: {
        type: DataTypes.JSONB,
        allowNull: true,
    },
    ipAddress: {
        type: DataTypes.STRING(64),
        allowNull: true,
        field: 'ip_address',
    },
    userAgent: {
        type: DataTypes.STRING(255),
        allowNull: true,
        field: 'user_agent',
    },
}, {
    tableName: 'system_audit_logs',
    timestamps: true,
    updatedAt: false,
    underscored: true,
    indexes: [
        { fields: ['actor_user_id'] },
        { fields: ['entity_type', 'entity_id'] },
        { fields: ['academic_year_id'] },
        { fields: ['created_at'] },
    ],
});

export default SystemAuditLog;
