import { z } from 'zod';

const schoolBankAccountSchema = z.object({
    bankName: z.string().trim().min(2, 'Bank name is required').max(120),
    accountHolderName: z.string().trim().min(2, 'Account holder name is required').max(150),
    accountNumber: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9]{4,30}$/, 'Account number must be 4–30 alphanumeric characters'),
    ifscCode: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{4}0[A-Z0-9]{6}$|^[A-Z0-9]{4,15}$/, 'Invalid IFSC code format'),
    branchName: z.string().trim().max(120).optional().default(''),
    upiId: z.string().trim().max(100).optional().default(''),
    isPrimary: z.boolean().optional().default(false),
});

const parseBankDetailsJson = (val, ctx) => {
    if (!val) return { accounts: [] };
    try {
        const raw = typeof val === 'string' ? JSON.parse(val) : val;
        const parsed = z.object({ accounts: z.array(schoolBankAccountSchema).max(20) }).safeParse(raw);
        if (!parsed.success) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                message: parsed.error.issues[0]?.message || 'Invalid school bank details',
            });
            return z.NEVER;
        }
        return { accounts: parsed.data.accounts };
    } catch {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid bankDetails JSON payload' });
        return z.NEVER;
    }
};

export const updateSchoolConfigSchema = z.object({
    schoolName: z.string().min(2, 'School name is required'),
    tagline: z.string().optional(),
    primaryPhone: z.string().optional(),
    secondaryPhone: z.string().optional(),
    email: z.string().email('Invalid email').optional().or(z.literal('')),
    website: z.string().url('Invalid URL').optional().or(z.literal('')),
    addressLine1: z.string().optional(),
    addressLine2: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    pincode: z.string().optional(),
    country: z.string().optional(),
    boardType: z.enum(['CBSE', 'ICSE', 'IB', 'STATE_BOARD', 'OTHER']).optional(),
    affiliationNumber: z.string().optional(),
    schoolCode: z.string().optional(),
    taxId: z.string().optional(),
    currencySymbol: z.string().default('₹'),
    timezone: z.string().default('Asia/Kolkata'),
    authorizedSignatoryName: z.string().optional(),
    authorizedSignatoryDesignation: z.string().optional(),
    owners: z.string().optional().transform(val => val ? JSON.parse(val) : []), // Sent as JSON string in form-data
    bankDetails: z.string().optional().transform(parseBankDetailsJson),
});

export const updateSmtpConfigSchema = z.object({
    host: z.string().min(1, 'SMTP Host is required'),
    port: z.coerce.number().int().min(1).max(65535, 'Invalid port'),
    encryption: z.enum(['NONE', 'SSL', 'TLS']),
    username: z.string().min(1, 'Username / Email is required'),
    password: z.string().optional(), // If empty, existing encrypted password is retained
    fromName: z.string().min(1, 'Sender Name is required'),
    fromEmail: z.string().email('Valid sender email is required'),
    replyTo: z.string().email('Valid reply-to email').optional().or(z.literal('')),
});

export const testEmailSchema = z.object({
    recipientEmail: z.string().email('Valid recipient email address is required'),
});

export const updateThemeSchema = z.object({
    activeTheme: z.string().min(1, 'Theme name is required'),
});

export const updateNotificationSettingsSchema = z.object({
    smsEnabled: z.boolean(),
    emailEnabled: z.boolean(),
    smsSettings: z
        .object({
            provider: z.enum(['LOG', 'MSG91', 'TWILIO']).default('LOG'),
            senderId: z.string().max(20).optional().default(''),
            baseUrl: z.string().max(255).optional().default(''),
            apiKey: z.string().max(255).optional().default(''),
            dltEntityId: z.string().max(60).optional().default(''),
            dltTemplates: z.record(z.string(), z.string().max(60)).optional(),
        })
        .optional(),
    notificationFeatureToggles: z
        .record(
            z.string(),
            z.object({
                email: z.boolean(),
                sms: z.boolean(),
            })
        )
        .optional(),
});

