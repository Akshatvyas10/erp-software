'use strict';

/**
 * Final database hardening migration:
 * Adds idempotent B-tree indexes on foreign keys and high-frequency filter columns
 * for School Reset, Fees, Admissions, Homework, Exams, and Student Portal queries.
 */
export const up = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        const indexes = [
            'CREATE INDEX IF NOT EXISTS idx_admission_links_token ON admission_links (token);',
            'CREATE INDEX IF NOT EXISTS idx_admission_links_classroom ON admission_links (classroom_id);',
            'CREATE INDEX IF NOT EXISTS idx_student_concessions_student_year ON student_concessions (student_id, academic_year_id);',
            'CREATE INDEX IF NOT EXISTS idx_student_concessions_status ON student_concessions (status);',
            'CREATE INDEX IF NOT EXISTS idx_student_invoices_year_class ON student_invoices (academic_year_id, classroom_id);',
            'CREATE INDEX IF NOT EXISTS idx_homework_submissions_hw_student ON homework_submissions (homework_id, student_id);',
            'CREATE INDEX IF NOT EXISTS idx_exam_results_exam_student ON exam_results (exam_id, student_id);',
            'CREATE INDEX IF NOT EXISTS idx_student_leave_requests_student_status ON student_leave_requests (student_id, status);',
            'CREATE INDEX IF NOT EXISTS idx_student_profile_corrections_student_status ON student_profile_correction_requests (student_id, status);',
        ];

        for (const sql of indexes) {
            await queryInterface.sequelize.query(sql, { transaction });
        }
    });
};

export const down = async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
        const drops = [
            'DROP INDEX IF EXISTS idx_admission_links_token;',
            'DROP INDEX IF EXISTS idx_admission_links_classroom;',
            'DROP INDEX IF EXISTS idx_student_concessions_student_year;',
            'DROP INDEX IF EXISTS idx_student_concessions_status;',
            'DROP INDEX IF EXISTS idx_student_invoices_year_class;',
            'DROP INDEX IF EXISTS idx_homework_submissions_hw_student;',
            'DROP INDEX IF EXISTS idx_exam_results_exam_student;',
            'DROP INDEX IF EXISTS idx_student_leave_requests_student_status;',
            'DROP INDEX IF EXISTS idx_student_profile_corrections_student_status;',
        ];

        for (const sql of drops) {
            await queryInterface.sequelize.query(sql, { transaction });
        }
    });
};
