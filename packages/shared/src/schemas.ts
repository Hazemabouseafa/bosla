import { z } from 'zod';
import {
  DIFFICULTY_LEVELS,
  EDITORIAL_STATUSES,
  EVENT_REGISTRATION_STATUSES,
  LESSON_TYPES,
  MEMBERSHIP_INTERVALS,
  OFFLINE_EVENT_STATUSES,
  USER_ROLES,
} from './enums';
import { normalizePhoneToE164 } from './phone';

export const passwordSchema = z
  .string()
  .min(8, 'كلمة المرور يجب أن لا تقل عن 8 أحرف')
  .max(128, 'كلمة المرور طويلة جدًا')
  .regex(/[A-Za-z\u0600-\u06FF]/, 'يجب أن تحتوي كلمة المرور على حرف واحد على الأقل')
  .regex(/\d/, 'يجب أن تحتوي كلمة المرور على رقم واحد على الأقل');

export const phoneRegisterSchema = z
  .object({
    fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب').max(120),
    countryCode: z.string().trim().default('+20'),
    phoneNumber: z.string().trim().min(8, 'رقم الموبايل مطلوب').max(25),
    password: passwordSchema,
    confirmPassword: z.string(),
    acceptTerms: z.literal(true, {
      message: 'يجب الموافقة على الشروط والأحكام وسياسة الخصوصية',
    }),
    acceptPrivacy: z.literal(true, {
      message: 'يجب الموافقة على سياسة الخصوصية',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'كلمتا المرور غير متطابقتين',
    path: ['confirmPassword'],
  })
  .refine(
    (data) => normalizePhoneToE164(data.phoneNumber, data.countryCode) !== null,
    {
      message: 'أدخل رقم موبايل صحيحاً',
      path: ['phoneNumber'],
    },
  );

export const phoneLoginSchema = z.object({
  countryCode: z.string().trim().default('+20'),
  phoneNumber: z.string().trim().min(6, 'أدخل رقم الموبايل'),
  password: z.string().min(1, 'أدخل كلمة المرور'),
});

export const googleAuthSchema = z.object({
  credential: z.string().min(10, 'رمز مصادقة جوجل غير صالح'),
});

export const recoveryIdentifySchema = z.object({
  countryCode: z.string().trim().default('+20'),
  phoneNumber: z.string().trim().min(6, 'أدخل رقم الموبايل المسجل'),
});

export const recoveryWithCodeSchema = z.object({
  countryCode: z.string().trim().default('+20'),
  phoneNumber: z.string().trim().min(6, 'أدخل رقم الموبايل المسجل'),
  recoveryCode: z
    .string()
    .trim()
    .min(8, 'كود الاسترداد غير صالح')
    .max(64),
});

export const resetPasswordConfirmSchema = z
  .object({
    resetToken: z.string().min(20, 'رمز إعادة التعيين غير صالح'),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'كلمتا المرور غير متطابقتين',
    path: ['confirmPassword'],
  });

export const supportRecoverySchema = z.object({
  countryCode: z.string().trim().default('+20'),
  phoneNumber: z.string().trim().min(6, 'رقم الموبايل مطلوب'),
  fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب').max(120),
  notes: z.string().trim().min(10, 'يرجى توضيح تفاصيل المساعدة المطلوبة').max(1000),
});

export const createCourseSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(3)
    .max(120)
    .regex(/^[a-z0-9-]+$/, 'الرابط المختصر يجب أن يحتوي على حروف إنجليزية صغيرة وأرقام وشرطة فقط'),
  categoryId: z.string().optional().nullable(),
  isFree: z.boolean().default(false),
  priceCents: z.coerce.number().int().min(0).optional(),
  compareAtPriceCents: z.coerce.number().int().min(0).optional().nullable(),
  includedInMembership: z.boolean().optional(),
  allowIndividualPurchase: z.boolean().optional(),
  requireQuizPassForCertificate: z.boolean().optional(),
  difficulty: z.enum(DIFFICULTY_LEVELS).default('BEGINNER'),
  titleAr: z.string().trim().min(3, 'عنوان الكورس مطلوب').max(200),
  titleEn: z.string().trim().max(200).optional().nullable(),
  subtitleAr: z.string().trim().max(260).optional().nullable(),
  subtitleEn: z.string().trim().max(260).optional().nullable(),
  descriptionAr: z.string().trim().min(10, 'وصف الكورس مطلوب').max(5000),
  descriptionEn: z.string().trim().max(5000).optional().nullable(),
  thumbnailUrl: z.string().trim().max(500).optional().nullable(),
  posterUrl: z.string().trim().max(500).optional().nullable(),
  introVideoId: z.string().trim().optional().nullable(),
  coverFocalX: z.coerce.number().int().min(0).max(100).optional(),
  coverFocalY: z.coerce.number().int().min(0).max(100).optional(),
  coverFitMode: z.enum(['COVER', 'CONTAIN']).optional(),
  learningObjectives: z.array(z.string().trim().min(2)).default([]),
  learningObjectivesEn: z.array(z.string().trim().min(1)).optional().default([]),
  requirements: z.array(z.string().trim().min(2)).default([]),
  requirementsEn: z.array(z.string().trim().min(1)).optional().default([]),
});

// Zod 4 applies defaults even inside partial(). PATCH must never apply creation defaults.
export const updateCourseVersionSchema = createCourseSchema.partial().extend({
  isFree: createCourseSchema.shape.isFree.removeDefault().optional(),
  difficulty: createCourseSchema.shape.difficulty.removeDefault().optional(),
  learningObjectives: createCourseSchema.shape.learningObjectives.removeDefault().optional(),
  learningObjectivesEn: createCourseSchema.shape.learningObjectivesEn.removeDefault().optional(),
  requirements: createCourseSchema.shape.requirements.removeDefault().optional(),
  requirementsEn: createCourseSchema.shape.requirementsEn.removeDefault().optional(),
  introVideoId: z.string().optional().nullable(),
  sections: z
    .array(
      z.object({
        id: z.string().optional(),
        titleAr: z.string().trim().min(2),
        titleEn: z.string().trim().max(200).optional().nullable(),
        descriptionAr: z.string().trim().optional().nullable(),
        descriptionEn: z.string().trim().max(1500).optional().nullable(),
        sortOrder: z.number().int().min(0),
        lessons: z
          .array(
            z.object({
              id: z.string().optional(),
              stableKey: z.string().trim().min(2).optional(),
              titleAr: z.string().trim().min(2),
              titleEn: z.string().trim().max(200).optional().nullable(),
              descriptionAr: z.string().trim().optional().nullable(),
              descriptionEn: z.string().trim().max(1500).optional().nullable(),
              type: z.enum(LESSON_TYPES),
              isFreePreview: z.boolean().default(false),
              durationSeconds: z.number().int().min(0).default(0),
              sortOrder: z.number().int().min(0),
              videoAssetId: z.string().optional().nullable(),
              articleContentAr: z.string().optional().nullable(),
              articleContentEn: z.string().optional().nullable(),
              quizId: z.string().optional().nullable(),
            }),
          )
          .default([]),
      }),
    )
    .optional(),
});

