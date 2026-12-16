'use strict';

import PDFDocument from 'pdfkit';

/**
 * Generates an Admit Card / Hall Ticket PDF stream for one or multiple students in an exam schedule.
 */
export const generateAdmitCardPdfStream = ({ schoolName = 'School ERP', schedule, classroom, exams = [], students = [] }) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40, autoFirstPage: false });

    const list = Array.isArray(students) ? students : [];
    const sortedExams = [...exams].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));

    if (list.length === 0) {
        doc.addPage();
        doc.fontSize(12).text('No students enrolled in this classroom for Admit Card generation.');
        doc.end();
        return doc;
    }

    list.forEach((stu) => {
        doc.addPage();
        const pageW = doc.page.width - 80;

        // Outer border
        doc.rect(32, 32, doc.page.width - 64, doc.page.height - 64).lineWidth(1.2).stroke('#cbd5e1');

        // Header
        doc.font('Helvetica-Bold').fontSize(16).fillColor('#0f172a').text(schoolName, 40, 48, { align: 'center', width: pageW });
        doc.moveDown(0.2);
        doc.font('Helvetica-Bold').fontSize(12).fillColor('#1d4ed8').text('EXAMINATION ADMIT CARD / HALL TICKET', { align: 'center', width: pageW });
        doc.moveDown(0.2);
        doc.font('Helvetica').fontSize(10).fillColor('#475569').text(
            `${schedule?.name || 'Examination'} (${schedule?.type || 'TERM'})`,
            { align: 'center', width: pageW }
        );

        doc.moveTo(40, doc.y + 8).lineTo(doc.page.width - 40, doc.y + 8).stroke('#e2e8f0');
        doc.y += 18;

        // Student Details Box
        const boxTop = doc.y;
        doc.rect(40, boxTop, pageW, 88).fill('#f8fafc').stroke('#cbd5e1');
        doc.fillColor('#0f172a').fontSize(9.5);

        const leftX = 52;
        const rightX = 310;
        doc.font('Helvetica-Bold').text('Student Name:', leftX, boxTop + 12);
        doc.font('Helvetica').text(stu.fullName || 'Student', leftX + 90, boxTop + 12);

        doc.font('Helvetica-Bold').text('Admission No:', leftX, boxTop + 32);
        doc.font('Helvetica').text(stu.admissionNumber || '—', leftX + 90, boxTop + 32);

        doc.font('Helvetica-Bold').text('Guardian Name:', leftX, boxTop + 52);
        doc.font('Helvetica').text(stu.guardianName || '—', leftX + 90, boxTop + 52);

        doc.font('Helvetica-Bold').text('Class / Section:', rightX, boxTop + 12);
        doc.font('Helvetica').text(`${classroom?.name || '—'} - ${classroom?.section || '—'}`, rightX + 90, boxTop + 12);

        doc.font('Helvetica-Bold').text('Roll Number:', rightX, boxTop + 32);
        doc.font('Helvetica-Bold').fillColor('#1d4ed8').text(String(stu.rollNumber || '—'), rightX + 90, boxTop + 32);

        doc.fillColor('#0f172a').font('Helvetica-Bold').text('Student ID:', rightX, boxTop + 52);
        doc.font('Helvetica').text(stu.studentId || '—', rightX + 90, boxTop + 52);

        doc.y = boxTop + 104;

        // Exam Date Sheet Table
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor('#0f172a').text('Examination Date Sheet', 40, doc.y);
        doc.y += 6;

        const cols = [
            { label: 'Date', w: 100 },
            { label: 'Subject Code', w: 95 },
            { label: 'Subject Name', w: pageW - 270 },
            { label: 'Max Marks', w: 75 },
        ];

        const drawRow = (cells, isHeader = false) => {
            const y = doc.y;
            if (isHeader) {
                doc.rect(40, y, pageW, 22).fill('#1e293b');
                doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(8.5);
            } else {
                doc.rect(40, y, pageW, 20).stroke('#e2e8f0');
                doc.fillColor('#1e293b').font('Helvetica').fontSize(8.5);
            }
            let x = 46;
            cells.forEach((txt, idx) => {
                doc.text(String(txt ?? '—'), x, y + 6, { width: cols[idx].w - 8, ellipsis: true, lineBreak: false });
                x += cols[idx].w;
            });
            doc.y = y + (isHeader ? 22 : 20);
        };

        drawRow(cols.map((c) => c.label), true);
        if (sortedExams.length === 0) {
            drawRow(['—', '—', 'No subjects scheduled yet', '—']);
        } else {
            sortedExams.forEach((ex) => {
                drawRow([
                    ex.date || '—',
                    ex.subject?.code || '—',
                    ex.subject?.name || 'Subject',
                    ex.maxMarks || '100',
                ]);
            });
        }

        doc.y += 24;
        doc.font('Helvetica-Bold').fontSize(9).fillColor('#0f172a').text('Important Instructions for Candidates:', 40, doc.y);
        doc.moveDown(0.3);
        doc.font('Helvetica').fontSize(8).fillColor('#475569')
            .text('1. Candidates must carry this Admit Card and School ID Card to the examination hall.', { width: pageW })
            .text('2. Report to the examination room at least 15 minutes before the scheduled start time.', { width: pageW })
            .text('3. Electronic gadgets, calculators (unless permitted), and unfair means are strictly prohibited.', { width: pageW });

        // Signatures
        const sigY = doc.page.height - 105;
        doc.moveTo(50, sigY).lineTo(200, sigY).stroke('#94a3b8');
        doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#334155').text('Class Teacher Signature', 50, sigY + 6, { width: 150, align: 'center' });

        doc.moveTo(doc.page.width - 210, sigY).lineTo(doc.page.width - 60, sigY).stroke('#94a3b8');
        doc.text('Controller of Examinations / Principal', doc.page.width - 210, sigY + 6, { width: 150, align: 'center' });
    });

    doc.end();
    return doc;
};
