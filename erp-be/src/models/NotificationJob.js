import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const NotificationJob = sequelize.define(
    'NotificationJob',
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
        },
        academicYearId: {
            type: DataTypes.UUID,
            allowNull: true,
            field: 'academic_year_id',
        },
        featureKey: {
            type: DataTypes.STRING(60),
            allowNull: false,
            defaultValue: 'CALENDAR_EVENTS',
            field: 'feature_key',
        },
        title: {
            type: DataTypes.STRING(200),
            allowNull: false,
        },
        message: {
            type: DataTypes.TEXT,
            allowNull: false,
        },
        channels: {
            type: DataTypes.STRING(40),
            allowNull: false,
            defaultValue: 'EMAIL',
        },
        sendEmail: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true,
            field: 'send_email',
        },
        sendSms: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            field: 'send_sms',
        },
        mode: {
            type: DataTypes.ENUM('SINGLE_STUDENT', 'BULK'),
            allowNull: false,
            defaultValue: 'BULK',
        },
        targetAudience: {
            type: DataTypes.STRING(30),
            allowNull: false,
            defaultValue: 'ALL',
            field: 'target_audience',
        },
        targetClassId: {
            type: DataTypes.UUID,
            allowNull: true,
            field: 'target_class_id',
        },
        studentId: {
            type: DataTypes.UUID,
            allowNull: true,
            field: 'student_id',
        },
        recipientSummary: {
            type: DataTypes.STRING(255),
            allowNull: true,
            field: 'recipient_summary',
        },
        totalRecipients: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: 'total_recipients',
        },
        sentCount: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: 'sent_count',
        },
        failedCount: {
            type: DataTypes.INTEGER,
            allowNull: false,
            defaultValue: 0,
            field: 'failed_count',
        },
        channelStats: {
            type: DataTypes.JSONB,
            allowNull: true,
            defaultValue: {},
            field: 'channel_stats',
        },
        status: {
            type: DataTypes.ENUM(
                'SCHEDULED',
                'QUEUED',
                'PROCESSING',
                'SENT',
                'PARTIAL',
                'FAILED',
                'CANCELED'
            ),
            allowNull: false,
            defaultValue: 'QUEUED',
        },
        scheduledFor: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'scheduled_for',
        },
        sentAt: {
            type: DataTypes.DATE,
            allowNull: true,
            field: 'sent_at',
        },
        bullJobId: {
            type: DataTypes.STRING(120),
            allowNull: true,
            field: 'bull_job_id',
        },
        errorSummary: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'error_summary',
        },
        isUrgent: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: false,
            field: 'is_urgent',
        },
        createdById: {
            type: DataTypes.UUID,
            allowNull: true,
            field: 'created_by_id',
        },
    },
    {
        tableName: 'notification_jobs',
        timestamps: true,
        underscored: true,
    }
);

export default NotificationJob;
