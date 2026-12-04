import { z } from 'zod';

export const INSTRUCTOR_APPLICATION_STATUSES = [
  'PENDING',
  'APPROVED',
  'REJECTED',
] as const;

export type InstructorApplicationStatusCode =
  (typeof INSTRUCTOR_APPLICATION_STATUSES)[number];

export const INSTRUCTOR_APPLICATION_DECISION_ACTIONS = [
  'SUBMITTED',
  'RESUBMITTED',
  'APPROVED',
  'REJECTED',
] as const;

export type InstructorApplicationDecisionAction =
  (typeof INSTRUCTOR_APPLICATION_DECISION_ACTIONS)[number];

export const INSTRUCTOR_APPLICATION_FIELD_LIMITS = {
  textMinLength: 10,
  textMaxLength: 2500,
  rejectionReasonMinLength: 5,
  rejectionReasonMaxLength: 1000,
} as const;

export const instructorApplicationSchema = z.object({
  professionalBio: z
    .string({ message: 'يرجى كتابة نبذة مهنية واضحة عنك' })
    .trim()
    .min(
      INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMinLength,
      'النبذة المهنية مطلوبة ويجب أن لا تقل عن 10 أحرف',
    )
    .max(
      INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMaxLength,
      'النبذة المهنية يجب أن لا تتجاوز 2500 حرف',
    ),
  academicQualifications: z
    .string({ message: 'يرجى إدخال المؤهلات العلمية والتخصص والجهة التعليمية' })
    .trim()
    .min(
      INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMinLength,
      'المؤهلات العلمية مطلوبة ويجب أن لا تقل عن 10 أحرف',
    )
    .max(
      INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMaxLength,
      'المؤهلات العلمية يجب أن لا تتجاوز 2500 حرف',
    ),
  trainingExperience: z
    .string({ message: 'يرجى توضيح المؤهلات والخبرات التدريبية' })
    .trim()
    .min(
      INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMinLength,
      'المؤهلات والخبرات التدريبية مطلوبة ويجب أن لا تقل عن 10 أحرف',
    )
    .max(
      INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMaxLength,
      'الخبرات التدريبية يجب أن لا تتجاوز 2500 حرف',
    ),
  fieldExperience: z
    .string({ message: 'يرجى توضيح الخبرات الميدانية والمشروعات العملية' })
    .trim()
    .min(
      INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMinLength,
      'الخبرات الميدانية مطلوبة ويجب أن لا تقل عن 10 أحرف',
    )
    .max(
      INSTRUCTOR_APPLICATION_FIELD_LIMITS.textMaxLength,
      'الخبرات الميدانية يجب أن لا تتجاوز 2500 حرف',
    ),
});

export type InstructorApplicationSubmitInput = z.infer<
  typeof instructorApplicationSchema
>;

export const reviewInstructorApplicationSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED'], {
      message: 'اختر قرارًا صالحًا للمراجعة (قبول أو رفض)',
    }),
    rejectionReason: z
      .string()
      .trim()
      .max(
        INSTRUCTOR_APPLICATION_FIELD_LIMITS.rejectionReasonMaxLength,
        'سبب الرفض يجب أن لا يتجاوز 1000 حرف',
      )
      .optional(),
  })
  .superRefine((val, ctx) => {
    if (val.decision === 'REJECTED') {
      const reason = (val.rejectionReason || '').trim();
      if (reason.length < INSTRUCTOR_APPLICATION_FIELD_LIMITS.rejectionReasonMinLength) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['rejectionReason'],
          message: 'يرجى كتابة سبب مختصر للرفض (5 أحرف على الأقل) ليظهر للمتقدم',
        });
      }
    }
  });

export type ReviewInstructorApplicationInput = z.infer<
  typeof reviewInstructorApplicationSchema
>;
