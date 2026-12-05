import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const StudentConcession = sequelize.define('StudentConcession', {
    id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
    },
    studentId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'student_id',
        references: { model: 'students', key: 'id' },
    },
    academicYearId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'academic_year_id',
        references: { model: 'academic_years', key: 'id' },
    },
    feeHeadId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'fee_head_id',
        references: { model: 'fee_heads', key: 'id' },
    },
    discountType: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: 'PERCENTAGE',
        field: 'discount_type',
    },
    discountValue: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0.00,
        field: 'discount_value',
    },
    status: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: 'PENDING',
    },
    reason: {
        type: DataTypes.STRING(255),
        allowNull: false,
    },
    requestedById: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'requested_by_id',
        references: { model: 'users', key: 'id' },
    },
    approvedById: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'approved_by_id',
        references: { model: 'users', key: 'id' },
    },
    approvedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'approved_at',
    },
}, {
    tableName: 'student_concessions',
    timestamps: true,
    paranoid: true,
    underscored: true,
});

export default StudentConcession;
