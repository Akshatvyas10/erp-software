'use strict';

import crypto from 'crypto';

const PREFIX = 'enc:gcm:';

const deriveKey = () => {
    const raw = process.env.ENCRYPTION_SECRET || process.env.JWT_SECRET || 'erp-dev-secret-change-in-production';
    return crypto.createHash('sha256').update(String(raw)).digest();
};

/**
 * Encrypts a sensitive string at rest using AES-256-GCM.
 */
export const encryptSecret = (plainText) => {
    const str = String(plainText || '');
    if (!str) return '';
    if (str.startsWith(PREFIX)) return str;

    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', deriveKey(), iv);
    const encrypted = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${PREFIX}${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
};

/**
 * Decrypts an AES-256-GCM encrypted secret (gracefully returns plaintext for legacy unencrypted values).
 */
export const decryptSecret = (cipherText) => {
    const str = String(cipherText || '');
    if (!str) return '';
    if (!str.startsWith(PREFIX)) return str;

    const parts = str.slice(PREFIX.length).split(':');
    if (parts.length !== 3) return '';
    try {
        const [ivHex, tagHex, dataHex] = parts;
        const decipher = crypto.createDecipheriv('aes-256-gcm', deriveKey(), Buffer.from(ivHex, 'hex'));
        decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
        const decrypted = Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]);
        return decrypted.toString('utf8');
    } catch {
        return '';
    }
};
