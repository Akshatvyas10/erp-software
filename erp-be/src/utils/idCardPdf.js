'use strict';

import PDFDocument from 'pdfkit';
import { deriveFallbackAcademicYearName } from './academicSession.js';

/**
 * Generates an official, premium Digital Student ID Card PDF that visually matches
 * the exact template (Standard CR80 Split Diagonal) displayed in the Teacher & Student Portals.
 *
 * Page 1: Front of Card (Identity, School Banner with Royal Blue, Photo Frame, Name, Key Details, QR + SEC-ID, Session)
 * Page 2: Back of Card (Institutional Guidelines, Address, Phone, Barcode, Principal Signature)
 *
 * @param {Object} options
 * @param {Object} options.card - Student ID card profile data
 * @param {Object} [options.schoolInfo] - School branding and institutional parameters
 * @param {Object} [options.template] - Active DocumentTemplate configuration
 * @returns {PDFKit.PDFDocument}
 */
export const generateStudentIdCardPdfStream = ({ card, schoolInfo = {}, template = {} }) => {
    // CR80 ID Card dimensions: Width: 242.64 pt, Height: 153.00 pt (~85.6mm x 54mm)
    const cardWidth = 242.64;
    const cardHeight = 153.00;

    const doc = new PDFDocument({
        size: [cardWidth, cardHeight],
        margins: { top: 0, bottom: 0, left: 0, right: 0 },
        autoFirstPage: true,
        info: {
            Title: `Student_ID_Card_${card.admissionNumber || 'Card'}`,
            Author: schoolInfo.schoolName || 'Academia ERP',
            Subject: 'Official Student Identity Card',
            Keywords: 'Student ID, ERP, School Identity Card',
        },
    });

    const schoolName = (schoolInfo.schoolName || 'TMK PUBLIC SCHOOL').toLowerCase();
    const academicYear = card.academicYear || deriveFallbackAcademicYearName();
    const primaryBlue = '#2563EB'; // Royal Blue matching template
    const textColor = '#0F172A';

    // ══════════════════════════════════════════════════════
    // PAGE 1: FRONT OF THE ID CARD (Split Diagonal / Modern Layout)
    // ══════════════════════════════════════════════════════

    // 1. White Background
    doc.rect(0, 0, cardWidth, cardHeight).fill('#FFFFFF');

    // 2. Royal Blue Header Banner
    const headerHeight = 36;
    doc.rect(0, 0, cardWidth, headerHeight).fill(primaryBlue);

    // School Logo Box
    const logoX = 8;
    const logoY = 6;
    const logoSize = 22;
    doc.roundedRect(logoX, logoY, logoSize, logoSize, 3).fill('#3B82F6');
    doc.rect(logoX + 4, logoY + 4, logoSize - 8, logoSize - 8).fill('#60A5FA');

    // School Name & Subtitle in Header
    doc.fillColor('#FFFFFF')
        .fontSize(8.5)
        .font('Helvetica-Bold')
        .text(schoolName, logoX + logoSize + 6, 8, { width: 140, ellipsis: true });

    doc.fillColor('#DBEAFE')
        .fontSize(5.5)
        .font('Helvetica')
        .text(`Student Identity Badge • ${academicYear}`, logoX + logoSize + 6, 20, { width: 140, ellipsis: true });

    // STUDENT Badge Tag (Right side of header)
    doc.roundedRect(cardWidth - 44, 12, 36, 12, 6).fill('#1D4ED8');
    doc.fillColor('#FFFFFF')
        .fontSize(5.5)
        .font('Helvetica-Bold')
        .text('STUDENT', cardWidth - 44, 15.5, { width: 36, align: 'center' });

    // 3. Body Section
    const photoX = 12;
    const photoY = 46;
    const photoW = 54;
    const photoH = 68;

    // Photo Box Frame (Squircle with border)
    doc.roundedRect(photoX, photoY, photoW, photoH, 5)
        .fillAndStroke('#F8FAFC', '#E2E8F0');

    // Photo Avatar Placeholder
    doc.fillColor('#94A3B8')
        .fontSize(6)
        .font('Helvetica-Bold')
        .text('STUDENT\nPHOTO', photoX, photoY + 26, { width: photoW, align: 'center' });

    // Blood Group Tag under photo (if present)
    if (card.bloodGroup) {
        doc.roundedRect(photoX, photoY + photoH + 4, photoW, 10, 3).fill('#DC2626');
        doc.fillColor('#FFFFFF')
            .fontSize(5.5)
            .font('Helvetica-Bold')
            .text(`BLOOD: ${card.bloodGroup}`, photoX, photoY + photoH + 6.5, { width: photoW, align: 'center' });
    }

    // 4. Student Identity Details (Center & Right)
    const detailsX = photoX + photoW + 10;
    const detailsY = 46;
    const detailsW = cardWidth - detailsX - 32;

    // Student Full Name
    const fullName = (card.fullName || `${card.firstName || ''} ${card.lastName || ''}`).trim() || 'Student Name';
    doc.fillColor(textColor)
        .fontSize(10)
        .font('Helvetica-Bold')
        .text(fullName.toLowerCase(), detailsX, detailsY, { width: detailsW, ellipsis: true });

    // ADM Tag Subtitle
    doc.fillColor(primaryBlue)
        .fontSize(6)
        .font('Helvetica-Bold')
        .text(`ADM: ${card.admissionNumber || 'ADM-2026-0003'}`, detailsX, detailsY + 13);

    // Key-Value rows
    const startY = detailsY + 23;
    const rowH = 8.5;
    const fields = [
        { label: 'STUDENT NAME', val: fullName.toLowerCase() },
        { label: 'ADMISSION NO', val: card.admissionNumber || 'ADM-2026-0003' },
        { label: 'ROLL NO', val: String(card.rollNumber || '01') },
        { label: 'CLASS & SECTION', val: card.className || 'Nursery - Section B - B' }
    ];

    fields.forEach((f, idx) => {
        const y = startY + (idx * rowH);
        doc.fillColor('#64748B')
            .fontSize(5.5)
            .font('Helvetica-Bold')
            .text(`${f.label}:`, detailsX, y, { width: 56 });

        doc.fillColor('#1E293B')
            .fontSize(5.5)
            .font('Helvetica-Bold')
            .text(f.val, detailsX + 56, y, { width: detailsW - 56, ellipsis: true });
    });

    // 5. QR Code block on the right
    const qrX = cardWidth - 36;
    const qrY = detailsY + 16;
    doc.roundedRect(qrX, qrY, 24, 24, 3).fillAndStroke('#FFFFFF', '#CBD5E1');

    // QR pattern
    doc.fillColor('#0F172A');
    doc.rect(qrX + 3, qrY + 3, 5, 5).fill();
    doc.rect(qrX + 16, qrY + 3, 5, 5).fill();
    doc.rect(qrX + 3, qrY + 16, 5, 5).fill();
    doc.rect(qrX + 11, qrY + 11, 4, 4).fill();

    doc.fillColor('#64748B')
        .fontSize(4.5)
        .font('Helvetica')
        .text('SEC-ID', qrX, qrY + 26, { width: 24, align: 'center' });

    // 6. Footer Strip
    const footerY = cardHeight - 16;
    doc.rect(0, footerY, cardWidth, 16).fill('#F1F5F9');
    doc.rect(0, footerY, cardWidth, 0.5).fill('#E2E8F0');

    doc.fillColor('#64748B')
        .fontSize(5.5)
        .font('Helvetica')
        .text(`Academic Session ${academicYear}`, 12, footerY + 5);

    doc.fillColor(primaryBlue)
        .fontSize(5.5)
        .font('Helvetica-Bold')
        .text('✦ VERIFIED ID', cardWidth - 60, footerY + 5, { width: 50, align: 'right' });

    // ══════════════════════════════════════════════════════
    // PAGE 2: BACK OF THE ID CARD (Institutional Guidelines)
    // ══════════════════════════════════════════════════════
    doc.addPage({
        size: [cardWidth, cardHeight],
        margins: { top: 0, bottom: 0, left: 0, right: 0 }
    });

    doc.rect(0, 0, cardWidth, cardHeight).fill('#FFFFFF');

    // Top primary strip
    doc.rect(0, 0, cardWidth, 2).fill(primaryBlue);

    // Header label
    doc.fillColor('#475569')
        .fontSize(6)
        .font('Helvetica-Bold')
        .text('INSTITUTIONAL GUIDELINES', 12, 10);

    doc.fillColor('#94A3B8')
        .fontSize(5)
        .font('Helvetica')
        .text('CR80-SEC', cardWidth - 45, 10);

    // Terms box
    const termsY = 22;
    doc.roundedRect(10, termsY, cardWidth - 20, 36, 4).fill('#F8FAFC');
    doc.rect(10, termsY, cardWidth - 20, 36).stroke('#E2E8F0');

    doc.fillColor('#475569')
        .fontSize(5)
        .font('Helvetica')
        .text('This credential badge certifies bona fide institutional enrollment. If lost or discovered unattended, kindly deliver to the institution front desk.', 14, termsY + 6, { width: cardWidth - 28, lineGap: 1.5 });

    // Address & Phone
    const addrY = termsY + 44;
    doc.fillColor('#1E293B')
        .fontSize(5.5)
        .font('Helvetica-Bold')
        .text(schoolInfo.address || 'Institutional Campus, Knowledge City', 12, addrY, { width: cardWidth - 24, ellipsis: true });

    doc.fillColor(primaryBlue)
        .fontSize(5.5)
        .font('Helvetica-Bold')
        .text(`${schoolInfo.phone || schoolInfo.primaryPhone || '+91 98765 43210'} • Official Helpdesk`, 12, addrY + 9);

    if (card.busRoute) {
        doc.fillColor('#D97706')
            .fontSize(5)
            .font('Helvetica')
            .text(`Transport: ${card.busRoute}`, 12, addrY + 18);
    }

    // Bottom Barcode & Signature
    const bottomY = cardHeight - 32;
    doc.rect(10, bottomY, cardWidth - 20, 0.5).fill('#E2E8F0');

    // Barcode stripes
    doc.fillColor('#0F172A');
    for (let i = 0; i < 45; i += 2.5) {
        const h = (i % 3 === 0) ? 10 : 7;
        doc.rect(12 + i, bottomY + 6, 1, h).fill('#0F172A');
    }
    doc.fillColor('#64748B')
        .fontSize(4.5)
        .font('Helvetica')
        .text(card.admissionNumber || 'AUTH-SEC', 12, bottomY + 18);

    // Principal Signature Line
    doc.fillColor(primaryBlue)
        .fontSize(6)
        .font('Helvetica-Bold')
        .text('Principal', cardWidth - 65, bottomY + 12, { width: 55, align: 'right' });

    doc.fillColor('#94A3B8')
        .fontSize(4.5)
        .font('Helvetica')
        .text('Authorized Signatory', cardWidth - 65, bottomY + 20, { width: 55, align: 'right' });

    doc.end();
    return doc;
};
