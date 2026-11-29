import type {
  CareerEmploymentTypeValue,
  CareerWorkModeValue,
  JobApplicationStatusValue,
} from '@bosla/shared';

export const WORK_MODE_OPTIONS: Array<{
  value: CareerWorkModeValue;
  labelAr: string;
  labelEn: string;
}> = [
  { value: 'ONSITE', labelAr: 'حضوري', labelEn: 'On-site' },
  { value: 'REMOTE', labelAr: 'عن بُعد', labelEn: 'Remote' },
  { value: 'HYBRID', labelAr: 'هجين', labelEn: 'Hybrid' },
];

export const EMPLOYMENT_TYPE_OPTIONS: Array<{
  value: CareerEmploymentTypeValue;
  labelAr: string;
  labelEn: string;
}> = [
  { value: 'FULL_TIME', labelAr: 'دوام كامل', labelEn: 'Full-Time' },
  { value: 'PART_TIME', labelAr: 'دوام جزئي', labelEn: 'Part-Time' },
  { value: 'CONTRACT', labelAr: 'تعاقد', labelEn: 'Contract' },
  { value: 'FREELANCE', labelAr: 'عمل حر / بالمشروع', labelEn: 'Freelance' },
  { value: 'INTERNSHIP', labelAr: 'تدريب عملي', labelEn: 'Internship' },
];

export const APPLICATION_STATUS_META: Record<
  JobApplicationStatusValue,
  {
    labelAr: string;
    labelEn: string;
    tone: 'neutral' | 'info' | 'warning' | 'success' | 'danger' | 'purple';
  }
> = {
  NEW: { labelAr: 'جديد', labelEn: 'New', tone: 'info' },
  IN_REVIEW: { labelAr: 'قيد المراجعة', labelEn: 'In Review', tone: 'warning' },
  SHORTLISTED: { labelAr: 'قائمة مختصرة', labelEn: 'Shortlisted', tone: 'purple' },
  INTERVIEW: { labelAr: 'مقابلة', labelEn: 'Interview', tone: 'info' },
  ACCEPTED: { labelAr: 'مقبول', labelEn: 'Accepted', tone: 'success' },
  REJECTED: { labelAr: 'مرفوض', labelEn: 'Rejected', tone: 'danger' },
};

export function getWorkModeLabel(mode: string | null | undefined, isEn: boolean): string {
  const found = WORK_MODE_OPTIONS.find((o) => o.value === mode) || WORK_MODE_OPTIONS[0];
  return isEn ? found.labelEn : found.labelAr;
}

export function getEmploymentTypeLabel(code: string | null | undefined, isEn: boolean): string {
  const found = EMPLOYMENT_TYPE_OPTIONS.find((o) => o.value === code) || EMPLOYMENT_TYPE_OPTIONS[0];
  return isEn ? found.labelEn : found.labelAr;
}

export function formatSalaryRangeText(params: {
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  isEn: boolean;
  formatNumber: (v: number) => string;
}): string | null {
  const { salaryMin, salaryMax, salaryCurrency, isEn, formatNumber } = params;
  const cur = salaryCurrency || 'EGP';
  if (salaryMin != null && salaryMax != null) {
    return `${formatNumber(salaryMin)} – ${formatNumber(salaryMax)} ${cur}`;
  }
  if (salaryMin != null) {
    return `${isEn ? 'From' : 'يبدأ من'} ${formatNumber(salaryMin)} ${cur}`;
  }
  if (salaryMax != null) {
    return `${isEn ? 'Up to' : 'حتى'} ${formatNumber(salaryMax)} ${cur}`;
  }
  return null;
}

export function formatFileSizeLabel(bytes: number, isEn: boolean): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return isEn ? '0 KB' : '0 ك.ب';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} ${isEn ? 'MB' : 'م.ب'}`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} ${isEn ? 'KB' : 'ك.ب'}`;
}
