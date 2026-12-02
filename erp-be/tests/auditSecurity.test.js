'use strict';

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { checkProfileCorrectionPermission } from '../src/services/studentProfileCorrection.service.js';
import onlinePaymentService from '../src/services/onlinePayment.service.js';
import { streamPdfResponse } from '../src/utils/pdfStreamHelper.js';
import { applyTenantWhere } from '../src/utils/tenantScope.js';

describe('Enterprise Audit Security & Performance Tests', () => {
    it('checkProfileCorrectionPermission enforces default-deny for unprivileged callers', async () => {
        assert.equal(await checkProfileCorrectionPermission(null), false);
        assert.equal(await checkProfileCorrectionPermission({}), false);
    });

    it('checkProfileCorrectionPermission grants admin and super_admin roles', async () => {
        assert.equal(await checkProfileCorrectionPermission({ id: 'u1' }, ['admin']), true);
        assert.equal(await checkProfileCorrectionPermission({ id: 'u2' }, ['super_admin']), true);
    });

    it('onlinePaymentService.verifyWebhookSignature validates raw payload Buffer via HMAC-SHA256', () => {
        const { webhookSecret } = onlinePaymentService.getCredentials();
        const raw = Buffer.from(JSON.stringify({ event: 'payment.captured', amount: 5000 }));
        const validSig = crypto.createHmac('sha256', webhookSecret).update(raw).digest('hex');

        assert.equal(onlinePaymentService.verifyWebhookSignature(raw, validSig), true);
        assert.equal(onlinePaymentService.verifyWebhookSignature(Buffer.from('{"tampered":true}'), validSig), false);
    });

    it('streamPdfResponse binds error and client close cleanup handlers cleanly', () => {
        const docStream = new EventEmitter();
        docStream.destroyed = false;
        docStream.destroy = () => { docStream.destroyed = true; };
        docStream.pipe = () => {};

        const res = new EventEmitter();
        res.headers = {};
        res.headersSent = false;
        res.setHeader = (k, v) => { res.headers[k] = v; };

        streamPdfResponse(res, docStream, 'Receipt 001.pdf');
        assert.equal(res.headers['Content-Type'], 'application/pdf');
        assert.match(res.headers['Content-Disposition'], /Receipt_001\.pdf/);

        // Simulate client abort -> destroys PDF stream cleanly without leak
        res.emit('close');
        assert.equal(docStream.destroyed, true);
    });

    it('applyTenantWhere preserves backward compatibility while enforcing tenant isolation', () => {
        const unscoped = applyTenantWhere({ status: 'ACTIVE' }, null);
        assert.deepEqual(unscoped, { status: 'ACTIVE' });

        const scoped = applyTenantWhere({ status: 'ACTIVE' }, 'tenant-123');
        assert.equal(scoped.status, 'ACTIVE');
        assert.ok(Object.getOwnPropertySymbols(scoped).length > 0);
    });
});

