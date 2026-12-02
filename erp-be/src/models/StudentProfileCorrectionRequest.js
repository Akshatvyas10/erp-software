'use strict';

import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

/**
 * StudentProfileCorrectionRequest Model
 * Tracks all student/parent requests to correct or sync ID card and student master data.
 * Maintains full change history, previous vs requested values, reviewer status, and audit timestamps.
 */
const StudentProfileCorrectionRequest = sequelize.define(
    'StudentProfileCorrectionRequest',
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
            allowNull: false,
        },
        studentId: {
            type: DataTypes.UUID,
            allowNull: false,
            field: 'student_id',
            references: { model: 'students', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
        },
        requestedByUserId: {
            type: DataTypes.UUID,
            allowNull: false,
            field: 'requested_by_user_id',
            references: { model: 'users', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'CASCADE',
        },
        academicYearId: {
            type: DataTypes.UUID,
            allowNull: true,
            field: 'academic_year_id',
            references: { model: 'academic_years', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL',
        },
        /**
         * Key-value map of changed fields:
         * {
         *   bloodGroup: { currentValue: 'O+', requestedValue: 'B+' }
         * }
         */
        requestedChanges: {
            type: DataTypes.JSONB,
            allowNull: false,
            field: 'requested_changes',
        },
        reason: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        supportingDocumentUrl: {
            type: DataTypes.STRING,
            allowNull: true,
            field: 'supporting_document_url',
        },
        status: {
            type: DataTypes.ENUM('PENDING', 'APPROVED', 'REJECTED'),
            defaultValue: 'PENDING',
            allowNull: false,
        },
        reviewerNote: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'reviewer_note',
        },
        reviewedByUserId: {
            type: DataTypes.UUID,
            allowNull: true,
            field: 'reviewed_by_user_id',
            references: { model: 'users', key: 'id' },
            onUpdate: 'CASCADE',
            onDelete: 'SET NULL',
        },
        reviewedAt: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'reviewed_at',
        },
    },
    {
        tableName: 'student_profile_correction_requests',
        timestamps: true,
        underscored: true,
        indexes: [
            { fields: ['student_id'] },
            { fields: ['status'] },
            { fields: ['academic_year_id'] },
            { fields: ['requested_by_user_id'] },
        ],
    }
);

export default StudentProfileCorrectionRequest;
export { StudentProfileCorrectionRequest };