export const editorialReviewDecisionSchema = z.object({
  decision: z.enum(['APPROVE', 'REQUEST_CHANGES', 'REJECT']),
  comment: z.string().trim().min(3, 'التعليق مطلوب عند المراجعة').max(2000),
});

export const schedulePublishSchema = z.object({
  scheduledPublishAt: z.string().datetime({ message: 'صيغة التاريخ غير صالحة' }),
});

export const learningPathSchema = z.object({
  slug: z.string().trim().min(3).max(120).regex(/^[a-z0-9-]+$/),
  titleAr: z.string().trim().min(3).max(200),
  titleEn: z.string().trim().max(200).optional().nullable(),
  subtitleAr: z.string().trim().max(260).optional().nullable(),
  subtitleEn: z.string().trim().max(260).optional().nullable(),
  descriptionAr: z.string().trim().min(10).max(5000),
  descriptionEn: z.string().trim().max(5000).optional().nullable(),
  thumbnailUrl: z.string().trim().max(500).optional().nullable(),
  coverFocalX: z.coerce.number().int().min(0).max(100).optional(),
  coverFocalY: z.coerce.number().int().min(0).max(100).optional(),
  coverFitMode: z.enum(['COVER', 'CONTAIN']).optional(),
  priceCents: z.coerce.number().int().min(0).optional(),
  compareAtPriceCents: z.coerce.number().int().min(0).optional().nullable(),
  includedInMembership: z.boolean().optional(),
  allowIndividualPurchase: z.boolean().optional(),
  learningObjectives: z.array(z.string().trim().min(2)).default([]),
  learningObjectivesEn: z.array(z.string().trim().min(1)).optional().default([]),
  completionCriteria: z
    .object({
      requireAllCourses: z.boolean().default(true),
      minQuizAveragePercent: z.number().int().min(0).max(100).default(70),
    })
    .default({ requireAllCourses: true, minQuizAveragePercent: 70 }),
  courseLinks: z
    .array(
      z.object({
        courseId: z.string().min(1),
        sortOrder: z.number().int().min(0),
        isRequired: z.boolean().default(true),
      }),
    )
    .default([]),
});

export const diplomaSchema = z.object({
  slug: z.string().trim().min(3).max(120).regex(/^[a-z0-9-]+$/),
  titleAr: z.string().trim().min(3).max(200),
  titleEn: z.string().trim().max(200).optional().nullable(),
  subtitleAr: z.string().trim().max(260).optional().nullable(),
  subtitleEn: z.string().trim().max(260).optional().nullable(),
  descriptionAr: z.string().trim().min(10).max(5000),
  descriptionEn: z.string().trim().max(5000).optional().nullable(),
  thumbnailUrl: z.string().trim().max(500).optional().nullable(),
  coverFocalX: z.coerce.number().int().min(0).max(100).optional(),
  coverFocalY: z.coerce.number().int().min(0).max(100).optional(),
  coverFitMode: z.enum(['COVER', 'CONTAIN']).optional(),
  priceCents: z.coerce.number().int().min(0).optional(),
  compareAtPriceCents: z.coerce.number().int().min(0).optional().nullable(),
  includedInMembership: z.boolean().optional(),
  allowIndividualPurchase: z.boolean().optional(),
  totalHours: z.number().int().min(0).default(0),
  hourBreakdown: z
    .array(
      z.object({
        label: z.string().trim().min(1),
        hours: z.number().int().min(0),
        color: z.string().trim().min(3),
      }),
    )
    .optional(),
  completionRequirements: z
    .object({
      requireAllCourses: z.boolean().default(true),
      minAssessmentScorePercent: z.number().int().min(0).max(100).default(70),
      requireFinalProject: z.boolean().default(false),
    })
    .default({
      requireAllCourses: true,
      minAssessmentScorePercent: 70,
      requireFinalProject: false,
    }),
  hasOptionalFinalProject: z.boolean().default(true),
  certificateEnabled: z.boolean().default(true),
  courseLinks: z
    .array(
      z.object({
        courseId: z.string().min(1),
        sortOrder: z.number().int().min(0),
        isRequired: z.boolean().default(true),
      }),
    )
    .default([]),
});

export const membershipPlanSchema = z.object({
  slug: z.string().trim().min(2).max(80).regex(/^[a-z0-9-]+$/),
  interval: z.enum(MEMBERSHIP_INTERVALS),
  nameAr: z.string().trim().min(2).max(150),
  nameEn: z.string().trim().max(150).optional().nullable(),
  descriptionAr: z.string().trim().min(5).max(1000),
  descriptionEn: z.string().trim().max(1000).optional().nullable(),
  priceCents: z.number().int().min(0),
  compareAtPriceCents: z.number().int().min(0).optional().nullable(),
  discountLabelAr: z.string().trim().max(100).optional().nullable(),
  discountLabelEn: z.string().trim().max(100).optional().nullable(),
  isActive: z.boolean().default(true),
  isVisible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
  entitlementMode: z
    .enum(['SNAPSHOT_ON_SUBSCRIBE', 'FOLLOW_LATEST_PLAN'])
    .default('FOLLOW_LATEST_PLAN'),
  courseIds: z.array(z.string()).default([]),
  learningPathIds: z.array(z.string()).default([]),
  diplomaIds: z.array(z.string()).default([]),
  notesAr: z.string().trim().max(500).optional().nullable(),
});

export const updateLessonProgressSchema = z.object({
  watchedSeconds: z.number().int().min(0),
  durationSeconds: z.number().int().min(0),
  isCompleted: z.boolean().optional(),
  clientSequence: z.number().int().min(0).optional(),
  clientEventAt: z.string().optional(),
  resetPosition: z.boolean().optional(),
});

export const playbackHeartbeatSchema = z.object({
  playbackSessionId: z.string().trim().min(1).optional().nullable(),
  activeDeltaSeconds: z.number().int().min(0).max(60),
  positionSeconds: z.number().int().min(0),
  durationSeconds: z.number().int().min(0).optional(),
  isPaused: z.boolean().default(false),
  playbackRate: z.number().min(0.5).max(3).optional(),
  clientDeviceKey: z.string().trim().max(120).optional().nullable(),
});

export const playbackPreferencesUpdateSchema = z.object({
  preferredPlaybackRate: z
    .number()
    .refine((r) => [0.75, 1, 1.25, 1.5, 2].includes(r), 'سرعة التشغيل غير مدعومة'),
});

export const watermarkPolicySchema = z.object({
  enabled: z.boolean().default(true),
  opacity: z.coerce.number().min(0.08).max(0.55).default(0.22),
  moveIntervalSeconds: z.coerce.number().int().min(4).max(60).default(10),
  showMaskedPhone: z.boolean().default(true),
  showUserCode: z.boolean().default(true),
});

