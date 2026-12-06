export interface AcademicSessionMeta {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  status: 'ACTIVE' | 'COMPLETED' | 'UPCOMING' | 'CLOSED' | 'ARCHIVED';
}

export interface AuditLogPayload {
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  academicYearId?: string | null;
  summary?: Record<string, unknown> | null;
  req?: unknown;
  transaction?: unknown;
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

declare global {
  namespace Express {
    interface Request {
      academicYear?: AcademicSessionMeta | null;
      academicYearId?: string | null;
      isActiveSession?: boolean;
      isHistoricalSession?: boolean;
    }
  }
}
