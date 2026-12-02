import api from '@/lib/api';

import type { DocumentTemplateItem } from '@/features/school-config/api/documentTemplateApi';

export interface SchoolBrandingInfo {
  schoolName: string;
  tagline?: string;
  address: string;
  phone?: string;
  primaryPhone?: string;
  secondaryPhone?: string;
  email?: string;
  website?: string;
  logoUrl?: string;
  watermarkUrl?: string;
  boardType?: string;
  affiliationNumber?: string;
  schoolCode?: string;
  principalSignatureUrl?: string;
  stampUrl?: string;
  authorizedSignatoryName?: string;
  authorizedSignatoryDesignation?: string;
}

export interface StudentIdCardData {
  studentId: string;
  admissionNumber: string;
  rollNumber: string | number;
  fullName: string;
  firstName?: string;
  lastName?: string;
  photoUrl?: string;
  className: string;
  section: string;
  grade: string;
  academicYear: string;
  dob?: string;
  bloodGroup: string;
  emergencyContact: string;
  address: string;
  busRoute?: string;
  schoolInfo?: Partial<SchoolBrandingInfo>;
}

export interface IdCardResponse {
  template?: Partial<DocumentTemplateItem>;
  school: SchoolBrandingInfo;
  card: StudentIdCardData | null;
}

export interface CorrectionFieldConfig {
  key: string;
  label: string;
  description?: string;
  reason?: string;
}

export interface CorrectionConfigResponse {
  canRequestCorrection: boolean;
  allowedFields: CorrectionFieldConfig[];
  lockedFields: CorrectionFieldConfig[];
  maxPendingRequestsAllowed: number;
}

export interface RequestedChangeDetail {
  currentValue: string;
  requestedValue: string;
}

export interface ProfileCorrectionRequestItem {
  id: string;
  studentId: string;
  requestedByUserId: string;
  academicYearId?: string;
  requestedChanges: Record<string, RequestedChangeDetail>;
  reason: string;
  supportingDocumentUrl?: string | null;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  reviewerNote?: string | null;
  reviewedByUserId?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  requestedBy?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  reviewedBy?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
  academicYear?: {
    id: string;
    name: string;
    code: string;
  };
}

export interface SubmitCorrectionPayload {
  changes: Record<string, string>;
  reason: string;
  supportingDocumentUrl?: string;
  academicYearId?: string;
}

/**
 * Fetch digital ID card for current authenticated student or parent ward
 */
export const getMyStudentIdCard = async (): Promise<IdCardResponse> => {
  const res = await api.get('/portal/student/id-card');
  return res.data?.data;
};

/**
 * Fetch profile correction config, permissions, allowed & locked fields
 */
export const getMyCorrectionConfig = async (): Promise<CorrectionConfigResponse> => {
  const res = await api.get('/portal/student/profile-corrections/config');
  return res.data?.data;
};

/**
 * Fetch change history timeline of all correction requests submitted by this student
 */
export const getMyCorrectionHistory = async (): Promise<ProfileCorrectionRequestItem[]> => {
  const res = await api.get('/portal/student/profile-corrections');
  return res.data?.data || [];
};

/**
 * Submit a new profile correction / sync request
 */
export const submitMyCorrectionRequest = async (payload: SubmitCorrectionPayload): Promise<ProfileCorrectionRequestItem> => {
  const res = await api.post('/portal/student/profile-corrections', payload);
  return res.data?.data;
};
