import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { StudentIdCardPreview } from '@/features/school-config/components/templates/previews/StudentIdCardPreview';
import type { DocumentTemplateItem } from '@/features/school-config/api/documentTemplateApi';
import type { StudentIdCardData, SchoolBrandingInfo } from '../api/idCardApi';

interface StudentIdCardViewProps {
  card: StudentIdCardData;
  template?: Partial<DocumentTemplateItem>;
  cardRef?: React.RefObject<HTMLDivElement | null>;
}

export const StudentIdCardView: React.FC<StudentIdCardViewProps> = ({ card, template, cardRef }) => {
  const [activeSide, setActiveSide] = useState<'FRONT' | 'BACK'>('FRONT');
  const school: Partial<SchoolBrandingInfo> = card.schoolInfo || {};

  // If no custom template is passed from backend, use a standard CR80 default template
  const effectiveTemplate = template || {
    name: 'Standard Student ID Card (CR80)',
    type: 'STUDENT_ID_CARD',
    designConfig: {
      format: 'landscape',
      designKey: 'split_diagonal',
      header: {
        size: 'M',
        style: 'solid',
        showLogo: true,
        showSchoolName: true,
      },
      photoFrame: {
        shape: 'rounded_square',
        border: 'plain',
        position: 'left',
      },
      typography: {
        nameSize: 'M',
        density: 'compact',
        fontPreset: 'sans',
      },
      theme: {
        primaryColor: '#2563EB',
        secondaryColor: '#1E40AF',
        accentColor: '#3B82F6',
        textColor: '#0F172A',
        backgroundColor: '#FFFFFF',
      },
      dimensions: {
        showCutGuides: true,
      },
    },
    selectedFields: [
      { key: 'fullName', label: 'STUDENT NAME', visible: true, order: 1 },
      { key: 'admissionNumber', label: 'ADMISSION NO', visible: true, order: 2 },
      { key: 'rollNumber', label: 'ROLL NO', visible: true, order: 3 },
      { key: 'className', label: 'CLASS & SECTION', visible: true, order: 4 },
      { key: 'dob', label: 'DOB', visible: true, order: 5 },
      { key: 'bloodGroup', label: 'BLOOD GROUP', visible: true, order: 6 },
      { key: 'emergencyContact', label: 'EMERGENCY', visible: true, order: 7 },
      { key: 'busRoute', label: 'TRANSPORT', visible: true, order: 8 },
    ],
  };

  return (
    <div className="flex flex-col items-center justify-center w-full">
      {/* Front / Back Toggle Buttons Matching Teachers Portal */}
      <div className="flex items-center justify-center gap-2 mb-4 print:hidden">
        <Button
          type="button"
          size="sm"
          variant={activeSide === 'FRONT' ? 'default' : 'outline'}
          onClick={() => setActiveSide('FRONT')}
          className="h-8 px-4 text-xs font-semibold rounded-full shadow-xs"
        >
          Front Side
        </Button>
        <Button
          type="button"
          size="sm"
          variant={activeSide === 'BACK' ? 'default' : 'outline'}
          onClick={() => setActiveSide('BACK')}
          className="h-8 px-4 text-xs font-semibold rounded-full shadow-xs"
        >
          Back Side
        </Button>
      </div>

      {/* Preview Card Viewport (Same container & preview component as Teacher/Admin Portal) */}
      <div className="w-full flex items-center justify-center overflow-hidden p-3 sm:p-5 bg-muted/20 rounded-2xl border border-border/50">
        <div className="w-full max-w-[390px] flex justify-center [transform-origin:center_top] scale-95 sm:scale-100 transition-transform">
          <div
            ref={cardRef}
            id="student-id-card-printable"
            className="p-2 sm:p-3 bg-white/60 dark:bg-black/30 rounded-2xl shadow-inner border border-border/40 shrink-0"
          >
            <StudentIdCardPreview
              template={effectiveTemplate as Partial<DocumentTemplateItem>}
              schoolName={school.schoolName}
              logoUrl={school.logoUrl}
              schoolInfo={school}
              activeSide={activeSide}
              data={{
                ...card,
                rollNumber: card.rollNumber !== undefined ? String(card.rollNumber) : undefined,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
