'use strict';

import { DataTypes } from 'sequelize';
import sequelize from '../config/database.js';

const StudentSibling = sequelize.define(
    'StudentSibling',
    {
        id: {
            type: DataTypes.UUID,
            defaultValue: DataTypes.UUIDV4,
            primaryKey: true,
        },
        studentId: {
            type: DataTypes.UUID,
            allowNull: false,
            field: 'student_id',
        },
        siblingId: {
            type: DataTypes.UUID,
            allowNull: false,
            field: 'sibling_id',
        },
        relation: {
            type: DataTypes.STRING(40),
            allowNull: false,
            defaultValue: 'Sibling',
        },
    },
    {
        tableName: 'student_siblings',
        timestamps: true,
        underscored: true,
        indexes: [
            { unique: true, fields: ['student_id', 'sibling_id'] },
        ],
    }
);

export default StudentSibling;
