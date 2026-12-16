import api from "@/lib/api";

export type NotificationStatus =
    | "SCHEDULED"
    | "QUEUED"
    | "PROCESSING"
    | "SENT"
    | "PARTIAL"
    | "FAILED"
    | "CANCELED";

export interface NotificationJob {
    id: string;
    academicYearId?: string | null;
    featureKey: string;
    title: string;
    message: string;
    channels: string;
    sendEmail: boolean;
    sendSms: boolean;
    mode: "SINGLE_STUDENT" | "BULK";
    targetAudience: string;
    targetClassId?: string | null;
    studentId?: string | null;
    recipientSummary?: string | null;
    totalRecipients: number;
    sentCount: number;
    failedCount: number;
    channelStats?: {
        emailSent?: number;
        emailFailed?: number;
        smsSent?: number;
        smsFailed?: number;
    };
    status: NotificationStatus;
    scheduledFor?: string | null;
    sentAt?: string | null;
    errorSummary?: string | null;
    isUrgent?: boolean;
    createdAt: string;
}

export interface SendNotificationPayload {
    title: string;
    message: string;
    featureKey?: string;
    sendEmail: boolean;
    sendSms: boolean;
    mode: "SINGLE_STUDENT" | "BULK";
    targetAudience?: "ALL" | "STAFF" | "STUDENTS" | "CLASS";
    targetClassId?: string | null;
    studentId?: string | null;
    recipientSummary?: string;
    scheduledFor?: string | null;
    isUrgent?: boolean;
}

export const getNotifications = async (params: {
    tab?: "all" | "scheduled" | "remaining" | "sent" | "failed";
    channel?: string;
    page?: number;
    limit?: number;
}): Promise<{
    items: NotificationJob[];
    pagination: { total: number; page: number; limit: number; totalPages: number };
}> => {
    const { data } = await api.get("/notifications", { params });
    return data.data;
};

export const sendOrScheduleNotification = async (
    payload: SendNotificationPayload
): Promise<{ job: NotificationJob; quietHoursWarning: boolean }> => {
    const { data } = await api.post("/notifications/send", payload);
    return data.data;
};

export const retryNotification = async (id: string): Promise<{ job: NotificationJob }> => {
    const { data } = await api.post(`/notifications/${id}/retry`);
    return data.data;
};

export const deleteNotification = async (id: string): Promise<{ deleted: boolean; id: string }> => {
    const { data } = await api.delete(`/notifications/${id}`);
    return data.data;
};
