import PDFDocument from 'pdfkit';

/**
 * Generates an official A4 PDF Report Card stream for a student & exam schedule.
 */
export const generateReportCardPdfStream = ({
    school = {},
    schedule = {},
    student = {},
    classroom = {},
    results = [],
    logoBuffer = null,
    coScholastic = null,
}) => {
    const doc = new PDFDocument({ size: 'A4', margin: 40 });

    const schoolName = school.schoolName || 'School ERP Institution';
    const address = [school.addressLine1 || school.address, school.city, school.state].filter(Boolean).join(', ');

    // Subtle School Watermark
    doc.save();
    doc.rotate(-35, { origin: [300, 420] });
    doc.fontSize(44)
        .font('Helvetica-Bold')
        .fillColor('#e2e8f0')
        .opacity(0.35)
        .text(schoolName.toUpperCase(), 80, 400, { align: 'center', width: 460 });
    doc.restore();
    doc.opacity(1).fillColor('#111111');

    // Header
    if (logoBuffer) {
        try {
            doc.image(logoBuffer, 42, 34, { fit: [44, 44] });
        } catch {
            // Skip invalid/unsupported image format gracefully
        }
    }
    doc.fontSize(18).font('Helvetica-Bold').text(schoolName, { align: 'center' });
    if (address) {
        doc.fontSize(9).font('Helvetica').fillColor('#555555').text(address, { align: 'center' });
    }
    doc.moveDown(0.6);
    doc.fontSize(13).font('Helvetica-Bold').fillColor('#111111').text(
        `OFFICIAL REPORT CARD — ${String(schedule.name || 'Examination').toUpperCase()}`,
        { align: 'center' }
    );
    doc.moveTo(40, doc.y + 6).lineTo(555, doc.y + 6).strokeColor('#cccccc').stroke();
    doc.moveDown(1);

    // Student & Class Info
    const studentName = student.account
        ? `${student.account.firstName || ''} ${student.account.lastName || ''}`.trim()
        : 'Student';
    doc.fontSize(10).font('Helvetica-Bold').text(`Student Name: `, { continued: true })
        .font('Helvetica').text(studentName || 'N/A');
    doc.font('Helvetica-Bold').text(`Admission No: `, { continued: true })
        .font('Helvetica').text(student.admissionNumber || 'N/A');
    doc.font('Helvetica-Bold').text(`Class & Section: `, { continued: true })
        .font('Helvetica').text(`${classroom.name || ''} ${classroom.section || ''}`.trim() || 'N/A');
    doc.moveDown(1);

    // Table Header
    const startY = doc.y;
    const cols = { subject: 40, max: 260, obtained: 330, pct: 405, grade: 470, status: 510 };
    doc.rect(40, startY - 4, 515, 20).fill('#f3f4f6');
    doc.fillColor('#111111').font('Helvetica-Bold').fontSize(9);
    doc.text('Subject', cols.subject + 4, startY);
    doc.text('Max', cols.max, startY);
    doc.text('Obtained', cols.obtained, startY);
    doc.text('%', cols.pct, startY);
    doc.text('Grade', cols.grade, startY);
    doc.text('Result', cols.status, startY);

    let y = startY + 22;
    let totalMax = 0;
    let totalObtained = 0;

    doc.font('Helvetica').fontSize(9);
    for (const row of results) {
        const maxMarks = Number(row.maxMarks || 0);
        const marks = row.isAbsent ? 0 : Number(row.marksObtained || 0);
        totalMax += maxMarks;
        totalObtained += marks;

        doc.text(row.subjectName || 'Subject', cols.subject + 4, y, { width: 210 });
        doc.text(String(maxMarks), cols.max, y);
        doc.text(row.isAbsent ? 'AB' : String(marks), cols.obtained, y);
        doc.text(row.percentage != null ? `${row.percentage}%` : '-', cols.pct, y);
        doc.text(row.grade || '-', cols.grade, y);
        doc.text(row.status || '-', cols.status, y);
        y += 20;
        if (y > 740) {
            doc.addPage();
            y = 50;
        }
    }

    doc.moveTo(40, y + 4).lineTo(555, y + 4).strokeColor('#cccccc').stroke();
    y += 14;

    const overallPct = totalMax > 0 ? ((totalObtained / totalMax) * 100).toFixed(2) : '0.00';
    doc.font('Helvetica-Bold').fontSize(10).text(
        `Grand Total: ${totalObtained} / ${totalMax}    |    Overall Percentage: ${overallPct}%`,
        40,
        y
    );

    if (coScholastic) {
        y += 24;
        if (y > 680) {
            doc.addPage();
            y = 50;
        }
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#111111').text('Co-Scholastic Areas (CCE Grading)', 40, y);
        y += 16;
        const cceItems = [
            ['Work Education', coScholastic.workEducation || 'A'],
            ['Art Education', coScholastic.artEducation || 'A'],
            ['Health & Physical Education', coScholastic.healthPhysical || 'A'],
            ['Discipline', coScholastic.discipline || 'A'],
            ['Attitude & Values', coScholastic.attitudeValues || 'A'],
        ];
        doc.font('Helvetica').fontSize(9).fillColor('#222222');
        cceItems.forEach(([label, grade]) => {
            doc.text(`${label}:`, 44, y, { width: 220 });
            doc.font('Helvetica-Bold').text(String(grade), 270, y);
            doc.font('Helvetica');
            y += 15;
        });
        if (coScholastic.teacherRemarks) {
            doc.font('Helvetica-Oblique').fontSize(8.5).fillColor('#444444')
                .text(`Class Teacher Remarks: ${coScholastic.teacherRemarks}`, 44, y + 4, { width: 500 });
        }
    }

    doc.moveDown(3);
    doc.fontSize(9).font('Helvetica').fillColor('#666666')
        .text('Class Teacher Signature', 40, doc.y, { continued: true })
        .text('Principal Signature', { align: 'right' });

    doc.end();
    return doc;
};
