'use strict';

export async function up({ context: queryInterface }) {
    const { Sequelize } = queryInterface.sequelize;
    const tables = await queryInterface.showAllTables();

    if (!tables.includes('student_siblings')) {
        await queryInterface.createTable('student_siblings', {
            id: { type: Sequelize.UUID, defaultValue: Sequelize.UUIDV4, primaryKey: true },
            student_id: {
                type: Sequelize.UUID,
                allowNull: false,
                references: { model: 'students', key: 'id' },
                onDelete: 'CASCADE',
                onUpdate: 'CASCADE',
            },
            sibling_id: {
                type: Sequelize.UUID,
                allowNull: false,
                references: { model: 'students', key: 'id' },
                onDelete: 'CASCADE',
                onUpdate: 'CASCADE',
            },
            relation: { type: Sequelize.STRING(40), allowNull: false, defaultValue: 'Sibling' },
            created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
            updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        });
        await queryInterface.addIndex('student_siblings', ['student_id', 'sibling_id'], { unique: true });
    }

    const appCols = await queryInterface.describeTable('admission_applications');
    if (!appCols.admission_fee_amount) {
        await queryInterface.addColumn('admission_applications', 'admission_fee_amount', {
            type: Sequelize.DECIMAL(10, 2),
            allowNull: false,
            defaultValue: 0,
        });
    }
    if (!appCols.admission_fee_status) {
        await queryInterface.addColumn('admission_applications', 'admission_fee_status', {
            type: Sequelize.ENUM('PENDING', 'PAID', 'WAIVED'),
            allowNull: false,
            defaultValue: 'PENDING',
        });
    }
    if (!appCols.admission_fee_paid_at) {
        await queryInterface.addColumn('admission_applications', 'admission_fee_paid_at', {
            type: Sequelize.DATE,
            allowNull: true,
        });
    }
    if (!appCols.admission_fee_mode) {
        await queryInterface.addColumn('admission_applications', 'admission_fee_mode', {
            type: Sequelize.STRING(40),
            allowNull: true,
        });
    }
    if (!appCols.admission_fee_ref) {
        await queryInterface.addColumn('admission_applications', 'admission_fee_ref', {
            type: Sequelize.STRING(100),
            allowNull: true,
        });
    }
    if (!appCols.converted_student_id) {
        await queryInterface.addColumn('admission_applications', 'converted_student_id', {
            type: Sequelize.UUID,
            allowNull: true,
        });
    }
}

export async function down({ context: queryInterface }) {
    await queryInterface.dropTable('student_siblings');
}
