'use strict';

export async function up({ context: queryInterface }) {
    const { Sequelize } = queryInterface.sequelize;
    const tables = await queryInterface.showAllTables();
    if (!tables.includes('salary_revisions')) {
        await queryInterface.createTable('salary_revisions', {
            id: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true },
            teacher_id: {
                type: Sequelize.UUID,
                allowNull: false,
                references: { model: 'teachers', key: 'id' },
                onDelete: 'CASCADE',
                onUpdate: 'CASCADE',
            },
            effective_month: { type: Sequelize.INTEGER, allowNull: false },
            effective_year: { type: Sequelize.INTEGER, allowNull: false },
            effective_key: { type: Sequelize.INTEGER, allowNull: false },
            salary_type: { type: Sequelize.ENUM('fixed_monthly', 'hourly'), allowNull: false, defaultValue: 'fixed_monthly' },
            previous_basic_salary: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
            new_basic_salary: { type: Sequelize.DECIMAL(10, 2), allowNull: false },
            new_allowances: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
            new_fixed_deductions: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
            previous_net_estimate: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
            new_net_estimate: { type: Sequelize.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
            reason: { type: Sequelize.STRING(120), allowNull: false, defaultValue: 'Annual Increment' },
            remarks: { type: Sequelize.TEXT, allowNull: true },
            revised_by: {
                type: Sequelize.UUID,
                allowNull: true,
                references: { model: 'users', key: 'id' },
                onDelete: 'SET NULL',
                onUpdate: 'CASCADE',
            },
            created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
            updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
            deleted_at: { type: Sequelize.DATE, allowNull: true },
        });
        await queryInterface.addIndex('salary_revisions', ['teacher_id', 'effective_key']);
    }
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable('salary_revisions');
}
