'use strict';

import logger from './logger.js';

/**
 * Safely streams a PDFKit document to an Express HTTP response with
 * proper error handling and client-abort cleanup to prevent memory leaks.
 *
 * @param {import('express').Response} res
 * @param {PDFKit.PDFDocument} docStream
 * @param {string} filename
 * @param {import('express').NextFunction} [next]
 */
export const streamPdfResponse = (res, docStream, filename, next) => {
    const safeFilename = String(filename || 'document.pdf').replace(/[^a-zA-Z0-9._-]/g, '_');

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);

    const onClose = () => {
        if (docStream && !docStream.destroyed) {
            docStream.destroy();
        }
    };

    const onError = (err) => {
        logger.error(`[PDF Stream Error] (${safeFilename}): ${err.message}`);
        res.removeListener('close', onClose);
        if (!res.headersSent) {
            if (typeof next === 'function') {
                return next(err);
            }
            res.status(500).json({ success: false, message: 'Failed to generate PDF document' });
        } else if (!res.writableEnded) {
            res.end();
        }
    };

    docStream.once('error', onError);
    res.once('close', onClose);
    docStream.once('end', () => {
        res.removeListener('close', onClose);
    });

    docStream.pipe(res);
};

export default streamPdfResponse;

