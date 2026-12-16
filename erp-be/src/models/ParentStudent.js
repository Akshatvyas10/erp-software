'use strict';

import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const ParentStudent = sequelize.define(
    'ParentStudent',
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
        },
        parentUserId: {
            type: DataTypes.UUID,
            allowNull: false,
            field: 'parent_user_id',
        },
        studentId: {
            type: DataTypes.UUID,
            allowNull: false,
            field: 'student_id',
        },
        relationship: {
            type: DataTypes.STRING(40),
            allowNull: false,
            defaultValue: 'Parent',
        },
        isPrimary: {
            type: DataTypes.BOOLEAN,
            allowNull: false,
            defaultValue: true,
            field: 'is_primary',
        },
    },
    {
        tableName: 'parent_students',
        timestamps: true,
        underscored: true,
        indexes: [
            { unique: true, fields: ['parent_user_id', 'student_id'] },
        ],
    }
);

export default ParentStudent;
