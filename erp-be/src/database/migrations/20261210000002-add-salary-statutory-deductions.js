'use strict';

export async function up({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
        ALTER TABLE "school_configs"
        ADD COLUMN IF NOT EXISTS "statutory_deductions" JSONB DEFAULT '{"pfEnabled":false,"pfPercent":12,"pfWageCap":15000,"esiEnabled":false,"esiPercent":0.75,"esiGrossCeiling":21000,"ptEnabled":false,"ptAmount":200,"ptMinGross":15000,"tdsEnabled":false,"tdsPercent":0}'::jsonb;

        ALTER TABLE "salary_slips"
        ADD COLUMN IF NOT EXISTS "pf_deduction" DECIMAL(12, 2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "esi_deduction" DECIMAL(12, 2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "tds_deduction" DECIMAL(12, 2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "professional_tax" DECIMAL(12, 2) NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS "statutory_breakdown" JSONB DEFAULT '{}'::jsonb;
    `);
}

export async function down({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
        ALTER TABLE "school_configs"
        DROP COLUMN IF EXISTS "statutory_deductions";

        ALTER TABLE "salary_slips"
        DROP COLUMN IF EXISTS "pf_deduction",
        DROP COLUMN IF EXISTS "esi_deduction",
        DROP COLUMN IF EXISTS "tds_deduction",
        DROP COLUMN IF EXISTS "professional_tax",
        DROP COLUMN IF EXISTS "statutory_breakdown";
    `);
}
