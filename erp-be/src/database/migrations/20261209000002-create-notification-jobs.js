'use strict';

export async function up({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
        DO $$ BEGIN
            CREATE TYPE "enum_notification_jobs_mode" AS ENUM ('SINGLE_STUDENT', 'BULK');
        EXCEPTION WHEN duplicate_object THEN null; END $$;

        DO $$ BEGIN
            CREATE TYPE "enum_notification_jobs_status" AS ENUM (
                'SCHEDULED', 'QUEUED', 'PROCESSING', 'SENT', 'PARTIAL', 'FAILED', 'CANCELED'
            );
        EXCEPTION WHEN duplicate_object THEN null; END $$;

        CREATE TABLE IF NOT EXISTS "notification_jobs" (
            "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            "academic_year_id" UUID NULL,
            "feature_key" VARCHAR(60) NOT NULL DEFAULT 'CALENDAR_EVENTS',
            "title" VARCHAR(200) NOT NULL,
            "message" TEXT NOT NULL,
            "channels" VARCHAR(40) NOT NULL DEFAULT 'EMAIL',
            "send_email" BOOLEAN NOT NULL DEFAULT true,
            "send_sms" BOOLEAN NOT NULL DEFAULT false,
            "mode" "enum_notification_jobs_mode" NOT NULL DEFAULT 'BULK',
            "target_audience" VARCHAR(30) NOT NULL DEFAULT 'ALL',
            "target_class_id" UUID NULL,
            "student_id" UUID NULL,
            "recipient_summary" VARCHAR(255) NULL,
            "total_recipients" INTEGER NOT NULL DEFAULT 0,
            "sent_count" INTEGER NOT NULL DEFAULT 0,
            "failed_count" INTEGER NOT NULL DEFAULT 0,
            "channel_stats" JSONB DEFAULT '{}'::jsonb,
            "status" "enum_notification_jobs_status" NOT NULL DEFAULT 'QUEUED',
            "scheduled_for" TIMESTAMPTZ NULL,
            "sent_at" TIMESTAMPTZ NULL,
            "bull_job_id" VARCHAR(120) NULL,
            "error_summary" TEXT NULL,
            "is_urgent" BOOLEAN NOT NULL DEFAULT false,
            "created_by_id" UUID NULL,
            "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE INDEX IF NOT EXISTS "idx_notification_jobs_session_status"
            ON "notification_jobs" ("academic_year_id", "status");
        CREATE INDEX IF NOT EXISTS "idx_notification_jobs_scheduled_for"
            ON "notification_jobs" ("scheduled_for");
    `);
}

export async function down({ context: queryInterface }) {
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS "notification_jobs";`);
}