export const captionUploadSchema = z.object({
  language: z
    .string()
    .trim()
    .min(2, 'رمز اللغة مطلوب')
    .max(16)
    .regex(/^[a-zA-Z0-9-]+$/, 'رمز اللغة يجب أن يكون بصيغة قياسية مثل ar أو en'),
  labelAr: z.string().trim().min(2, 'اسم لغة الترجمة مطلوب').max(80),
  vttContent: z.string().min(6, 'ملف الترجمة WebVTT فارغ أو غير صالح').max(2_000_000),
  isDefault: z.boolean().optional(),
  isPublished: z.boolean().optional(),
});

export const captionAutoGenerateSchema = z.object({
  language: z
    .string()
    .trim()
    .min(2)
    .max(16)
    .regex(/^[a-zA-Z0-9-]+$/)
    .default('ar'),
  labelAr: z.string().trim().min(2).max(80).default('العربية (توليد تلقائي)'),
});

export const videoDownloadPolicySchema = z.object({
  isDownloadable: z.boolean(),
});

export const createQuizSchema = z.object({
  titleAr: z.string().trim().min(2).max(200),
  descriptionAr: z.string().trim().max(1000).optional().nullable(),
  passingScorePercent: z.number().int().min(1).max(100).default(70),
  maxAttempts: z.number().int().min(1).optional().nullable(),
  timeLimitMinutes: z.number().int().min(1).optional().nullable(),
  answerDisclosurePolicy: z
    .enum(['IMMEDIATE', 'AFTER_PASS', 'AFTER_MAX_ATTEMPTS', 'AFTER_PASS_OR_MAX_ATTEMPTS', 'NEVER'])
    .default('AFTER_PASS_OR_MAX_ATTEMPTS'),
  questions: z
    .array(
      z.object({
        questionTextAr: z.string().trim().min(3),
        options: z
          .array(
            z.object({
              id: z.string().trim().min(1),
              textAr: z.string().trim().min(1),
            }),
          )
          .min(2),
        correctOptionId: z.string().trim().min(1),
        explanationAr: z.string().trim().optional().nullable(),
        points: z.number().int().min(1).default(1),
        sortOrder: z.number().int().min(0),
      }),
    )
    .min(1),
});

export const submitQuizAttemptSchema = z.object({
  answers: z.record(z.string(), z.string()),
  idempotencyKey: z.string().trim().min(4).max(120).optional().nullable(),
});

export const initiateUploadSchema = z.object({
  courseId: z.string().optional().nullable(),
  titleAr: z.string().trim().min(2).max(200),
  filename: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().min(3).max(120),
  totalBytes: z.number().int().positive(),
  chunkSizeBytes: z.number().int().min(65536).max(20 * 1024 * 1024).optional(),
});

export const leadSubmissionSchema = z.object({
  type: z.enum(['INDIVIDUAL', 'CORPORATE_B2B', 'SPONSOR', 'WAITLIST']),
  fullName: z.string().trim().min(2).max(150),
  companyName: z.string().trim().max(150).optional().nullable(),
  phoneNumber: z.string().trim().min(8).max(25),
  countryCode: z.string().trim().default('+20'),
  roleLabel: z.string().trim().max(120).optional().nullable(),
  interest: z.string().trim().max(250).optional().nullable(),
  sector: z.string().trim().max(120).optional().nullable(),
  teamSize: z.string().trim().max(80).optional().nullable(),
  need: z.string().trim().max(150).optional().nullable(),
  timeline: z.string().trim().max(80).optional().nullable(),
  notes: z.string().trim().max(1000).optional().nullable(),
});

export const PARTNER_INTEREST_TYPES = [
  'CORPORATE_TRAINING',
  'CURRICULUM_SPONSORSHIP',
  'FIELD_INTERNSHIP',
  'EVENT_PARTNERSHIP',
  'RESEARCH_COOP',
] as const;

export const partnerApplicationSchema = z
  .object({
    fullName: z.string().trim().min(2, 'يرجى كتابة الاسم الكامل').max(150),
    organizationName: z.string().trim().min(2, 'يرجى كتابة اسم المؤسسة أو الشركة').max(150),
    phoneNumber: z.string().trim().max(25).optional().nullable(),
    countryCode: z.string().trim().default('+20'),
    email: z
      .string()
      .trim()
      .email('صيغة البريد الإلكتروني غير صحيحة')
      .max(150)
      .optional()
      .or(z.literal(''))
      .nullable(),
    partnershipInterest: z.enum(PARTNER_INTEREST_TYPES),
    notes: z.string().trim().max(1000).optional().nullable(),
    website: z.string().max(120).optional().nullable(),
  })
  .refine(
    (v) =>
      Boolean(
        (v.phoneNumber && v.phoneNumber.trim().length >= 8) ||
          (v.email && v.email.trim().length >= 5),
      ),
    {
      message: 'يرجى إدخال رقم هاتف أو بريد إلكتروني صحيح للتواصل',
      path: ['phoneNumber'],
    },
  );

export const adminUpdateUserRoleSchema = z.object({
  role: z.enum(USER_ROLES),
  status: z.enum(['ENROLLMENT_PENDING', 'ACTIVE', 'LOCKED', 'SUSPENDED']).optional(),
});

export const adminCreateCourseSchema = createCourseSchema.extend({
  internationalPriceCents: z.number().int().min(0).max(100000000).nullable().optional(),
  instructorId: z.string().trim().min(1).optional().nullable(),
  publishImmediately: z.boolean().default(false),
  featuredOrder: z.coerce.number().int().min(0).max(9999).optional(),
});

export const adminUpdateCourseSchema = adminCreateCourseSchema.partial().extend({
  isPublished: z.boolean().optional(),
});

export const adminCreateUserSchema = z.object({
  avatarUrl: z.string().trim().max(500).optional().nullable(),
  showOnHomepage: z.boolean().optional(),
  fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب').max(120),
  phoneNumber: z.string().trim().min(8, 'رقم الموبايل مطلوب').max(25),
  countryCode: z.string().trim().default('+20'),
  email: z
    .union([z.string().trim().email('أدخل بريداً إلكترونياً صحيحاً'), z.literal('')])
    .optional()
    .nullable(),
  password: z.string().min(8, 'كلمة المرور يجب أن تكون 8 أحرف على الأقل').max(128),
  role: z.enum(USER_ROLES).default('STUDENT'),
  extraRoles: z.array(z.enum(USER_ROLES)).optional(),
  status: z.enum(['ENROLLMENT_PENDING', 'ACTIVE', 'LOCKED', 'SUSPENDED']).default('ACTIVE'),
  headlineAr: z.string().trim().max(180).optional().nullable(),
  headlineEn: z.string().trim().max(180).optional().nullable(),
  bioAr: z.string().trim().max(2000).optional().nullable(),
  bioEn: z.string().trim().max(2000).optional().nullable(),
});

