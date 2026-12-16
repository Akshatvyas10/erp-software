'use strict';

import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const SalaryRevision = sequelize.define(
    'SalaryRevision',
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
        },
        teacherId: {
            type: DataTypes.UUID,
            allowNull: false,
            field: 'teacher_id',
        },
        effectiveMonth: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'effective_month',
            validate: { min: 1, max: 12 },
        },
        effectiveYear: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'effective_year',
            validate: { min: 2000, max: 2100 },
        },
        effectiveKey: {
            type: DataTypes.INTEGER,
            allowNull: false,
            field: 'effective_key',
            comment: 'YYYYMM sortable integer for chronological salary lookup',
        },
        salaryType: {
            type: DataTypes.ENUM('fixed_monthly', 'hourly'),
            allowNull: false,
            defaultValue: 'fixed_monthly',
            field: 'salary_type',
        },
        previousBasicSalary: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
            field: 'previous_basic_salary',
        },
        newBasicSalary: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            field: 'new_basic_salary',
        },
        newAllowances: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
            field: 'new_allowances',
        },
        newFixedDeductions: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
            field: 'new_fixed_deductions',
        },
        previousNetEstimate: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
            field: 'previous_net_estimate',
        },
        newNetEstimate: {
            type: DataTypes.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
            field: 'new_net_estimate',
        },
        reason: {
            type: DataTypes.STRING(120),
            allowNull: false,
            defaultValue: 'Annual Increment',
        },
        remarks: {
            type: DataTypes.TEXT,
            allowNull: true,
        },
        revisedBy: {
            type: DataTypes.UUID,
            allowNull: true,
            field: 'revised_by',
        },
    },
    {
        tableName: 'salary_revisions',
        timestamps: true,
        paranoid: true,
        underscored: true,
        indexes: [
            { fields: ['teacher_id', 'effective_key'] },
        ],
    }
);

export default SalaryRevision;
