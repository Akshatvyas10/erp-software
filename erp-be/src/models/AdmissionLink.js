import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const AdmissionLink = sequelize.define('AdmissionLink', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
    },
    token: {
        type: DataTypes.STRING(255),
        allowNull: false,
    },
    classroomId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'classroom_id',
        references: { model: 'classrooms', key: 'id' },
    },
    createdById: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'created_by_id',
        references: { model: 'users', key: 'id' },
    },
    expiresAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'expires_at',
    },
    maxSubmissions: {
        type: DataTypes.INTEGER,
        allowNull: true,
        field: 'max_submissions',
    },
    submissionCount: {
        type: DataTypes.INTEGER,
        defaultValue: 0,
        field: 'submission_count',
    },
    isActive: {
        type: DataTypes.BOOLEAN,
        defaultValue: true,
        field: 'is_active',
    },
}, {
    tableName: 'admission_links',
    timestamps: true,
    paranoid: true,
    underscored: true,
});

export default AdmissionLink;