export const adminUpdateUserProfileSchema = z.object({
  showOnHomepage: z.boolean().optional(),
  fullName: z.string().trim().min(2, 'الاسم الكامل مطلوب').max(120).optional(),
  email: z
    .union([z.string().trim().email('أدخل بريداً إلكترونياً صحيحاً'), z.literal('')])
    .optional()
    .nullable(),
  phoneNumber: z.string().trim().min(8).max(25).optional(),
  countryCode: z.string().trim().default('+20'),
  role: z.enum(USER_ROLES).optional(),
  extraRoles: z.array(z.enum(USER_ROLES)).optional(),
  status: z.enum(['ENROLLMENT_PENDING', 'ACTIVE', 'LOCKED', 'SUSPENDED']).optional(),
  headlineAr: z.string().trim().max(180).optional().nullable(),
  headlineEn: z.string().trim().max(180).optional().nullable(),
  bioAr: z.string().trim().max(2000).optional().nullable(),
  bioEn: z.string().trim().max(2000).optional().nullable(),
  avatarUrl: z.string().trim().max(500).optional().nullable(),
  newPassword: z
    .union([z.string().min(8, 'كلمة المرور الجديدة 8 أحرف على الأقل').max(128), z.literal('')])
    .optional(),
});

export const adminGrantSubscriptionSchema = z.object({
  userId: z.string().trim().min(1, 'المستخدم مطلوب'),
  planId: z.string().trim().min(1, 'خطة العضوية مطلوبة'),
  durationDays: z.coerce.number().int().min(1).max(1825).optional(),
});

export const adminUpdateSubscriptionStatusSchema = z.object({
  status: z.enum(['ACTIVE', 'CANCELLED', 'EXPIRED']),
  extendDays: z.coerce.number().int().min(1).max(1825).optional(),
});

export const adminGrantEnrollmentSchema = z.object({
  userId: z.string().trim().min(1, 'المستخدم مطلوب'),
  courseId: z.string().trim().min(1, 'الكورس مطلوب'),
  source: z.string().trim().max(60).default('ADMIN_GRANTED'),
});

export const adminIssueCertificateSchema = z.object({
  userId: z.string().trim().min(1, 'المستخدم مطلوب'),
  targetType: z.enum(['COURSE', 'LEARNING_PATH', 'DIPLOMA']),
  kind: z
    .enum(['ATTENDANCE_COMPLETION', 'COMPETENCY', 'ACCREDITED_PROGRAM'])
    .default('ATTENDANCE_COMPLETION'),
  templateId: z.string().trim().optional().nullable(),
  courseId: z.string().trim().optional().nullable(),
  learningPathId: z.string().trim().optional().nullable(),
  diplomaId: z.string().trim().optional().nullable(),
  recipientNameAr: z.string().trim().min(2).max(150).optional(),
});

export const adminBulkCoursesActionSchema = z.object({
  courseIds: z.array(z.string().min(1)).min(1, 'اختر كورساً واحداً على الأقل').max(100),
  action: z.enum(['PUBLISH', 'UNPUBLISH', 'ARCHIVE']),
});

export const adminBroadcastNotificationSchema = z.object({
  audience: z.enum(['ALL_ACTIVE', 'STUDENTS', 'INSTRUCTORS', 'COURSE_ENROLLED']),
  courseId: z.string().trim().optional().nullable(),
  titleAr: z.string().trim().min(3, 'عنوان الإشعار مطلوب').max(120),
  titleEn: z.string().trim().max(120).optional().nullable(),
  bodyAr: z.string().trim().min(5, 'نص الإشعار مطلوب').max(500),
  bodyEn: z.string().trim().max(500).optional().nullable(),
  actionUrl: z.string().trim().min(1).max(300).default('/courses'),
});

export const submitDiplomaProjectSchema = z.object({
  submissionText: z
    .string()
    .trim()
    .min(10, 'يرجى كتابة ملخص أو رابط المشروع التطبيقي (10 أحرف على الأقل)')
    .max(5000),
});

export const gradeDiplomaSubmissionSchema = z.object({
  scorePercent: z.coerce.number().int().min(0, 'الدرجة بين 0 و 100').max(100, 'الدرجة بين 0 و 100'),
  feedbackAr: z.string().trim().max(2000).optional().nullable(),
});

export const managedImageUrlSchema = z.string().max(200).regex(
  /^\/api\/v1\/media\/images\/cover-[0-9a-f-]{36}\.(?:jpe?g|png|webp|gif)$/i,
);
export const siteBrandSchema = z.object({ logoUrl: managedImageUrlSchema.nullable() });

function isSafePartnerAssetUrl(value: string, options: { allowImagesSubpath: boolean }): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (managedImageUrlSchema.safeParse(trimmed).success) return true;
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.includes('..')) return false;
    return options.allowImagesSubpath
      ? /^\/images\/[A-Za-z0-9/_.-]+\.(?:jpe?g|png|webp|gif|svg)$/i.test(trimmed)
      : true;
  }
  try {
    const parsed = new URL(trimmed);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password
    );
  } catch {
    return false;
  }
}

export const cmsPartnerSaveSchema = z
  .object({
    id: z.string().trim().min(1).max(120).optional(),
    nameAr: z
      .string()
      .trim()
      .min(2, 'يرجى كتابة اسم الشريك (حرفان على الأقل)')
      .max(150)
      .optional(),
    nameEn: z.string().trim().max(150).nullable().optional(),
    logoUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => isSafePartnerAssetUrl(v, { allowImagesSubpath: true }), {
        message: 'رابط شعار الشريك غير صالح (ارفع صورة أو أدخل رابط HTTPS أو /images/... صالح)',
      })
      .nullable()
      .optional(),
    websiteUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => isSafePartnerAssetUrl(v, { allowImagesSubpath: false }), {
        message: 'رابط موقع الشريك غير صالح',
      })
      .nullable()
      .optional(),
    descriptionAr: z.string().trim().max(500).nullable().optional(),
    descriptionEn: z.string().trim().max(500).nullable().optional(),
    isPublished: z.boolean().optional(),
    sortOrder: z.coerce.number().int().min(0).max(9999).optional(),
  })
  .superRefine((val, ctx) => {
    if (!val.id && (!val.nameAr || val.nameAr.trim().length < 2)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['nameAr'],
        message: 'يرجى كتابة اسم الشريك (حرفان على الأقل)',
      });
    }
  });

export type CmsPartnerSaveInput = z.infer<typeof cmsPartnerSaveSchema>;

