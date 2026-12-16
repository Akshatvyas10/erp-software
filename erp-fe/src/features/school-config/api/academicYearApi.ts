import api from '@/lib/api';

export interface AcademicYear {
    id: string;
    name: string;
    startDate: string;
    endDate: string;
    status: 'UPCOMING' | 'ACTIVE' | 'COMPLETED';
    isCurrent: boolean;
    notes?: string | null;
    createdAt?: string;
    updatedAt?: string;
}

export const fetchAcademicYears = async (): Promise<AcademicYear[]> => {
    const res = await api.get('/academic-years');
    return res.data.data || [];
};

export const fetchCurrentAcademicYear = async (): Promise<AcademicYear | null> => {
    const res = await api.get('/academic-years/current');
    return res.data.data || null;
};

export const syncAcademicYearFromCalendar = async (payload: {
    sessionStartDate: string;
    sessionEndDate: string;
}): Promise<AcademicYear> => {
    const res = await api.post('/academic-years/sync-calendar', payload);
    return res.data.data;
};

export const activateAcademicYear = async (
    id: string,
    payload: { identifier: string; password: string }
): Promise<AcademicYear> => {
    const res = await api.post(`/academic-years/${id}/activate`, payload);
    return res.data.data;
};

export const updateAcademicYear = async (
    id: string,
    data: { name?: string; startDate?: string; endDate?: string; notes?: string }
): Promise<AcademicYear> => {
    const res = await api.patch(`/academic-years/${id}`, data);
    return res.data.data;
};

export const createAcademicYear = async (payload: {
    name: string;
    startDate: string;
    endDate: string;
    notes?: string | null;
    activate?: boolean;
    carryForwardClassrooms?: boolean;
    sourceAcademicYearId?: string | null;
}): Promise<AcademicYear> => {
    const res = await api.post('/academic-years', payload);
    return res.data.data;
};

export const deleteAcademicYear = async (
    id: string,
    payload: { password: string; confirmFinancialDeletion?: boolean }
): Promise<{
    success: boolean;
    sessionId: string;
    sessionName: string;
    deletedCounts: Record<string, number>;
}> => {
    const res = await api.delete(`/academic-years/${id}`, { data: payload });
    return res.data.data;
};
