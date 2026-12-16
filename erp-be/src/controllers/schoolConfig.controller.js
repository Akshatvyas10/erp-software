import nodemailer from 'nodemailer';
import db from '../models/index.js';
import { success, error } from '../utils/apiResponse.js';
import { 
    updateSchoolConfigSchema, 
    updateSmtpConfigSchema, 
    testEmailSchema, 
    updateThemeSchema,
    updateNotificationSettingsSchema,
    testSmsSchema,
    updateGradeScaleSchema,
    updateFeePolicySchema,
    updateNumberingSettingsSchema,
} from '../validators/schoolConfig.validator.js';
import { sendSmsDirect, normalizeIndianPhone } from '../services/sms.service.js';
import { recordAuditLog } from '../services/audit.service.js';
import { encrypt, decrypt } from '../services/encryption.service.js';
import { encryptSecret } from '../utils/secretCrypto.js';
import { parsePagination } from '../utils/pagination.js';

const { SchoolConfig, SystemAuditLog, User } = db;

const sanitizeSchoolConfig = (config) => {
    if (!config) return {};
    const plain = typeof config.toJSON === 'function' ? config.toJSON() : { ...config };

    if (plain.smtpSettings && typeof plain.smtpSettings === 'object') {
        plain.smtpSettings = {
            ...plain.smtpSettings,
            password: plain.smtpSettings.password ? '••••••••••••' : '',
        };
    }

    if (plain.smsSettings && typeof plain.smsSettings === 'object') {
        plain.smsSettings = {
            ...plain.smsSettings,
            apiKey: plain.smsSettings.apiKey ? '********' : '',
            isConfigured: Boolean(plain.smsSettings.apiKey || process.env.SMS_API_KEY),
        };
    }

    return plain;
};

