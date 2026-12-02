'use strict';

import { test, describe } from 'node:test';
import assert from 'node:assert';
import { generateStudentIdCardPdfStream } from '../../src/utils/idCardPdf.js';

describe('Student ID Card PDF Generation Unit Tests', () => {
    test('should generate a valid PDF stream for student ID card without throwing', async () => {
        const dummyCard = {
            admissionNumber: 'ADM-2024-8899',
            rollNumber: '14',
            fullName: 'Aarav Sharma',
            photoUrl: '',
            className: 'Class 10 - A',
            grade: '10',
            section: 'A',
            academicYear: '2024-25',
            dob: '2009-04-12',
            bloodGroup: 'B+',
            emergencyContact: '+91 98765 43210',
            address: 'Flat 402, Green Valley Apartments, New Delhi',
            busRoute: 'Route 12 - Stop B',
        };

        const dummySchool = {
            schoolName: 'Delhi Public International School',
            tagline: 'Empowering Minds, Shaping Futures',
            address: 'Sector 4, Phase II, Rohini, New Delhi - 110085',
            phone: '+91 11 2789 0000',
        };

        const stream = generateStudentIdCardPdfStream({
            card: dummyCard,
            schoolInfo: dummySchool,
        });

        assert.ok(stream, 'Stream object should be created');

        // Accumulate chunks to ensure stream emits valid PDF data
        const chunks = [];
        for await (const chunk of stream) {
            chunks.push(chunk);
        }

        const buffer = Buffer.concat(chunks);
        assert.ok(buffer.length > 0, 'Buffer should have content');
        // PDF header magic bytes %PDF-
        assert.strictEqual(buffer.subarray(0, 4).toString(), '%PDF', 'Generated stream should start with %PDF header');
    });
});

