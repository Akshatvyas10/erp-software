import api from "@/lib/api";

export interface SmsSettings {
    provider: 'LOG' | 'MSG91' | 'TWILIO';
    senderId?: string;
    baseUrl?: string;
    apiKey?: string;
    dltEntityId?: string;
    dltTemplates?: Record<string, string>;
    isConfigured?: boolean;
}

export type FeatureChannelToggle = {
    email: boolean;
    sms: boolean;
};

export type NotificationFeatureToggles = Record<string, FeatureChannelToggle>;

export type RoundingRule = 'NONE' | 'ROUND_UP' | 'ROUND_NEAREST' | 'ROUND_DOWN';

export interface GradeBand {
    grade: string;
    minPercentage: number;
    maxPercentage: number;
    gradePoint?: number | null;
    remarks?: string;
}

export interface GradeScaleConfig {
    bands: GradeBand[];
    passingPercentage: number;
    graceMarksAllowed: boolean;
    maxGraceMarks: number;
    roundingRule: RoundingRule;
}

export interface LateFinePolicy {
    enabled: boolean;
    graceDays: number;
    fineType: 'FIXED' | 'PERCENTAGE';
    fineValue: number;
    maxCap?: number | null;
    applyScope: 'PER_INSTALLMENT' | 'TOTAL_PENDING';
}

export interface FeePolicySettings {
    enabled: boolean;
    startDaysBeforeDue: number;
    daysBeforeDue?: number[];
    maxRemindersPerDay: number;
    channels: 'EMAIL' | 'SMS' | 'BOTH';
    remindBeforeExam?: boolean;
    lateFine: LateFinePolicy;
}

export interface NumberingRule {
    format: string;
    padding: number;
}

export interface NumberingSettings {
    sequenceReset: 'YEARLY' | 'CONTINUOUS';
    academicYearAutoRollover: boolean;
    admission: NumberingRule;
    employee: NumberingRule;
    invoice: NumberingRule;
    receipt: NumberingRule;
    certificate?: NumberingRule;
}

export interface SchoolBankAccount {
    bankName: string;
    accountHolderName: string;
    accountNumber: string;
    ifscCode: string;
    branchName?: string;
    upiId?: string;
    isPrimary?: boolean;
}

export interface SchoolConfigData {
    schoolName: string;
    tagline?: string;
    logoUrl?: string;
    watermarkUrl?: string;
    primaryPhone?: string;
    secondaryPhone?: string;
    email?: string;
    website?: string;
    addressLine1?: string;
    addressLine2?: string;
    city?: string;
    state?: string;
    pincode?: string;
    country?: string;
    boardType?: "CBSE" | "ICSE" | "IB" | "STATE_BOARD" | "OTHER";
    affiliationNumber?: string;
    schoolCode?: string;
    taxId?: string;
    currencySymbol?: string;
    timezone?: string;
    principalSignatureUrl?: string;
    authorizedSignatoryName?: string;
    authorizedSignatoryDesignation?: string;
    stampUrl?: string;
    owners?: Array<Record<string, unknown>>;
    bankDetails?: {
        accounts?: SchoolBankAccount[];
        [key: string]: unknown;
    };
    smtpSettings?: SmtpSettings;
    activeTheme?: string;
    smsEnabled?: boolean;
    emailEnabled?: boolean;
    smsSettings?: SmsSettings;
    notificationFeatureToggles?: NotificationFeatureToggles;
    gradeScale?: GradeScaleConfig | GradeBand[] | null;
    feeReminderSettings?: FeePolicySettings | null;
    numberingSettings?: NumberingSettings | null;
}

export interface SmtpSettings {
    host: string;
    port: number;
    encryption: 'NONE' | 'SSL' | 'TLS';
    username: string;
    password?: string;
    fromName: string;
    fromEmail: string;
    replyTo?: string;
    isConfigured?: boolean;
    lastTestedAt?: string | null;
    connectionStatus?: 'SUCCESS' | 'FAILED' | 'UNTESTED';
}

export const getSchoolConfig = async (): Promise<SchoolConfigData> => {
    const response = await api.get("/school-config");
    return response.data.data;
};

export const updateSchoolConfig = async (formData: FormData): Promise<SchoolConfigData> => {
    const response = await api.post("/school-config", formData, {
        headers: {
            "Content-Type": "multipart/form-data",
        },
    });
    return response.data.data;
};

export const updateSmtpConfig = async (data: SmtpSettings): Promise<SmtpSettings> => {
    const response = await api.put("/school-config/smtp", data);
    return response.data.data;
};

export const testEmailConnection = async (recipientEmail: string): Promise<{ connectionStatus: string; lastTestedAt: string }> => {
    const response = await api.post("/school-config/test-email", { recipientEmail });
    return response.data.data;
};

export const updateActiveTheme = async (activeTheme: string): Promise<{ activeTheme: string }> => {
    const response = await api.put("/school-config/theme", { activeTheme });
    return response.data.data;
};

export interface NotificationSettingsPayload {
    smsEnabled: boolean;
    emailEnabled: boolean;
    smsSettings?: SmsSettings;
    notificationFeatureToggles?: NotificationFeatureToggles;
    gradeScale?: GradeScaleConfig | GradeBand[] | null;
    feeReminderSettings?: FeePolicySettings | null;
    numberingSettings?: NumberingSettings | null;
}

export const updateNotificationSettings = async (
    payload: NotificationSettingsPayload
): Promise<{
    smsEnabled: boolean;
    emailEnabled: boolean;
    smsSettings: SmsSettings;
    notificationFeatureToggles: NotificationFeatureToggles;
}> => {
    const response = await api.put("/school-config/notifications", payload);
    return response.data.data;
};

export const testSmsConnection = async (
    recipientPhone: string
): Promise<{ to: string; provider: string; dispatched: string; channel: string }> => {
    const response = await api.post("/school-config/test-sms", { recipientPhone });
    return response.data.data;
};

export const updateGradeScaleSettings = async (
    payload: GradeScaleConfig
): Promise<GradeScaleConfig> => {
    const response = await api.put("/school-config/grade-scale", payload);
    return response.data.data;
};

export const updateFeePolicySettings = async (
    payload: FeePolicySettings
): Promise<FeePolicySettings> => {
    const response = await api.put("/school-config/fee-policy", payload);
    return response.data.data;
};

export const updateNumberingSettings = async (
    payload: NumberingSettings
): Promise<NumberingSettings> => {
    const response = await api.put("/school-config/numbering", payload);
    return response.data.data;
};

