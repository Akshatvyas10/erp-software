'use strict';

/**
 * Single-tenant alignment migration:
 * Drops unused nullable tenant_id columns and their indexes from the 9 core tables
 * so PostgreSQL matches the single-tenant Sequelize models 100%.
 */
const TABLES = [
    'school_configs',
    'users',
    'students',
    'teachers',
    'classrooms',
    'subjects',
    'academic_years',
    'student_invoices',
    'fee_payments',
];

export const up = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        for (const table of TABLES) {
            await queryInterface.sequelize.query(
                `DROP INDEX IF EXISTS "idx_${table}_tenant_id";`,
                { transaction }
            );
            await queryInterface.sequelize.query(
                `ALTER TABLE "${table}" DROP COLUMN IF EXISTS "tenant_id";`,
                { transaction }
            );
        }
    });
};

export const down = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        for (const table of TABLES) {
            await queryInterface.sequelize.query(
                `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "tenant_id" UUID;`,
                { transaction }
            );
            await queryInterface.sequelize.query(
                `CREATE INDEX IF NOT EXISTS "idx_${table}_tenant_id" ON "${table}" ("tenant_id");`,
                { transaction }
            );
        }
    });
};
