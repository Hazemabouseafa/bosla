import { attendanceTitle } from './certificate.helper';

export const certificateNames = { certificateNameAr: true, certificateNameEn: true } as const;
export const courseNames = { publishedVersion: { select: { titleAr: true, titleEn: true } } } as const;

type RecordFields = {
  recipientNameAr: string;
  recipientNameEn?: string | null;
  titleAr: string;
  courseTitleEn?: string | null;
  user?: { certificateNameAr: string | null; certificateNameEn: string | null };
  course?: { publishedVersion: { titleAr: string; titleEn?: string | null } | null } | null;
};

export const englishText = (value?: string | null) =>
  value && /[A-Za-z]/.test(value) && !/\p{Script=Arabic}/u.test(value) ? value.trim() : '';
const arabicText = (value?: string | null) => (value && /\p{Script=Arabic}/u.test(value) ? value.trim() : '');

export function attendanceFields(cert: RecordFields) {
  const title = attendanceTitle(cert.titleAr, cert.course?.publishedVersion?.titleAr);
  return {
    ar: {
      recipient: arabicText(cert.recipientNameAr) || arabicText(cert.user?.certificateNameAr),
      course: arabicText(title),
    },
    en: {
      recipient:
        englishText(cert.recipientNameEn) ||
        englishText(cert.recipientNameAr) ||
        englishText(cert.user?.certificateNameEn),
      course:
        englishText(cert.courseTitleEn) ||
        englishText(cert.course?.publishedVersion?.titleEn) ||
        englishText(title),
    },
  };
}

export function attendanceOptions(cert: RecordFields) {
  const { ar, en } = attendanceFields(cert);
  const status = (fields: typeof ar) => (!fields.recipient ? 'name' : !fields.course ? 'course' : 'ready');
  return { ar: status(ar), en: status(en) };
}
