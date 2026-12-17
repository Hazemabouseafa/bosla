type Credential = { kind?: string; targetType?: string };

export function hasAttendancePdf(cert?: Credential | null): boolean {
  return cert?.kind === 'ATTENDANCE_COMPLETION' && cert.targetType === 'COURSE';
}

export function attendancePdfUrl(code: string, locale: 'ar' | 'en'): string {
  return '/api/v1/lms/certificates/' + encodeURIComponent(code) + '/download.pdf?locale=' + locale;
}

type DownloadResult = 'saved' | 'missing' | 'revoked' | 'incomplete' | 'limited' | 'failed';

export async function downloadAttendancePdf(code: string, locale: 'ar' | 'en'): Promise<DownloadResult> {
  const response = await fetch(attendancePdfUrl(code, locale), {
    headers: { Accept: 'application/pdf' },
    cache: 'no-store',
  });
  if (!response.ok) {
    switch (response.status) {
      case 400: return 'incomplete';
      case 404: return 'missing';
      case 410: return 'revoked';
      case 429: return 'limited';
      default: return 'failed';
    }
  }

  // Only expose a download after the complete PDF has arrived, even on a 200 error page.
  const file = await response.blob();
  if (await file.slice(0, 5).text() !== '%PDF-' ||
      !(await file.slice(-1024).text()).trimEnd().endsWith('%%EOF')) return 'failed';

  const url = URL.createObjectURL(file.slice(0, file.size, 'application/pdf'));
  const link = document.createElement('a');
  link.download = `bosla-${encodeURIComponent(code)}-${locale}.pdf`;
  link.href = url;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    // Some mobile browsers start consuming the blob asynchronously.
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
  return 'saved';
}
