'use strict';

export async function up({ context: queryInterface }) {
    const { Sequelize } = queryInterface.sequelize;
    const tables = await queryInterface.showAllTables();

    if (!tables.includes('parent_students')) {
        await queryInterface.createTable('parent_students', {
            id: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true },
            parent_user_id: {
                type: Sequelize.UUID,
                allowNull: false,
                references: { model: 'users', key: 'id' },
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
            relationship: { type: Sequelize.STRING(40), allowNull: false, defaultValue: 'Parent' },
            is_primary: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
            created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
            updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        });
        await queryInterface.addIndex('parent_students', ['parent_user_id', 'student_id'], { unique: true });
    }
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable('parent_students');
}