export const updateProfileSchema = z.object({
  certificateNameAr: z.string().trim().min(2).max(120).regex(/^(?=.*\p{Script=Arabic})[\p{Script=Arabic}\p{M} .’'-]+$/u, 'اكتب اسم الشهادة بحروف عربية').nullable().optional(),
  certificateNameEn: z.string().trim().min(2).max(120).regex(/^(?=.*[a-zA-Z])[a-zA-Z .’'-]+$/, 'اكتب اسم الشهادة بحروف إنجليزية').nullable().optional(),
  avatarUrl: z.union([managedImageUrlSchema, z.string().url().max(500).refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && !url.username && !url.password;
    } catch {
      return false;
    }
  }, 'أدخل رابط صورة يبدأ بـ HTTPS')]).nullable().optional(),
  fullName: z.string().trim().min(2, 'الاسم يجب أن يكون حرفين على الأقل').max(120).optional(),
  email: z
    .union([z.string().trim().email('أدخل بريداً إلكترونياً صحيحاً'), z.literal('')])
    .optional()
    .nullable(),
  headlineAr: z.string().trim().max(180).optional().nullable(),
  headlineEn: z.string().trim().max(180).optional().nullable(),
  bioAr: z.string().trim().max(2000).optional().nullable(),
  bioEn: z.string().trim().max(2000).optional().nullable(),
  preferredLocale: z.enum(['ar', 'en']).optional(),
  preferredTheme: z.enum(['light', 'dark']).optional(),
});

export const userPreferencesUpdateSchema = z
  .object({
    preferredLocale: z.enum(['ar', 'en']).optional(),
    preferredTheme: z.enum(['light', 'dark']).optional(),
  })
  .refine((v) => v.preferredLocale !== undefined || v.preferredTheme !== undefined, {
    message: 'يجب تحديد اللغة أو المظهر للتحديث',
  });

export const editorialStatusSchema = z.enum(EDITORIAL_STATUSES);

export const offlineEventSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(3, 'الرابط المختصر لا يقل عن 3 أحرف')
    .max(120)
    .regex(/^[a-z0-9-]+$/, 'الرابط المختصر يجب أن يحتوي على حروف إنجليزية صغيرة وأرقام وشرطة فقط'),
  titleAr: z.string().trim().min(3, 'عنوان الفعالية مطلوب').max(200),
  titleEn: z.string().trim().max(200).optional().nullable(),
  subtitleAr: z.string().trim().max(260).optional().nullable(),
  subtitleEn: z.string().trim().max(260).optional().nullable(),
  descriptionAr: z.string().trim().min(10, 'وصف الفعالية مطلوب (10 أحرف على الأقل)').max(5000),
  descriptionEn: z.string().trim().max(5000).optional().nullable(),
  thumbnailUrl: z.string().trim().max(500).optional().nullable(),
  categoryLabelAr: z.string().trim().min(2).max(80).default('ورشة تطبيقية'),
  categoryLabelEn: z.string().trim().max(80).optional().nullable(),
  cityAr: z.string().trim().min(2, 'المدينة مطلوبة').max(100),
  cityEn: z.string().trim().max(100).optional().nullable(),
  venueNameAr: z.string().trim().min(2, 'اسم المكان أو القاعة مطلوب').max(200),
  venueNameEn: z.string().trim().max(200).optional().nullable(),
  venueAddressAr: z.string().trim().min(3, 'العنوان التفصيلي مطلوب').max(300),
  venueAddressEn: z.string().trim().max(300).optional().nullable(),
  mapUrl: z.string().trim().max(500).optional().nullable(),
  startsAt: z.string().min(4, 'تاريخ ووقت البدء مطلوب'),
  endsAt: z.string().optional().nullable(),
  priceCents: z.coerce.number().int().min(0, 'السعر يجب أن يكون 0 أو أكثر').max(50_000_000),
  compareAtPriceCents: z.coerce.number().int().min(0).max(50_000_000).optional().nullable(),
  capacity: z.coerce.number().int().min(1, 'السعة الاستيعابية لا تقل عن 1').max(10000).default(30),
  status: z.enum(OFFLINE_EVENT_STATUSES).default('DRAFT'),
  highlights: z.array(z.string().trim().min(2)).default([]),
  speakerNameAr: z.string().trim().max(150).optional().nullable(),
  speakerNameEn: z.string().trim().max(150).optional().nullable(),
  instructorId: z.string().trim().optional().nullable(),
  featuredOrder: z.coerce.number().int().min(0).max(9999).optional().nullable(),
});

export const ELECTRONIC_PAYMENT_GATEWAYS = ['PAYMOB', 'KASHIER', 'SHA7NAWY', 'EASYKASH'] as const;
export type ElectronicPaymentGatewayKey = (typeof ELECTRONIC_PAYMENT_GATEWAYS)[number];
export const SHA7NAWY_WALLET_METHODS = ['vf_cash', 'or_cash', 'et_cash'] as const;
export type Sha7nawyWalletMethod = (typeof SHA7NAWY_WALLET_METHODS)[number];
export const EASYKASH_DEFAULT_PAYMENT_OPTIONS = [2, 3, 4, 5, 6] as const;

export const offlineEventCheckoutSchema = z.object({
  seatsCount: z.coerce.number().int().min(1).max(5).default(1),
  attendeeNameAr: z.string().trim().min(2, 'اسم الحاضر مطلوب').max(120).optional(),
  attendeePhone: z.string().trim().max(30).optional().nullable(),
  notes: z.string().trim().max(500).optional().nullable(),
  gateway: z.enum(ELECTRONIC_PAYMENT_GATEWAYS).optional(),
  locale: z.enum(['ar', 'en']).optional(),
});

export const adminEventRegistrationStatusSchema = z.object({
  status: z.enum(EVENT_REGISTRATION_STATUSES),
});

export const directItemCheckoutSchema = z.object({
  targetType: z.enum(['COURSE', 'LEARNING_PATH', 'DIPLOMA']),
  targetId: z.string().trim().min(1, 'معرف الكورس أو البرنامج مطلوب'),
  couponCode: z.string().trim().max(40).optional().nullable(),
  gateway: z.enum(ELECTRONIC_PAYMENT_GATEWAYS).optional(),
  locale: z.enum(['ar', 'en']).optional(),
});

export const membershipCheckoutInitSchema = z.object({
  planId: z.string().trim().min(1, 'خطة العضوية مطلوبة'),
  couponCode: z.string().trim().max(40).optional().nullable(),
  gateway: z.enum(ELECTRONIC_PAYMENT_GATEWAYS).optional(),
  locale: z.enum(['ar', 'en']).optional(),
});

export const programInstructorAssignmentsSchema = z.object({
  assignments: z
    .array(
      z.object({
        instructorId: z.string().trim().min(1, 'معرف المدرب مطلوب'),
        roleTitleAr: z.string().trim().min(2).max(120).default('مدرب مشارك'),
        revenueSharePercent: z.coerce
          .number()
          .min(0, 'النسبة لا تقل عن 0%')
          .max(100, 'النسبة لا تزيد عن 100%'),
        isPrimary: z.boolean().default(false),
      }),
    )
    .default([]),
});

export const instructorPayoutSchema = z.object({
  amountCents: z.coerce.number().int().positive('مبلغ الدفعة يجب أن يكون أكبر من صفر'),
  paymentMethodAr: z.string().trim().min(2).max(120).default('تحويل بنكي'),
  notesAr: z.string().trim().max(1000).optional().nullable(),
});

