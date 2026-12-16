'use strict';

import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const CoScholasticAssessment = sequelize.define(
    'CoScholasticAssessment',
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
        },
        examScheduleId: {
            type: DataTypes.UUID,
            allowNull: false,
            field: 'exam_schedule_id',
        },
        studentId: {
            type: DataTypes.UUID,
            allowNull: false,
            field: 'student_id',
        },
        workEducation: {
            type: DataTypes.STRING(10),
            allowNull: false,
            defaultValue: 'A',
            field: 'work_education',
        },
        artEducation: {
            type: DataTypes.STRING(10),
            allowNull: false,
            defaultValue: 'A',
            field: 'art_education',
        },
        healthPhysical: {
            type: DataTypes.STRING(10),
            allowNull: false,
            defaultValue: 'A',
            field: 'health_physical',
        },
        discipline: {
            type: DataTypes.STRING(10),
            allowNull: false,
            defaultValue: 'A',
            field: 'discipline',
        },
        attitudeValues: {
            type: DataTypes.STRING(10),
            allowNull: false,
            defaultValue: 'A',
            field: 'attitude_values',
        },
        teacherRemarks: {
            type: DataTypes.TEXT,
            allowNull: true,
            field: 'teacher_remarks',
        },
        updatedBy: {
            type: DataTypes.UUID,
            allowNull: true,
            field: 'updated_by',
        },
    },
    {
        tableName: 'co_scholastic_assessments',
        timestamps: true,
        underscored: true,
        indexes: [
            { unique: true, fields: ['exam_schedule_id', 'student_id'] },
        ],
    }
);

export default CoScholasticAssessment;
