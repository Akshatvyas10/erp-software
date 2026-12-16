'use strict';

export async function up({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
        ALTER TABLE "salary_slips"
        ADD COLUMN IF NOT EXISTS "paid_from_account" JSONB DEFAULT NULL;
    `);
}

export async function down({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
        ALTER TABLE "salary_slips"
        DROP COLUMN IF EXISTS "paid_from_account";
    `);
}
