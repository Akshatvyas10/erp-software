'use strict';

/** @type {import('sequelize-cli').Migration} */
export default {
    async up(queryInterface, Sequelize) {
        // Ensure student_invoice_installments table exists first
        await queryInterface.sequelize.query(`
            CREATE TABLE IF NOT EXISTS "student_invoice_installments" (
                "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
                "student_invoice_id" UUID NOT NULL REFERENCES "student_invoices"("id") ON DELETE CASCADE,
                "installment_number" INTEGER NOT NULL DEFAULT 1,
                "title" VARCHAR(120) NOT NULL,
                "due_date" DATE NOT NULL,
                "base_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                "late_fine_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                "waived_fine_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                "total_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                "paid_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                "balance_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                "status" VARCHAR(25) NOT NULL DEFAULT 'PENDING',
                "fine_waived_by_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
                "fine_waived_at" TIMESTAMPTZ,
                "fine_waive_reason" VARCHAR(255),
                "notes" TEXT,
                "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                "deleted_at" TIMESTAMPTZ
            );
        `);

        // Ensure fee_reminder_logs has installment columns
        await queryInterface.sequelize.query(`
            ALTER TABLE "fee_reminder_logs" 
            ADD COLUMN IF NOT EXISTS "installment_number" INTEGER;
        `);

        await queryInterface.sequelize.query(`
            ALTER TABLE "fee_reminder_logs" 
            ADD COLUMN IF NOT EXISTS "installment_id" UUID REFERENCES "student_invoice_installments"("id") ON DELETE SET NULL;
        `);
    },

    async down(queryInterface, Sequelize) {
        await queryInterface.sequelize.query(`
            ALTER TABLE "fee_reminder_logs" 
            DROP COLUMN IF EXISTS "installment_id";
        `);
        await queryInterface.sequelize.query(`
            ALTER TABLE "fee_reminder_logs" 
            DROP COLUMN IF EXISTS "installment_number";
        `);
    }
};

