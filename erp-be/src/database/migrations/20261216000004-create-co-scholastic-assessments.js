'use strict';

export async function up({ context: queryInterface }) {
    const { Sequelize } = queryInterface.sequelize;
    const tables = await queryInterface.showAllTables();

    if (!tables.includes('co_scholastic_assessments')) {
        await queryInterface.createTable('co_scholastic_assessments', {
            id: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true },
            exam_schedule_id: {
                type: Sequelize.UUID,
                allowNull: false,
                references: { model: 'exam_schedules', key: 'id' },
                onDelete: 'CASCADE',
                onUpdate: 'CASCADE',
            },
            student_id: {
                type: Sequelize.UUID,
                allowNull: false,
                references: { model: 'students', key: 'id' },
                onDelete: 'CASCADE',
                onUpdate: 'CASCADE',
            },
            work_education: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'A' },
            art_education: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'A' },
            health_physical: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'A' },
            discipline: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'A' },
            attitude_values: { type: Sequelize.STRING(10), allowNull: false, defaultValue: 'A' },
            teacher_remarks: { type: Sequelize.TEXT, allowNull: true },
            updated_by: {
                type: Sequelize.UUID,
                allowNull: true,
                references: { model: 'users', key: 'id' },
                onDelete: 'SET NULL',
                onUpdate: 'CASCADE',
            },
            created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
            updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        });
        await queryInterface.addIndex('co_scholastic_assessments', ['exam_schedule_id', 'student_id'], { unique: true });
    }
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable('co_scholastic_assessments');
}
