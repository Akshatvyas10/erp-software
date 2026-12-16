'use strict';

export async function up({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
        ALTER TABLE "school_configs"
        ADD COLUMN IF NOT EXISTS "sms_enabled" BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "email_enabled" BOOLEAN NOT NULL DEFAULT true,
        ADD COLUMN IF NOT EXISTS "sms_settings" JSONB DEFAULT '{"provider":"LOG","senderId":"","baseUrl":"","apiKey":"","dltEntityId":""}'::jsonb,
        ADD COLUMN IF NOT EXISTS "notification_feature_toggles" JSONB DEFAULT '{"CALENDAR_EVENTS":{"email":true,"sms":false},"FEE_RECEIPT":{"email":true,"sms":true},"FEE_REMINDER":{"email":true,"sms":true},"STUDENT_ABSENCE":{"email":true,"sms":true},"LEAVE_STATUS":{"email":true,"sms":true},"ADMISSION_STATUS":{"email":true,"sms":true},"EXAM_PUBLISH":{"email":true,"sms":false},"HOMEWORK_ASSIGNED":{"email":true,"sms":false},"SALARY_SLIP":{"email":true,"sms":false},"AUTH_OTP_RESET":{"email":true,"sms":true},"WELCOME_CREDENTIALS":{"email":true,"sms":false},"REQUEST_ACCESS":{"email":true,"sms":false}}'::jsonb;
    `);
    await queryInterface.sequelize.query(`
        ALTER TABLE "calendar_events"
        ADD COLUMN IF NOT EXISTS "send_sms" BOOLEAN NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS "send_email" BOOLEAN NOT NULL DEFAULT true;
    `);
}

export async function down({ context: queryInterface }) {
    await queryInterface.sequelize.query(`
        ALTER TABLE "school_configs"
        DROP COLUMN IF EXISTS "sms_enabled",
        DROP COLUMN IF EXISTS "email_enabled",
        DROP COLUMN IF EXISTS "sms_settings";
    `);
}
