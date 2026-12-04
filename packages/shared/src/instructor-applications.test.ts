import { describe, expect, it } from 'vitest';
import {
  instructorApplicationSchema,
  reviewInstructorApplicationSchema,
} from './instructor-applications';

describe('instructor-applications schemas', () => {
  const validPayload = {
    professionalBio: 'طبيب بيطري استشاري بخبرة 10 سنوات في إدارة مزارع التسمين والأمهات.',
    academicQualifications: 'بكالوريوس الطب البيطري - جامعة القاهرة، وماجستير تغذية الدواجن.',
    trainingExperience: 'تدريب أكثر من 400 طبيب ومهندس زراعي على برامج الأمن الحيوي والتحصينات.',
    fieldExperience: 'الإشراف الفني على 18 مزرعة دواجن تجارية ومشاريع تطوير الأعلاف في الدلتا.',
  };

  it('accepts valid 4-field instructor application and trims whitespace', () => {
    const parsed = instructorApplicationSchema.parse({
      professionalBio: `  ${validPayload.professionalBio}  `,
      academicQualifications: ` ${validPayload.academicQualifications} `,
      trainingExperience: ` ${validPayload.trainingExperience} `,
      fieldExperience: ` ${validPayload.fieldExperience} `,
    });
    expect(parsed).toEqual(validPayload);
  });

  it('rejects missing or too-short fields individually', () => {
    const res = instructorApplicationSchema.safeParse({
      professionalBio: 'قصير',
      academicQualifications: validPayload.academicQualifications,
      trainingExperience: '   ',
      fieldExperience: validPayload.fieldExperience,
    });
    expect(res.success).toBe(false);
    if (!res.success) {
      const paths = res.error.issues.map((i) => i.path.join('.'));
      expect(paths).toContain('professionalBio');
      expect(paths).toContain('trainingExperience');
      expect(paths).not.toContain('academicQualifications');
      expect(paths).not.toContain('fieldExperience');
    }
  });

  it('requires rejectionReason when decision is REJECTED but allows empty reason on APPROVED', () => {
    expect(
      reviewInstructorApplicationSchema.safeParse({
        decision: 'APPROVED',
      }).success,
    ).toBe(true);

    const missingReason = reviewInstructorApplicationSchema.safeParse({
      decision: 'REJECTED',
      rejectionReason: '   ',
    });
    expect(missingReason.success).toBe(false);
    if (!missingReason.success) {
      expect(missingReason.error.issues[0]?.path).toEqual(['rejectionReason']);
    }

    expect(
      reviewInstructorApplicationSchema.safeParse({
        decision: 'REJECTED',
        rejectionReason: 'يرجى تفصيل الخبرات الميدانية والمشروعات العملية بشكل أوضح.',
      }).success,
    ).toBe(true);
  });
});
