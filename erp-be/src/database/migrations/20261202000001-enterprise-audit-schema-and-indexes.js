'use strict';

/**
 * Migration: 20261202000001-enterprise-audit-schema-and-indexes.js
 * 1. Creates student_profile_correction_requests table formally (eliminating runtime .sync()).
 * 2. Adds multi-tenant foundation `tenant_id` column + index to core domain tables.
 * 3. Adds missing B-tree performance indexes across high-traffic student, user, homework, and fee tables.
 */
export const up = async (queryInterface, Sequelize, transaction) => {
    // 1. Formal table creation for student_profile_correction_requests
    await queryInterface.sequelize.query(`
        CREATE TABLE IF NOT EXISTS "student_profile_correction_requests" (
            "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            "student_id" UUID NOT NULL REFERENCES "students"("id") ON DELETE CASCADE ON UPDATE CASCADE,
            "requested_by_user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
            "academic_year_id" UUID REFERENCES "academic_years"("id") ON DELETE SET NULL ON UPDATE CASCADE,
            "requested_changes" JSONB NOT NULL,
            "reason" TEXT NOT NULL,
            "supporting_document_url" VARCHAR(255),
            "status" VARCHAR(20) NOT NULL DEFAULT 'PENDING',
            "reviewer_note" TEXT,
            "reviewed_by_user_id" UUID REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
            "reviewed_at" TIMESTAMP WITH TIME ZONE,
            "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
            "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
    `, { transaction });

    // 2. Multi-tenant foundation columns (`tenant_id`) on core tables
    const tenantTables = [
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

    for (const table of tenantTables) {
        await queryInterface.sequelize.query(`
            ALTER TABLE "${table}" ADD COLUMN IF NOT EXISTS "tenant_id" UUID;
            CREATE INDEX IF NOT EXISTS "idx_${table}_tenant_id" ON "${table}" ("tenant_id");
        `, { transaction });
    }

    // 3. High-traffic composite & lookup B-tree indexes
    await queryInterface.sequelize.query(`
        CREATE INDEX IF NOT EXISTS "idx_students_status" ON "students" ("status");
        CREATE INDEX IF NOT EXISTS "idx_students_guardian_email" ON "students" ("guardian_email");
        CREATE INDEX IF NOT EXISTS "idx_students_guardian_phone" ON "students" ("guardian_phone");
        CREATE INDEX IF NOT EXISTS "idx_students_grade_section" ON "students" ("grade", "section");
        CREATE INDEX IF NOT EXISTS "idx_users_is_active" ON "users" ("is_active");
        CREATE INDEX IF NOT EXISTS "idx_teachers_department" ON "teachers" ("department");
        CREATE INDEX IF NOT EXISTS "idx_homework_classroom_status" ON "homeworks" ("classroom_id", "status");
        CREATE INDEX IF NOT EXISTS "idx_admission_applications_status" ON "admission_applications" ("status");
        CREATE INDEX IF NOT EXISTS "idx_permission_audit_logs_target_user" ON "permission_audit_logs" ("target_user_id", "created_at");
        CREATE INDEX IF NOT EXISTS "idx_fee_payment_reversals_payment_id" ON "fee_payment_reversals" ("payment_id");
        CREATE INDEX IF NOT EXISTS "idx_correction_requests_student_status" ON "student_profile_correction_requests" ("student_id", "status");
        CREATE INDEX IF NOT EXISTS "idx_correction_requests_academic_year" ON "student_profile_correction_requests" ("academic_year_id");
    `, { transaction });
};

export const down = async (queryInterface, _Sequelize, transaction) => {
    await queryInterface.sequelize.query(`
        DROP INDEX IF EXISTS "idx_students_status";
        DROP INDEX IF EXISTS "idx_students_guardian_email";
        DROP INDEX IF EXISTS "idx_students_guardian_phone";
        DROP INDEX IF EXISTS "idx_students_grade_section";
        DROP INDEX IF EXISTS "idx_users_is_active";
        DROP INDEX IF EXISTS "idx_teachers_department";
        DROP INDEX IF EXISTS "idx_homework_classroom_status";
        DROP INDEX IF EXISTS "idx_admission_applications_status";
        DROP INDEX IF EXISTS "idx_permission_audit_logs_target_user";
        DROP INDEX IF EXISTS "idx_fee_payment_reversals_payment_id";
        DROP INDEX IF EXISTS "idx_correction_requests_student_status";
        DROP INDEX IF EXISTS "idx_correction_requests_academic_year";
    `, { transaction });
};