// =============================================================================
// GET /api/school-config
// Get the single school configuration
// =============================================================================
export const getSchoolConfig = async (req, res, next) => {
    try {
        let config = await SchoolConfig.findOne();
        
        if (!config) {
            // Return empty/default config if it doesn't exist yet
            return success(res, {}, 'No school configuration found. Please create one.');
        }

        return success(res, sanitizeSchoolConfig(config), 'School configuration fetched successfully');
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// POST /api/school-config
// Create or update the single school configuration
// =============================================================================
export const updateSchoolConfig = async (req, res, next) => {
    try {
        const validated = updateSchoolConfigSchema.parse(req.body);

        let config = await SchoolConfig.findOne();

        // If files were uploaded, they will be in req.body.[fieldName] from middleware
        const logoUrl = req.body.logoUrl || (config ? config.logoUrl : null);
        const watermarkUrl = req.body.watermarkUrl || (config ? config.watermarkUrl : null);
        const principalSignatureUrl = req.body.principalSignatureUrl || (config ? config.principalSignatureUrl : null);
        const stampUrl = req.body.stampUrl || (config ? config.stampUrl : null);

        if (config) {
            // Update existing
            config = await config.update({
                ...validated,
                logoUrl,
                watermarkUrl,
                principalSignatureUrl,
                stampUrl,
            });
            await recordAuditLog(req, {
                action: 'SCHOOL_CONFIG_UPDATED',
                entityType: 'SchoolConfig',
                entityId: config.id,
                summary: { schoolName: config.schoolName },
            });
            return success(res, sanitizeSchoolConfig(config), 'School configuration updated successfully');
        } else {
            // Create new
            config = await SchoolConfig.create({
                ...validated,
                logoUrl,
                watermarkUrl,
                principalSignatureUrl,
                stampUrl,
            });
            await recordAuditLog(req, {
                action: 'SCHOOL_CONFIG_CREATED',
                entityType: 'SchoolConfig',
                entityId: config.id,
                summary: { schoolName: config.schoolName },
            });
            return success(res, sanitizeSchoolConfig(config), 'School configuration created successfully', 201);
        }
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// PUT /api/school-config/smtp
// Save and update SMTP Configuration with AES-256 encryption
// =============================================================================
export const updateSmtpConfig = async (req, res, next) => {
    try {
        const validated = updateSmtpConfigSchema.parse(req.body);
        let config = await SchoolConfig.findOne();

        if (!config) {
            config = await SchoolConfig.create({
                schoolName: 'School ERP',
            });
        }

        const existingSmtp = config.smtpSettings || {};
        
        // If password is provided, encrypt it; otherwise retain existing encrypted password
        let encryptedPassword = existingSmtp.password;
        if (validated.password && validated.password.trim() !== '') {
            encryptedPassword = encrypt(validated.password);
        }

        const updatedSmtp = {
            host: validated.host,
            port: Number(validated.port),
            encryption: validated.encryption,
            username: validated.username,
            password: encryptedPassword,
            fromName: validated.fromName,
            fromEmail: validated.fromEmail,
            replyTo: validated.replyTo || '',
            isConfigured: true,
            lastTestedAt: existingSmtp.lastTestedAt || null,
            connectionStatus: existingSmtp.connectionStatus || 'UNTESTED',
        };

        config = await config.update({ smtpSettings: updatedSmtp });

        // Mask password in response
        const safeResponse = {
            ...updatedSmtp,
            password: '••••••••••••',
        };

        return success(res, safeResponse, 'Email server settings saved successfully');
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// POST /api/school-config/test-email
// Verify SMTP connection and send a styled test email
// =============================================================================
export const testEmailConnection = async (req, res, next) => {
    try {
        const { recipientEmail } = testEmailSchema.parse(req.body);
        const config = await SchoolConfig.findOne();

        if (!config?.smtpSettings?.isConfigured) {
            return error(res, 'SMTP Server is not configured yet. Please configure and save settings first.', 400);
        }

        const smtp = config.smtpSettings;
        const decryptedPassword = decrypt(smtp.password);

        if (!decryptedPassword) {
            return error(res, 'Unable to decrypt SMTP password. Please re-enter your password and save.', 400);
        }

        const isSecure = smtp.encryption === 'SSL' || Number(smtp.port) === 465;
        const transporter = nodemailer.createTransport({
            host: smtp.host,
            port: Number(smtp.port),
            secure: isSecure,
            auth: {
                user: smtp.username,
                pass: decryptedPassword,
            },
            tls: {
                rejectUnauthorized: smtp.encryption !== 'NONE',
            },
        });

        // Verify transporter credentials
        await transporter.verify();

        // Send confirmation test email
        const mailOptions = {
            from: `"${smtp.fromName}" <${smtp.fromEmail}>`,
            to: recipientEmail,
            replyTo: smtp.replyTo || smtp.fromEmail,
            subject: `[Verified] SMTP Email Server Test - ${config.schoolName}`,
            html: `
                <div style="font-family: Arial, sans-serif; max-width: 580px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
                    <h2 style="color: #6d28d9; margin-top: 0;">✓ Email Server Verified Successfully</h2>
                    <p style="color: #334155; line-height: 1.6;">
                        This is an automated test message sent from <strong>${config.schoolName}</strong> ERP system to confirm your custom SMTP setup is operational.
                    </p>
                    <div style="background: #f8fafc; border-left: 4px solid #10b981; padding: 12px 16px; margin: 20px 0; border-radius: 4px;">
                        <p style="margin: 4px 0; font-size: 13px; color: #475569;"><strong>SMTP Host:</strong> ${smtp.host}:${smtp.port}</p>
                        <p style="margin: 4px 0; font-size: 13px; color: #475569;"><strong>Encryption:</strong> ${smtp.encryption}</p>
                        <p style="margin: 4px 0; font-size: 13px; color: #475569;"><strong>Sender:</strong> ${smtp.fromName} (${smtp.fromEmail})</p>
                    </div>
                    <p style="color: #64748b; font-size: 12px; margin-bottom: 0;">Timestamp: ${new Date().toUTCString()}</p>
                </div>
            `,
        };

        await transporter.sendMail(mailOptions);

        // Record verification timestamp
        const updatedSmtp = {
            ...config.smtpSettings,
            lastTestedAt: new Date(),
            connectionStatus: 'SUCCESS',
        };
        await config.update({ smtpSettings: updatedSmtp });

        return success(res, {
            connectionStatus: 'SUCCESS',
            lastTestedAt: updatedSmtp.lastTestedAt,
        }, `Test email dispatched to ${recipientEmail}. SMTP server verified!`);
    } catch (err) {
        // Record failed status
        try {
            const config = await SchoolConfig.findOne();
            if (config?.smtpSettings) {
                await config.update({
                    smtpSettings: {
                        ...config.smtpSettings,
                        lastTestedAt: new Date(),
                        connectionStatus: 'FAILED',
                    }
                });
            }
        } catch (_) {}

        return error(res, `SMTP Connection Failed: ${err.message}`, 400);
    }
};

// =============================================================================
// PUT /api/school-config/theme
// Update Royal Active Theme in DB
// =============================================================================
export const updateTheme = async (req, res, next) => {
    try {
        const { activeTheme } = updateThemeSchema.parse(req.body);
        let config = await SchoolConfig.findOne();

        if (!config) {
            config = await SchoolConfig.create({
                schoolName: 'School ERP',
                activeTheme,
            });
        } else {
            config = await config.update({ activeTheme });
        }

        return success(res, { activeTheme: config.activeTheme }, 'Theme configuration updated successfully');
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// PUT /api/school-config/notifications
// Update Master SMS & Email Feature Toggles
// =============================================================================
export const updateNotificationSettings = async (req, res, next) => {
    try {
        const parsed = updateNotificationSettingsSchema.parse(req.body);
        let config = await SchoolConfig.findOne();

        const existingSms = config?.smsSettings || {};
        const incomingSms = parsed.smsSettings;
        const mergedSmsSettings = incomingSms
            ? {
                  provider: incomingSms.provider || existingSms.provider || 'LOG',
                  senderId: incomingSms.senderId ?? existingSms.senderId ?? '',
                  baseUrl: incomingSms.baseUrl ?? existingSms.baseUrl ?? '',
                  dltEntityId: incomingSms.dltEntityId ?? existingSms.dltEntityId ?? '',
                  dltTemplates: incomingSms.dltTemplates ?? existingSms.dltTemplates ?? {},
                  apiKey:
                      incomingSms.apiKey && incomingSms.apiKey !== '********'
                          ? encryptSecret(incomingSms.apiKey)
                          : existingSms.apiKey || '',
              }
            : existingSms;

        if (!config) {
            config = await SchoolConfig.create({
                schoolName: 'School ERP',
                smsEnabled: parsed.smsEnabled,
                emailEnabled: parsed.emailEnabled,
                smsSettings: mergedSmsSettings,
                ...(parsed.notificationFeatureToggles
                    ? { notificationFeatureToggles: parsed.notificationFeatureToggles }
                    : {}),
            });
        } else {
            config = await config.update({
                smsEnabled: parsed.smsEnabled,
                emailEnabled: parsed.emailEnabled,
                smsSettings: mergedSmsSettings,
                ...(parsed.notificationFeatureToggles
                    ? { notificationFeatureToggles: parsed.notificationFeatureToggles }
                    : {}),
            });
        }

        await recordAuditLog(req, {
            action: 'SCHOOL_NOTIFICATION_SETTINGS_UPDATED',
            entityType: 'SchoolConfig',
            entityId: config.id,
            summary: {
                smsEnabled: config.smsEnabled,
                emailEnabled: config.emailEnabled,
                provider: config.smsSettings?.provider || 'LOG',
            },
        });

        const safeSmsSettings = {
            ...(config.smsSettings || { provider: 'LOG', senderId: '' }),
            apiKey: config.smsSettings?.apiKey ? '********' : '',
            isConfigured: Boolean(config.smsSettings?.apiKey || process.env.SMS_API_KEY),
        };

        return success(
            res,
            {
                smsEnabled: config.smsEnabled,
                emailEnabled: config.emailEnabled,
                smsSettings: safeSmsSettings,
                notificationFeatureToggles: config.notificationFeatureToggles || {},
            },
            'Notification settings updated successfully'
        );
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// POST /api/school-config/test-sms
// Send a test SMS using saved SchoolConfig.smsSettings (with .env fallback)
// =============================================================================
export const testSmsConnection = async (req, res, next) => {
    try {
        const { recipientPhone } = testSmsSchema.parse(req.body);
        const normalized = normalizeIndianPhone(recipientPhone);
        if (!normalized) {
            return error(res, 'Please enter a valid 10-digit Indian mobile number (e.g. 9876543210)', 400);
        }

        const result = await sendSmsDirect({
            to: normalized.e164,
            message: 'School ERP Test SMS: Your SMS gateway configuration is working.',
        });

        await recordAuditLog(req, {
            action: 'SCHOOL_SMS_TEST_DISPATCHED',
            entityType: 'SchoolConfig',
            summary: {
                to: normalized.e164,
                provider: result.provider || 'LOG',
                dispatched: result.dispatched || 'unknown',
            },
        });

        return success(
            res,
            {
                to: normalized.e164,
                provider: result.provider || 'LOG',
                dispatched: result.dispatched || 'logged',
                channel: 'SMS',
            },
            `Test SMS (${result.provider || 'LOG'}) processed for ${normalized.e164}`
        );
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// PUT /api/school-config/grade-scale
// Update Grading Scale & Exam Rules in SchoolConfig.gradeScale (JSONB)
// =============================================================================
export const updateGradeScaleSettings = async (req, res, next) => {
    try {
        const parsed = updateGradeScaleSchema.parse(req.body);
        let config = await SchoolConfig.findOne();

        if (!config) {
            config = await SchoolConfig.create({
                schoolName: 'School ERP',
                gradeScale: parsed,
            });
        } else {
            config = await config.update({ gradeScale: parsed });
        }

        await recordAuditLog(req, {
            action: 'SCHOOL_GRADE_SCALE_UPDATED',
            entityType: 'SchoolConfig',
            entityId: config.id,
            summary: {
                bandCount: parsed.bands.length,
                passingPercentage: parsed.passingPercentage,
                graceMarksAllowed: parsed.graceMarksAllowed,
                roundingRule: parsed.roundingRule,
            },
        });

        return success(res, config.gradeScale, 'Grading & exam rules updated successfully');
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// PUT /api/school-config/fee-policy
// Update Fee Reminders & Late Fine Policy in SchoolConfig.feeReminderSettings
// =============================================================================
export const updateFeePolicySettings = async (req, res, next) => {
    try {
        const parsed = updateFeePolicySchema.parse(req.body);
        const startDays = Number(parsed.startDaysBeforeDue ?? 7);
        const derivedDays =
            Array.isArray(parsed.daysBeforeDue) && parsed.daysBeforeDue.length > 0
                ? parsed.daysBeforeDue
                : Array.from(new Set([startDays, Math.min(startDays, 3), Math.min(startDays, 1)])).filter((d) => d >= 0);

        const payloadToStore = {
            ...parsed,
            daysBeforeDue: derivedDays,
        };

        let config = await SchoolConfig.findOne();
        if (!config) {
            config = await SchoolConfig.create({
                schoolName: 'School ERP',
                feeReminderSettings: payloadToStore,
            });
        } else {
            config = await config.update({ feeReminderSettings: payloadToStore });
        }

        await recordAuditLog(req, {
            action: 'SCHOOL_FEE_POLICY_UPDATED',
            entityType: 'SchoolConfig',
            entityId: config.id,
            summary: {
                remindersEnabled: payloadToStore.enabled,
                channels: payloadToStore.channels,
                lateFineEnabled: payloadToStore.lateFine?.enabled,
            },
        });

        return success(res, config.feeReminderSettings, 'Fee reminder & late fine policy updated successfully');
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// PUT /api/school-config/numbering
// Update ID & Numbering Rules in SchoolConfig.numberingSettings
// =============================================================================
export const updateNumberingSettings = async (req, res, next) => {
    try {
        const parsed = updateNumberingSettingsSchema.parse(req.body);
        let config = await SchoolConfig.findOne();

        if (!config) {
            config = await SchoolConfig.create({
                schoolName: 'School ERP',
                numberingSettings: parsed,
            });
        } else {
            config = await config.update({ numberingSettings: parsed });
        }

        await recordAuditLog(req, {
            action: 'SCHOOL_NUMBERING_SETTINGS_UPDATED',
            entityType: 'SchoolConfig',
            entityId: config.id,
            summary: {
                sequenceReset: parsed.sequenceReset,
                academicYearAutoRollover: parsed.academicYearAutoRollover,
            },
        });

        return success(res, config.numberingSettings, 'ID & numbering rules updated successfully');
    } catch (err) {
        next(err);
    }
};

// =============================================================================
// GET /api/school-config/audit-logs
// Role-scoped System Audit Log Viewer (Admin / Super Admin / Principal)
// =============================================================================
export const getSchoolAuditLogs = async (req, res, next) => {
    try {
        const { page, limit, offset } = parsePagination(req.query, { defaultLimit: 25, maxLimit: 100 });
        const where = {};
        if (req.query.action) where.action = String(req.query.action).trim();
        if (req.query.entityType) where.entityType = String(req.query.entityType).trim();
        if (req.query.academicYearId) where.academicYearId = String(req.query.academicYearId).trim();

        const { count, rows } = await SystemAuditLog.findAndCountAll({
            where,
            include: [
                {
                    model: User,
                    as: 'actor',
                    attributes: ['id', 'userId', 'firstName', 'lastName', 'email'],
                    required: false,
                },
            ],
            order: [['createdAt', 'DESC']],
            limit,
            offset,
        });

        return success(res, {
            logs: rows,
            pagination: {
                total: count,
                page,
                limit,
                pages: Math.ceil(count / limit),
            },
        });
    } catch (err) {
        next(err);
    }
};

