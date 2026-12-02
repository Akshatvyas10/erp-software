export const queryKeys = {
  users: {
    all: ['users'] as const,
    list: (params?: Record<string, unknown>) => ['users', 'list', params] as const,
    detail: (id: string) => ['users', 'detail', id] as const,
  },
  students: {
    all: ['students'] as const,
    list: (params?: Record<string, unknown>) => ['students', 'list', params] as const,
    detail: (id: string) => ['students', 'detail', id] as const,
  },
  teachers: {
    all: ['teachers'] as const,
    list: (params?: Record<string, unknown>) => ['teachers', 'list', params] as const,
    detail: (id: string) => ['teachers', 'detail', id] as const,
  },
  classrooms: {
    all: ['classrooms'] as const,
    list: (params?: Record<string, unknown>) => ['classrooms', 'list', params] as const,
    detail: (id: string) => ['classrooms', 'detail', id] as const,
  },
  subjects: {
    all: ['subjects'] as const,
    list: () => ['subjects', 'list'] as const,
  },
  homeworks: {
    all: ['homeworks'] as const,
    detail: (id: string) => ['homeworks', 'detail', id] as const,
  },
  events: {
    all: ['events'] as const,
  },
  fees: {
    all: ['fees'] as const,
    summary: () => ['fees', 'summary'] as const,
    heads: (params?: Record<string, unknown>) => ['fees', 'heads', params] as const,
    structures: (params?: Record<string, unknown>) => ['fees', 'structures', params] as const,
    structureDetail: (id: string) => ['fees', 'structures', id] as const,
    invoices: (params?: Record<string, unknown>) => ['fees', 'invoices', params] as const,
    invoiceDetail: (id: string) => ['fees', 'invoices', id] as const,
    receiptDetail: (id: string) => ['fees', 'receipts', id] as const,
    studentLedger: (studentId: string, params?: Record<string, unknown>) => ['fees', 'ledger', studentId, params] as const,
    remindersEligible: (params?: Record<string, unknown>) => ['fees', 'reminders', 'eligible', params] as const,
    reminderLogs: (params?: Record<string, unknown>) => ['fees', 'reminders', 'logs', params] as const,
    reminderSettings: () => ['fees', 'reminders', 'settings'] as const,
    defaulters: (params?: Record<string, unknown>) => ['fees', 'defaulters', params] as const,
    reversalsLog: (params?: Record<string, unknown>) => ['fees', 'reversals', params] as const,
    refunds: (params?: Record<string, unknown>) => ['fees', 'refunds', params] as const,
    reports: (params?: Record<string, unknown>) => ['fees', 'reports', params] as const,
    counterHistory: (params?: Record<string, unknown>) => ['fees', 'counter-history', params] as const,
    collectionTargets: (params?: Record<string, unknown>) => ['fees', 'collection-targets', params] as const,
  },
} as const;

export default queryKeys;