export const competencyRequestCreateSchema = z.object({
  targetType: z.enum(['COURSE', 'LEARNING_PATH', 'DIPLOMA']).default('COURSE'),
  courseId: z.string().trim().optional().nullable(),
  learningPathId: z.string().trim().optional().nullable(),
  diplomaId: z.string().trim().optional().nullable(),
  studentNotesAr: z.string().trim().max(2000).optional().nullable(),
  evidenceUrl: z.string().trim().max(500).optional().nullable(),
});

export const competencyRequestReviewSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  reviewNotesAr: z.string().trim().max(2000).optional().nullable(),
});

export const courseInstructorReviewSchema = z.object({
  courseId: z.string().trim().min(1, 'معرف الكورس مطلوب'),
  instructorId: z.string().trim().optional().nullable(),
  learningPathId: z.string().trim().optional().nullable(),
  diplomaId: z.string().trim().optional().nullable(),
  rating: z.coerce.number().int().min(1, 'التقييم من 1 إلى 5').max(5, 'التقييم من 1 إلى 5'),
  contentRating: z.number().int().min(1).max(5).optional().nullable(),
  practiceRating: z.number().int().min(1).max(5).optional().nullable(),
  instructorRating: z.coerce.number().int().min(1).max(5).optional().nullable(),
  commentAr: z.string().trim().max(2000).optional().nullable(),
});

export const subscriberQuestionCreateSchema = z.object({
  topicAr: z.string().trim().min(2).max(80).default('عام'),
  titleAr: z.string().trim().min(5, 'عنوان السؤال لا يقل عن 5 أحرف').max(220),
  bodyAr: z.string().trim().min(10, 'تفاصيل السؤال لا تقل عن 10 أحرف').max(5000),
  courseId: z.string().trim().optional().nullable(),
});

export const subscriberAnswerCreateSchema = z.object({
  bodyAr: z.string().trim().min(5, 'الإجابة لا تقل عن 5 أحرف').max(5000),
});

export const bulkLessonPreviewUpdateSchema = z.object({
  mode: z.enum(['LOCK_ALL', 'UNLOCK_FIRST_LESSON', 'UNLOCK_ALL', 'CUSTOM']),
  freeLessonIds: z.array(z.string().trim().min(1)).optional(),
});

export const liveEditorDraftSaveSchema = z.object({
  pageKey: z.string().trim().min(2).max(80).default('home'),
  locale: z.enum(['ar', 'en']).default('ar'),
  baseVersion: z.number().int().min(0).optional().nullable(),
  summaryAr: z.string().trim().max(260).optional().nullable(),
  config: z.record(z.string(), z.unknown()),
  textOverrides: z.record(z.string(), z.string().max(4000)).optional(),
  sharedTextOverrides: z.record(z.string(), z.string().max(4000)).optional(),
  templateTextOverrides: z.record(z.string(), z.string().max(4000)).optional(),
  syncSharedChrome: z.boolean().optional(),
  syncTemplateScope: z.boolean().optional(),
});

export const liveEditorPublishSchema = z.object({
  pageKey: z.string().trim().min(2).max(80).default('home'),
  locale: z.enum(['ar', 'en']).default('ar'),
  baseVersion: z.number().int().min(0).optional().nullable(),
  summaryAr: z.string().trim().max(260).optional().nullable(),
  publishShared: z.boolean().optional().default(true),
  publishTemplate: z.boolean().optional().default(true),
});

export const liveEditorCopyLocaleSchema = z
  .object({
    pageKey: z.string().trim().min(2).max(80).default('home'),
    sourceLocale: z.enum(['ar', 'en']),
    targetLocale: z.enum(['ar', 'en']),
    includeSharedChrome: z.boolean().optional().default(false),
  })
  .refine((v) => v.sourceLocale !== v.targetLocale, {
    message: 'لا يمكن النسخ إلى نفس اللغة',
  });

export const paymobSettingsUpdateSchema = z.object({
  isEnabled: z.boolean().default(false),
  mode: z.enum(['TEST', 'LIVE']).default('TEST'),
  currency: z.string().trim().min(3).max(8).default('EGP'),
  testApiKey: z.string().trim().max(2000).optional().nullable(),
  testIntegrationId: z.string().trim().max(120).optional().nullable(),
  testWalletIntegrationId: z.string().trim().max(120).optional().nullable(),
  testIframeId: z.string().trim().max(120).optional().nullable(),
  testHmacSecret: z.string().trim().max(500).optional().nullable(),
  testPublicKey: z.string().trim().max(500).optional().nullable(),
  testSecretKey: z.string().trim().max(1000).optional().nullable(),
  liveApiKey: z.string().trim().max(2000).optional().nullable(),
  liveIntegrationId: z.string().trim().max(120).optional().nullable(),
  liveWalletIntegrationId: z.string().trim().max(120).optional().nullable(),
  liveIframeId: z.string().trim().max(120).optional().nullable(),
  liveHmacSecret: z.string().trim().max(500).optional().nullable(),
  livePublicKey: z.string().trim().max(500).optional().nullable(),
  liveSecretKey: z.string().trim().max(1000).optional().nullable(),
});

export const kashierSettingsUpdateSchema = z.object({
  isEnabled: z.boolean().default(false),
  mode: z.enum(['TEST', 'LIVE']).default('TEST'),
  currency: z.string().trim().min(3).max(8).default('EGP'),
  allowedMethods: z.string().trim().min(2).max(120).optional().default('card,wallet'),
  testMerchantId: z.string().trim().max(120).optional().nullable(),
  testApiKey: z.string().trim().max(2000).optional().nullable(),
  testSecretKey: z.string().trim().max(2000).optional().nullable(),
  liveMerchantId: z.string().trim().max(120).optional().nullable(),
  liveApiKey: z.string().trim().max(2000).optional().nullable(),
  liveSecretKey: z.string().trim().max(2000).optional().nullable(),
});

export const sha7nawySettingsUpdateSchema = z.object({
  isEnabled: z.boolean().default(false),
  mode: z.enum(['TEST', 'LIVE']).default('LIVE'),
  currency: z.string().trim().min(3).max(8).default('EGP'),
  appName: z.string().trim().min(1).max(120).optional().default('BOSLA Academy'),
  methods: z
    .array(z.enum(SHA7NAWY_WALLET_METHODS))
    .min(1, 'اختر محفظة إلكترونية واحدة على الأقل')
    .max(3)
    .optional()
    .default(['vf_cash', 'or_cash', 'et_cash']),
  publicKey: z.string().trim().max(2000).optional().nullable(),
  secretKey: z.string().trim().max(2000).optional().nullable(),
});

export const easykashSettingsUpdateSchema = z.object({
  isEnabled: z.boolean().default(false),
  mode: z.enum(['TEST', 'LIVE']).default('LIVE'),
  currency: z.string().trim().min(3).max(8).default('EGP'),
  paymentOptions: z
    .array(z.coerce.number().int().min(1).max(99))
    .min(1, 'اختر وسيلة دفع واحدة على الأقل')
    .max(20)
    .optional()
    .default([2, 3, 4, 5, 6]),
  cashExpiry: z.coerce.number().int().min(1).max(168).optional().default(3),
  apiKey: z.string().trim().max(2000).optional().nullable(),
  hmacSecret: z.string().trim().max(2000).optional().nullable(),
});

