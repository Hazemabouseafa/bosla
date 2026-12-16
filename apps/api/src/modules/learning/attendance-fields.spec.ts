import { expect, it } from 'vitest';
import { attendanceFields, attendanceOptions } from './attendance-fields';
import { attendancePrefix } from './certificate.helper';

const record = { recipientNameAr: 'أحمد علي', titleAr: attendancePrefix + 'تربية الدواجن' };
it('makes only complete translations available on older records', () => {
  expect(attendanceOptions(record)).toEqual({ ar: 'ready', en: 'name' });
  const updated = { ...record, user: { certificateNameAr: null, certificateNameEn: 'Ahmed Ali' } };
  expect(attendanceOptions(updated)).toEqual({ ar: 'ready', en: 'course' });
  expect(
    attendanceOptions({ ...updated, course: { publishedVersion: { titleAr: 'دواجن', titleEn: 'Poultry' } } }),
  ).toEqual({ ar: 'ready', en: 'ready' });
});
it('retains bilingual names and titles from issuance after a rename', () => {
  const fields = attendanceFields({
    ...record,
    recipientNameEn: 'Ahmed Ali',
    courseTitleEn: 'Poultry',
    user: { certificateNameAr: 'اسم جديد', certificateNameEn: 'New Name' },
    course: { publishedVersion: { titleAr: 'عنوان جديد', titleEn: 'Changed' } },
  });
  expect(fields).toEqual({
    ar: { recipient: 'أحمد علي', course: 'تربية الدواجن' },
    en: { recipient: 'Ahmed Ali', course: 'Poultry' },
  });
});
it('does not put a Latin name in the Arabic template', () => {
  expect(attendanceOptions({ ...record, recipientNameAr: 'Ahmed Ali', courseTitleEn: 'Poultry' })).toEqual({
    ar: 'name',
    en: 'ready',
  });
});
