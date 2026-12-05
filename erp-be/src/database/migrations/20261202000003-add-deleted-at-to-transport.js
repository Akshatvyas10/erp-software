'use strict';

/**
 * Adds deleted_at column to transport_vehicles and transport_routes
 * to align with Sequelize global paranoid: true soft-delete configuration.
 */
export const up = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        await queryInterface.sequelize.query(
            'ALTER TABLE "transport_vehicles" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP WITH TIME ZONE;',
            { transaction }
        );
        await queryInterface.sequelize.query(
            'ALTER TABLE "transport_routes" ADD COLUMN IF NOT EXISTS "deleted_at" TIMESTAMP WITH TIME ZONE;',
            { transaction }
        );
    });
};

export const down = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        await queryInterface.sequelize.query(
            'ALTER TABLE "transport_vehicles" DROP COLUMN IF EXISTS "deleted_at";',
            { transaction }
        );
        await queryInterface.sequelize.query(
            'ALTER TABLE "transport_routes" DROP COLUMN IF EXISTS "deleted_at";',
            { transaction }
        );
    });
};