// ============================================================================
// PLATFORM EXPANSION SCHEMAS (Google OAuth, SMTP, Email Tokens, Manual Grants,
// Certificate Layout, Recommendations, Careers, Testimonials, Wishlist, Covers)
// ============================================================================

export const googleOAuthConfigUpdateSchema = z.object({
  isEnabled: z.boolean().default(false),
  clientId: z.string().trim().max(300).optional().nullable(),
  clientSecret: z.string().trim().max(1000).optional().nullable(),
});

export const smtpMailConfigUpdateSchema = z.object({
  isEnabled: z.boolean().default(false),
  host: z.string().trim().max(255).optional().nullable(),
  port: z.coerce.number().int().min(1).max(65535).default(587),
  secure: z.boolean().default(false),
  username: z.string().trim().max(255).optional().nullable(),
  password: z.string().trim().max(1000).optional().nullable(),
  fromName: z.string().trim().max(150).default('BOSLA Academy'),
  fromEmail: z.string().trim().max(255).optional().nullable(),
});

export const smtpTestEmailSchema = z.object({
  recipientEmail: z.string().trim().email('أدخل بريداً إلكترونياً صالحاً لاستلام رسالة الاختبار'),
  locale: z.enum(['ar', 'en']).optional(),
});

export const emailVerifyRequestSchema = z.object({
  email: z.string().trim().email('أدخل بريداً إلكترونياً صالحاً').optional(),
});

export const emailVerifyConfirmSchema = z.object({
  token: z.string().trim().min(16, 'رمز التفعيل غير صالح').max(256),
});

export const emailRecoveryRequestSchema = z.object({
  email: z.string().trim().email('أدخل البريد الإلكتروني المسجل والموثّق'),
});

export const emailRecoveryConfirmSchema = z.object({
  token: z.string().trim().min(16, 'رمز الاستعادة غير صالح').max(256),
  newPassword: passwordSchema,
});

export const supportManualMembershipGrantSchema = z.object({
  userId: z.string().trim().min(1, 'معرف المتدرب مطلوب'),
  planId: z.string().trim().min(1, 'خطة العضوية مطلوبة'),
  durationDays: z.coerce
    .number()
    .int()
    .min(1, 'المدة يوم واحد على الأقل')
    .max(1095, 'المدة القصوى 1095 يوماً'),
  reasonAr: z
    .string()
    .trim()
    .min(5, 'يرجى كتابة سبب منح العضوية بوضوح (5 أحرف على الأقل)')
    .max(600),
});

export const recommendationRequestCreateSchema = z.object({
  targetType: z.enum(['COURSE', 'LEARNING_PATH']),
  courseId: z.string().trim().optional().nullable(),
  learningPathId: z.string().trim().optional().nullable(),
  studentGoalAr: z
    .string()
    .trim()
    .min(10, 'يرجى توضيح هدفك من خطاب التوصية (10 أحرف على الأقل)')
    .max(2000),
  purposeAr: z.string().trim().max(250).optional().nullable(),
});

export const recommendationInstructorUpdateSchema = z.object({
  letterTitleAr: z.string().trim().min(3).max(200).optional(),
  letterBodyAr: z
    .string()
    .trim()
    .min(20, 'نص خطاب التوصية يجب ألا يقل عن 20 حرفاً')
    .max(6000),
  instructorNoteAr: z.string().trim().max(1000).optional().nullable(),
});

export const recommendationApproveSchema = z.object({
  letterTitleAr: z.string().trim().min(3).max(200).optional(),
  letterBodyAr: z
    .string()
    .trim()
    .min(20, 'يرجى كتابة أو مراجعة نص التوصية قبل الاعتماد (20 حرفاً على الأقل)')
    .max(6000),
  instructorNoteAr: z.string().trim().max(1000).optional().nullable(),
});

export const recommendationRejectSchema = z.object({
  rejectionReasonAr: z
    .string()
    .trim()
    .min(5, 'سبب الرفض أو الملاحظات مطلوب')
    .max(1000),
});

export const recommendationRevokeSchema = z.object({
  revokeReasonAr: z
    .string()
    .trim()
    .min(5, 'سبب الإبطال مطلوب')
    .max(500),
});

export const certificateTemplateFieldPosSchema = z.object({
  xPercent: z.coerce.number().min(0).max(100),
  yPercent: z.coerce.number().min(0).max(100),
  fontSizePx: z.coerce.number().int().min(10).max(72).default(24),
  color: z.string().trim().max(30).default('#101936'),
  visible: z.boolean().default(true),
  align: z.enum(['right', 'center', 'left']).default('center'),
});

export const certificateTemplateLayoutConfigSchema = z.object({
  recipientName: certificateTemplateFieldPosSchema.default({
    xPercent: 50,
    yPercent: 45,
    fontSizePx: 30,
    color: '#0A2A8A',
    visible: true,
    align: 'center',
  }),
  programTitle: certificateTemplateFieldPosSchema.default({
    xPercent: 50,
    yPercent: 57,
    fontSizePx: 20,
    color: '#1E293B',
    visible: true,
    align: 'center',
  }),
  issueDate: certificateTemplateFieldPosSchema.default({
    xPercent: 25,
    yPercent: 78,
    fontSizePx: 14,
    color: '#334155',
    visible: true,
    align: 'center',
  }),
  verificationCode: certificateTemplateFieldPosSchema.default({
    xPercent: 75,
    yPercent: 78,
    fontSizePx: 13,
    color: '#334155',
    visible: true,
    align: 'center',
  }),
  instructorName: certificateTemplateFieldPosSchema.default({
    xPercent: 50,
    yPercent: 78,
    fontSizePx: 15,
    color: '#1E293B',
    visible: true,
    align: 'center',
  }),
});

export const wishlistToggleSchema = z.object({
  targetType: z.enum(['COURSE', 'LEARNING_PATH', 'DIPLOMA']),
  targetId: z.string().trim().min(1, 'معرف العنصر مطلوب'),
});

export const CAREER_WORK_MODES = ['ONSITE', 'REMOTE', 'HYBRID'] as const;
export type CareerWorkModeValue = (typeof CAREER_WORK_MODES)[number];

export const CAREER_EMPLOYMENT_TYPES = [
  'FULL_TIME',
  'PART_TIME',
  'CONTRACT',
  'FREELANCE',
  'INTERNSHIP',
] as const;
export type CareerEmploymentTypeValue = (typeof CAREER_EMPLOYMENT_TYPES)[number];

export const JOB_APPLICATION_STATUSES = [
  'NEW',
  'IN_REVIEW',
  'SHORTLISTED',
  'INTERVIEW',
  'ACCEPTED',
  'REJECTED',
] as const;
export type JobApplicationStatusValue = (typeof JOB_APPLICATION_STATUSES)[number];

