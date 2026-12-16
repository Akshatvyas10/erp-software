'use strict';

export async function up({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
        ALTER TABLE "school_configs"
        ADD COLUMN IF NOT EXISTS "numbering_settings" JSONB DEFAULT '{"sequenceReset":"YEARLY","academicYearAutoRollover":false,"admission":{"format":"ADM-{YEAR}-{SEQ}","padding":4},"employee":{"format":"EMP-{YEAR}-{SEQ}","padding":4},"invoice":{"format":"INV-{SESSION}-{SEQ}","padding":4},"receipt":{"format":"RCP-{SESSION}-{SEQ}","padding":4},"certificate":{"format":"CERT-{YEAR}-{SEQ}","padding":4}}'::jsonb;
    `);
}

export async function down({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
        ALTER TABLE "school_configs"
        DROP COLUMN IF EXISTS "numbering_settings";
    `);
}