export const testSmsSchema = z.object({
    recipientPhone: z.string().min(10, 'Valid 10-digit Indian mobile number is required').max(15),
});

export const gradeBandSchema = z
    .object({
        grade: z.string().trim().min(1, 'Grade name is required').max(15),
        minPercentage: z.coerce.number().min(0, 'Min % must be >= 0').max(100, 'Min % must be <= 100'),
        maxPercentage: z.coerce.number().min(0, 'Max % must be >= 0').max(100, 'Max % must be <= 100'),
        gradePoint: z.coerce.number().min(0).max(100).optional().nullable(),
        remarks: z.string().trim().max(120).optional().default(''),
    })
    .refine((b) => b.minPercentage < b.maxPercentage, {
        message: 'Minimum percentage must be less than Maximum percentage',
        path: ['minPercentage'],
    });

export const updateGradeScaleSchema = z
    .object({
        bands: z.array(gradeBandSchema).min(1, 'At least one grade band is required'),
        passingPercentage: z.coerce.number().min(0).max(100).default(33),
        graceMarksAllowed: z.boolean().default(false),
        maxGraceMarks: z.coerce.number().min(0).max(50).default(0),
        roundingRule: z.enum(['NONE', 'ROUND_UP', 'ROUND_NEAREST', 'ROUND_DOWN']).default('ROUND_NEAREST'),
    })
    .superRefine((data, ctx) => {
        const sorted = [...data.bands].sort((a, b) => a.minPercentage - b.minPercentage);
        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i].minPercentage <= sorted[i - 1].maxPercentage) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: `Percentage range overlap between "${sorted[i - 1].grade}" (${sorted[i - 1].minPercentage}-${sorted[i - 1].maxPercentage}%) and "${sorted[i].grade}" (${sorted[i].minPercentage}-${sorted[i].maxPercentage}%)`,
                    path: ['bands'],
                });
                break;
            }
        }
    });

export const updateFeePolicySchema = z.object({
    enabled: z.boolean().default(false),
    startDaysBeforeDue: z.coerce.number().int().min(0).max(60).default(7),
    daysBeforeDue: z.array(z.coerce.number().int().min(0).max(60)).optional(),
    maxRemindersPerDay: z.coerce.number().int().min(1).max(10).default(1),
    channels: z.enum(['EMAIL', 'SMS', 'BOTH']).default('BOTH'),
    remindBeforeExam: z.boolean().optional().default(false),
    lateFine: z
        .object({
            enabled: z.boolean().default(false),
            graceDays: z.coerce.number().int().min(0).max(60).default(5),
            fineType: z.enum(['FIXED', 'PERCENTAGE']).default('FIXED'),
            fineValue: z.coerce.number().min(0).max(100000).default(0),
            maxCap: z.coerce.number().min(0).max(1000000).optional().nullable(),
            applyScope: z.enum(['PER_INSTALLMENT', 'TOTAL_PENDING']).default('PER_INSTALLMENT'),
        })
        .refine(
            (lf) => !(lf.fineType === 'PERCENTAGE' && lf.fineValue > 100),
            { message: 'Percentage fine cannot exceed 100%', path: ['fineValue'] }
        ),
});

const numberingRuleSchema = z.object({
    format: z
        .string()
        .trim()
        .min(3, 'Format is required')
        .max(60, 'Format must be 60 characters or fewer')
        .refine((v) => v.includes('{SEQ}'), {
            message: 'Format must include {SEQ} placeholder',
        }),
    padding: z.coerce.number().int().min(1).max(8).default(4),
});

export const updateNumberingSettingsSchema = z.object({
    sequenceReset: z.enum(['YEARLY', 'CONTINUOUS']).default('YEARLY'),
    academicYearAutoRollover: z.boolean().default(false),
    admission: numberingRuleSchema,
    employee: numberingRuleSchema,
    invoice: numberingRuleSchema,
    receipt: numberingRuleSchema,
    certificate: numberingRuleSchema.optional(),
});

