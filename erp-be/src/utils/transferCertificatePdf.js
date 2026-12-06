import PDFDocument from 'pdfkit';

/**
 * Generates an official A4 Transfer Certificate (TC) PDF stream for a student.
 */
export const generateTransferCertificatePdfStream = ({
    school = {},
    student = {},
    classroom = {},
    reason = 'Parent/Guardian Request / Higher Studies',
    leavingDate = new Date(),
    logoBuffer = null,
}) => {
    const doc = new PDFDocument({ size: 'A4', margin: 48 });

    const schoolName = school.schoolName || 'School ERP Institution';
    const address = [school.address, school.city, school.state, school.zipCode].filter(Boolean).join(', ');
    const contactLine = [
        school.phone ? `Tel: ${school.phone}` : null,
        school.email ? `Email: ${school.email}` : null,
        school.affiliationNumber ? `Affiliation No: ${school.affiliationNumber}` : null,
    ]
        .filter(Boolean)
        .join('  |  ');

    // Subtle Watermark
    doc.save();
    doc.rotate(-35, { origin: [300, 420] });
    doc.fontSize(48)
        .font('Helvetica-Bold')
        .fillColor('#e2e8f0')
        .opacity(0.35)
        .text(schoolName.toUpperCase(), 80, 400, { align: 'center', width: 460 });
    doc.restore();
    doc.opacity(1).fillColor('#0f172a');

    // Outer Border
    doc.rect(28, 28, 539, 786).lineWidth(1.5).strokeColor('#1e293b').stroke();
    doc.rect(33, 33, 529, 776).lineWidth(0.5).strokeColor('#94a3b8').stroke();

    // School Header
    if (logoBuffer) {
        try {
            doc.image(logoBuffer, 48, 42, { fit: [48, 48] });
        } catch {
            // Skip invalid/unsupported image format gracefully
        }
    }
    doc.fontSize(20).font('Helvetica-Bold').fillColor('#0f172a').text(schoolName.toUpperCase(), { align: 'center' });
    if (address) {
        doc.moveDown(0.2);
        doc.fontSize(9.5).font('Helvetica').fillColor('#475569').text(address, { align: 'center' });
    }
    if (contactLine) {
        doc.moveDown(0.15);
        doc.fontSize(8.5).font('Helvetica').fillColor('#64748b').text(contactLine, { align: 'center' });
    }

    doc.moveDown(0.8);
    doc.moveTo(48, doc.y).lineTo(547, doc.y).lineWidth(1).strokeColor('#cbd5e1').stroke();
    doc.moveDown(0.9);

    // Title Banner
    const titleY = doc.y;
    doc.rect(148, titleY, 300, 28).fill('#0f172a');
    doc.fontSize(13).font('Helvetica-Bold').fillColor('#ffffff').text('TRANSFER CERTIFICATE', 148, titleY + 7, {
        width: 300,
        align: 'center',
    });
    doc.fillColor('#0f172a');
    doc.y = titleY + 42;

    // Reference & Date Row
    const tcRef = `TC/${new Date().getFullYear()}/${String(student.admissionNumber || student.id || '001').slice(0, 8).toUpperCase()}`;
    const issueDateStr = new Date(leavingDate).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
    });

    doc.fontSize(10).font('Helvetica-Bold').text(`TC No: `, 48, doc.y, { continued: true }).font('Helvetica').text(tcRef);
    doc.font('Helvetica-Bold').text(`Date of Issue: ${issueDateStr}`, 48, doc.y - 12, { align: 'right' });
    doc.moveDown(1.2);

    const studentName = student.account
        ? `${student.account.firstName || ''} ${student.account.lastName || ''}`.trim()
        : 'Student';
    const dobStr = student.dateOfBirth
        ? new Date(student.dateOfBirth).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
        : 'N/A';
    const admissionDateStr = student.admissionDate || student.createdAt
        ? new Date(student.admissionDate || student.createdAt).toLocaleDateString('en-IN', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
          })
        : 'N/A';
    const classStr = `${classroom.name || student.grade || 'N/A'} ${classroom.section || student.section || ''}`.trim();

    const rows = [
        ['1. Name of the Student', studentName || 'N/A'],
        ['2. Admission Number', student.admissionNumber || 'N/A'],
        ['3. Father / Guardian Name', student.guardianName || student.fatherName || 'N/A'],
        ['4. Mother Name', student.motherName || 'N/A'],
        ['5. Date of Birth', dobStr],
        ['6. Gender', student.gender || 'N/A'],
        ['7. Class / Section Last Studied', classStr],
        ['8. Date of Admission', admissionDateStr],
        ['9. Date of Issue / Leaving', issueDateStr],
        ['10. Reason for Leaving', reason || 'Parent/Guardian Request'],
        ['11. General Conduct & Character', 'Good'],
        ['12. Fee Dues Status', 'Cleared / No Dues'],
    ];

    let y = doc.y;
    for (const [label, val] of rows) {
        doc.font('Helvetica-Bold').fontSize(10).fillColor('#334155').text(label, 54, y, { width: 220 });
        doc.font('Helvetica').fontSize(10).fillColor('#0f172a').text(`:  ${val}`, 280, y, { width: 260 });
        y += 26;
        doc.moveTo(54, y - 6).lineTo(541, y - 6).lineWidth(0.3).strokeColor('#e2e8f0').stroke();
    }

    doc.y = y + 18;
    doc.font('Helvetica').fontSize(9.5).fillColor('#475569').text(
        'Certified that the above information is in accordance with the school admission register.',
        54,
        doc.y,
        { align: 'left' }
    );

    // Signature Footer
    const sigY = 690;
    doc.moveTo(54, sigY).lineTo(175, sigY).lineWidth(0.8).strokeColor('#64748b').stroke();
    doc.moveTo(238, sigY).lineTo(358, sigY).lineWidth(0.8).strokeColor('#64748b').stroke();
    doc.moveTo(420, sigY).lineTo(541, sigY).lineWidth(0.8).strokeColor('#64748b').stroke();

    doc.font('Helvetica-Bold').fontSize(9.5).fillColor('#1e293b');
    doc.text('Prepared By / Clerk', 54, sigY + 6, { width: 121, align: 'center' });
    doc.text('School Seal', 238, sigY + 6, { width: 120, align: 'center' });
    doc.text('Principal Signature', 420, sigY + 6, { width: 121, align: 'center' });

    doc.end();
    return doc;
};
