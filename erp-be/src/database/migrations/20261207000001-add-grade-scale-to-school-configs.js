'use strict';

/**
 * Adds grade_scale JSONB column to school_configs to support configurable
 * database-backed letter grade scales in examinations and report cards.
 */
export const up = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        await queryInterface.sequelize.query(
            'ALTER TABLE "school_configs" ADD COLUMN IF NOT EXISTS "grade_scale" JSONB DEFAULT NULL;',
            { transaction }
        );
    });
};

export const down = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        await queryInterface.sequelize.query(
            'ALTER TABLE "school_configs" DROP COLUMN IF EXISTS "grade_scale";',
            { transaction }
        );
    });
};
