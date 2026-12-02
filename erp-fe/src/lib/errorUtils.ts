import axios from "axios";

export interface ApiErrorPayload {
    message?: string;
    errors?: Array<{ field?: string; message: string }>;
}

/**
 * Extracts a safe, user-facing error message from an unknown thrown value (Axios or Error).
 */
export function getApiErrorMessage(err: unknown, fallback = "An unexpected error occurred"): string {
    if (axios.isAxiosError<ApiErrorPayload>(err)) {
        const data = err.response?.data;
        if (data?.message) return data.message;
        if (Array.isArray(data?.errors) && data.errors.length > 0) {
            return data.errors[0].message;
        }
        return err.message || fallback;
    }
    if (err instanceof Error) {
        return err.message || fallback;
    }
    if (typeof err === "string" && err.trim()) {
        return err;
    }
    return fallback;
}

