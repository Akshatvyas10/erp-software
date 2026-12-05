'use strict';

/**
 * Academic Session Scoping & RBAC Migration:
 * 1. Adds nullable academic_year_id FK + B-tree index to classrooms, classroom_students,
 *    homeworks, timetables, and calendar_events.
 * 2. Backfills existing rows to the current academic year (is_current = true, or latest).
 * 3. Idempotently seeds granular academic_session:* permissions and grants them to super_admin.
 */
const SESSION_TABLES = [
    'classrooms',
    'classroom_students',
    'homeworks',
    'timetables',
    'calendar_events',
];

const PERMISSIONS = [
    { name: 'academic_session:create', resource: 'academic_session', action: 'create', description: 'Create new academic sessions' },
    { name: 'academic_session:status_update', resource: 'academic_session', action: 'status_update', description: 'Activate or update academic session status' },
    { name: 'academic_session:view_previous', resource: 'academic_session', action: 'view_previous', description: 'Switch to and view historical academic sessions' },
    { name: 'academic_session:delete', resource: 'academic_session', action: 'delete', description: 'Delete eligible dependency-free academic sessions' },
];

export const up = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        for (const table of SESSION_TABLES) {
            await queryInterface.sequelize.query(
                `ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "academic_year_id" UUID REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE;`,
                { transaction }
            );
            await queryInterface.sequelize.query(
                `CREATE INDEX IF NOT EXISTS "idx_${table}_academic_year_id" ON "${table}" ("academic_year_id");`,
                { transaction }
            );
        }

        // Backfill existing rows to current academic year (fallback to most recent if none marked current)
        const [years] = await queryInterface.sequelize.query(
            `SELECT "id" FROM "academic_years" WHERE "deleted_at" IS NULL ORDER BY "is_current" DESC, "start_date" DESC LIMIT 1;`,
            { transaction }
        );

        if (years.length > 0) {
            const currentYearId = years[0].id;
            for (const table of SESSION_TABLES) {
                await queryInterface.sequelize.query(
                    `UPDATE "${table}" SET "academic_year_id" = :currentYearId WHERE "academic_year_id" IS NULL;`,
                    { replacements: { currentYearId }, transaction }
                );
            }
        }

        // Seed granular academic_session:* permissions idempotently
        for (const p of PERMISSIONS) {
            await queryInterface.sequelize.query(
                `INSERT INTO "permissions" ("name", "resource", "action", "description", "created_at", "updated_at")
                 SELECT :name, :resource, :action, :description, NOW(), NOW()
                 WHERE NOT EXISTS (SELECT 1 FROM "permissions" WHERE "name" = :name);`,
                { replacements: p, transaction }
            );
        }

        // Grant new permissions to super_admin role
        await queryInterface.sequelize.query(
            `INSERT INTO "role_permissions" ("role_id", "permission_id")
             SELECT r."id", p."id"
             FROM "roles" r
             CROSS JOIN "permissions" p
             WHERE LOWER(r."name") IN ('super_admin', 'super admin')
               AND p."name" IN ('academic_session:create', 'academic_session:status_update', 'academic_session:view_previous', 'academic_session:delete')
               AND NOT EXISTS (
                   SELECT 1 FROM "role_permissions" rp WHERE rp."role_id" = r."id" AND rp."permission_id" = p."id"
               );`,
            { transaction }
        );
    });
};

export const down = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        for (const table of SESSION_TABLES) {
            await queryInterface.sequelize.query(
                `DROP INDEX IF EXISTS "idx_${table}_academic_year_id";`,
                { transaction }
            );
            await queryInterface.sequelize.query(
                `ALTER TABLE "${table}" DROP COLUMN IF EXISTS "academic_year_id";`,
                { transaction }
            );
        }
    });
};
