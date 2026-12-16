type Credential = { kind?: string; targetType?: string };

export function hasAttendancePdf(cert?: Credential | null): boolean {
  return cert?.kind === 'ATTENDANCE_COMPLETION' && cert.targetType === 'COURSE';
}

export function attendancePdfUrl(code: string, locale: 'ar' | 'en'): string {
  return '/api/v1/lms/certificates/' + encodeURIComponent(code) + '/download.pdf?locale=' + locale;
}