export const careerOpportunityUpsertSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'الرابط الثابت يجب أن يحتوي على حروف إنجليزية صغيرة وأرقام وشرطات فقط')
      .max(120)
      .optional()
      .nullable(),
    titleAr: z.string().trim().min(3, 'عنوان الفرصة الوظيفية بالعربية مطلوب').max(200),
    titleEn: z.string().trim().max(200).optional().nullable(),
    departmentAr: z.string().trim().max(120).optional().nullable(),
    departmentEn: z.string().trim().max(120).optional().nullable(),
    locationAr: z.string().trim().max(120).optional().nullable(),
    locationEn: z.string().trim().max(120).optional().nullable(),
    workMode: z.enum(CAREER_WORK_MODES).default('ONSITE'),
    employmentTypeCode: z.enum(CAREER_EMPLOYMENT_TYPES).default('FULL_TIME'),
    employmentTypeAr: z.string().trim().max(80).optional().nullable(),
    employmentTypeEn: z.string().trim().max(80).optional().nullable(),
    summaryAr: z.string().trim().min(10, 'الوصف الوظيفي بالعربية لا يقل عن 10 أحرف').max(8000),
    summaryEn: z.string().trim().max(8000).optional().nullable(),
    responsibilitiesAr: z.string().trim().max(8000).optional().nullable(),
    responsibilitiesEn: z.string().trim().max(8000).optional().nullable(),
    requirementsAr: z.string().trim().max(8000).optional().nullable(),
    requirementsEn: z.string().trim().max(8000).optional().nullable(),
    experienceRequiredAr: z.string().trim().max(240).optional().nullable(),
    experienceRequiredEn: z.string().trim().max(240).optional().nullable(),
    salaryMin: z.coerce.number().int().min(0).max(10_000_000).optional().nullable(),
    salaryMax: z.coerce.number().int().min(0).max(10_000_000).optional().nullable(),
    salaryCurrency: z.string().trim().min(2).max(10).default('EGP'),
    salaryVisible: z.boolean().default(false),
    applicationDeadline: z.string().trim().max(40).optional().nullable(),
    headcount: z.coerce.number().int().min(1).max(500).default(1),
    applyUrl: z.string().trim().max(500).optional().nullable(),
    applyEmail: z.string().trim().email('بريد التقديم غير صالح').optional().nullable().or(z.literal('')),
    arPublished: z.boolean().optional(),
    enPublished: z.boolean().optional(),
    isPublished: z.boolean().optional(),
    isClosed: z.boolean().optional(),
    isArchived: z.boolean().optional(),
    sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  })
  .superRefine((val, ctx) => {
    if (
      val.salaryMin !== null &&
      val.salaryMin !== undefined &&
      val.salaryMax !== null &&
      val.salaryMax !== undefined &&
      val.salaryMax < val.salaryMin
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['salaryMax'],
        message: 'الحد الأقصى للراتب يجب أن يكون أكبر من أو يساوي الحد الأدنى',
      });
    }
  });

export const careerPublishLocaleSchema = z.object({
  locale: z.enum(['ar', 'en']),
  published: z.boolean(),
});

export const careerOperationalStateSchema = z.object({
  isClosed: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

export const jobApplicationPublicSchema = z.object({
  applicantName: z
    .string()
    .trim()
    .min(2, 'الاسم الكامل مطلوب (حرفان على الأقل)')
    .max(140, 'الاسم طويل جدًا'),
  applicantEmail: z.string().trim().email('البريد الإلكتروني غير صالح').max(200),
  phone: z
    .string()
    .trim()
    .regex(/^[+0-9()\s-]{7,25}$/, 'رقم الهاتف غير صالح')
    .max(25),
  portfolioUrl: z
    .string()
    .trim()
    .max(500)
    .optional()
    .nullable()
    .refine(
      (v) => !v || /^https?:\/\//i.test(v),
      'رابط LinkedIn أو Portfolio يجب أن يبدأ بـ http:// أو https://',
    ),
  coverMessage: z.string().trim().max(3000, 'الرسالة التعريفية طويلة جدًا').optional().nullable(),
  privacyConsentAccepted: z.boolean().refine((v) => v === true, {
    message: 'يلزم الموافقة على معالجة بيانات طلب التوظيف قبل الإرسال',
  }),
  submissionLocale: z.enum(['ar', 'en']).default('ar'),
  idempotencyKey: z
    .string()
    .trim()
    .min(8)
    .max(100)
    .regex(/^[a-zA-Z0-9_-]+$/)
    .optional(),
});

export const jobApplicationStatusUpdateSchema = z.object({
  status: z.enum(JOB_APPLICATION_STATUSES),
  internalNote: z.string().trim().max(2000).optional().nullable(),
});

export const jobApplicationNoteCreateSchema = z.object({
  noteText: z.string().trim().min(2, 'نص الملاحظة الداخلية مطلوب').max(2000),
});

export const careersPolicyUpdateSchema = z.object({
  adminNotificationEmail: z
    .string()
    .trim()
    .email('البريد الإداري لاستقبال إشعارات التوظيف غير صالح')
    .max(200)
    .optional()
    .nullable()
    .or(z.literal('')),
  retentionDays: z.coerce.number().int().min(30).max(3650).default(180),
  maxCvSizeMb: z.coerce.number().int().min(1).max(10).default(5),
});

export const cmsTestimonialUpsertSchema = z.object({
  studentNameAr: z.string().trim().min(2, 'اسم المتدرب أو العميل مطلوب').max(140),
  studentNameEn: z.string().trim().max(140).optional().nullable(),
  roleTitleAr: z.string().trim().max(140).default('متدرب بالأكاديمية'),
  roleTitleEn: z.string().trim().max(140).optional().nullable(),
  companyAr: z.string().trim().max(140).optional().nullable(),
  companyEn: z.string().trim().max(140).optional().nullable(),
  quoteAr: z.string().trim().min(10, 'نص الرأي لا يقل عن 10 أحرف').max(1500),
  quoteEn: z.string().trim().max(1500).optional().nullable(),
  rating: z.coerce.number().int().min(1).max(5).default(5),
  avatarUrl: z.string().trim().max(500).optional().nullable(),
  isPublished: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
});

export const coverCropMetadataSchema = z.object({
  coverFocalX: z.coerce.number().int().min(0).max(100).default(50),
  coverFocalY: z.coerce.number().int().min(0).max(100).default(50),
  coverFitMode: z.enum(['COVER', 'CONTAIN']).default('COVER'),
});

export const courseIntroStateUpdateSchema = z.object({
  action: z.enum(['WATCHED', 'SKIPPED', 'PROGRESS']),
  positionSeconds: z.coerce.number().int().min(0).max(86400).optional(),
});

export const instructorHomepageOrderSchema = z.object({
  items: z.array(
    z.object({
      userId: z.string().trim().min(1),
      showOnHomepage: z.boolean(),
      homepageSortOrder: z.coerce.number().int().min(0).max(9999),
    }),
  ),
});

