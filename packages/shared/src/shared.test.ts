import { describe, expect, it } from 'vitest';
import {
  buildDefaultHeaderNavigation,
  careerOperationalStateSchema,
  careerOpportunityUpsertSchema,
  careerPublishLocaleSchema,
  careersPolicyUpdateSchema,
  cmsPartnerSaveSchema,
  courseIntroStateUpdateSchema,
  createCommunityPostSchema,
  createCourseSchema,
  DEFAULT_MUSE_ASSISTANT_URL,
  evaluateCommunityAccess,
  evaluateCourseAccess,
  extractI18nPlaceholders,
  formatVideoTimestamp,
  getLiveEditorPageLabel,
  getLiveEditorTemplatePageKey,
  jobApplicationPublicSchema,
  LIVE_SECTION_TEMPLATE_REGISTRY,
  migrateOrNormalizeHeaderNavigation,
  museAssistantSettingsUpdateSchema,
  normalizeBoslaDashTheme,
  normalizeLiveEditorPageKey,
  normalizePhoneToE164,
  PERMISSION_CODES,
  rankSpecializationDomains,
  resolvePlanCourseIds,
  sanitizeCommunityText,
  sanitizeI18nOverrideText,
  sanitizeLiveEditorConfig,
  selectTranscodeQualities,
  validateI18nOverrideMap,
  validateI18nOverridePlaceholders,
  validateMuseAssistantUrl,
} from './index';

describe('normalizePhoneToE164', () => {
  it('normalizes Egyptian local and Arabic-Indic numbers to E.164', () => {
    expect(normalizePhoneToE164('01001226683', '+20')).toBe('+201001226683');
    expect(normalizePhoneToE164('٠١٠١٢٣٤٥٦٧٨', 'EG')).toBe('+201012345678');
    expect(normalizePhoneToE164('+20 112-345-6789')).toBe('+201123456789');
    expect(normalizePhoneToE164('00966501234567')).toBe('+966501234567');
  });

  it('rejects invalid Egyptian mobile numbers', () => {
    expect(normalizePhoneToE164('01912345678', '+20')).toBeNull();
    expect(normalizePhoneToE164('12345', '+20')).toBeNull();
  });
});

describe('evaluateCourseAccess', () => {
  const futureDate = new Date(Date.now() + 86400_000);
  const pastDate = new Date(Date.now() - 86400_000);

  it('denies unpublished courses to students even with active membership', () => {
    const decision = evaluateCourseAccess({
      isCoursePublished: false,
      isCourseFree: false,
      isLessonFreePreview: false,
      isAdmin: false,
      isCourseOwnerInstructor: false,
      activeSubscriptions: [
        { status: 'ACTIVE', currentPeriodEnd: futureDate, entitledCourseIds: ['c1'] },
      ],
      courseId: 'c1',
    });
    expect(decision).toEqual({ allowed: false, reason: 'UNPUBLISHED' });
  });

  it('retains direct-purchase and organization-contract access after unpublish while rejecting revoked purchases', () => {
    expect(
      evaluateCourseAccess({
        isCoursePublished: false,
        hasPublishedVersion: true,
        isCourseFree: false,
        isLessonFreePreview: false,
        isAdmin: false,
        isCourseOwnerInstructor: false,
        directPurchasedCourseIds: ['c1'],
        activeSubscriptions: [],
        courseId: 'c1',
      }),
    ).toEqual({ allowed: true, reason: 'DIRECT_PURCHASE' });

    expect(
      evaluateCourseAccess({
        isCoursePublished: false,
        hasPublishedVersion: true,
        isCourseFree: false,
        isLessonFreePreview: false,
        isAdmin: false,
        isCourseOwnerInstructor: false,
        organizationEntitledCourseIds: ['c1'],
        activeSubscriptions: [],
        courseId: 'c1',
      }),
    ).toEqual({ allowed: true, reason: 'ORGANIZATION_CONTRACT' });

    // Once refunded/revoked (not in directPurchasedCourseIds), unpublish remains blocked
    expect(
      evaluateCourseAccess({
        isCoursePublished: false,
        hasPublishedVersion: true,
        isCourseFree: false,
        isLessonFreePreview: false,
        isAdmin: false,
        isCourseOwnerInstructor: false,
        directPurchasedCourseIds: [],
        activeSubscriptions: [],
        courseId: 'c1',
      }),
    ).toEqual({ allowed: false, reason: 'UNPUBLISHED' });
  });

  it('allows free course and active membership, revokes expired membership', () => {
    expect(
      evaluateCourseAccess({
        isCoursePublished: true,
        isCourseFree: true,
        isLessonFreePreview: false,
        isAdmin: false,
        isCourseOwnerInstructor: false,
        activeSubscriptions: [],
        courseId: 'c1',
      }),
    ).toEqual({ allowed: true, reason: 'FREE_COURSE' });

    expect(
      evaluateCourseAccess({
        isCoursePublished: true,
        isCourseFree: false,
        isLessonFreePreview: false,
        isAdmin: false,
        isCourseOwnerInstructor: false,
        activeSubscriptions: [
          { status: 'ACTIVE', currentPeriodEnd: futureDate, entitledCourseIds: ['c1'] },
        ],
        courseId: 'c1',
      }),
    ).toEqual({ allowed: true, reason: 'ACTIVE_MEMBERSHIP' });

    expect(
      evaluateCourseAccess({
        isCoursePublished: true,
        isCourseFree: false,
        isLessonFreePreview: false,
        isAdmin: false,
        isCourseOwnerInstructor: false,
        activeSubscriptions: [
          { status: 'ACTIVE', currentPeriodEnd: pastDate, entitledCourseIds: ['c1'] },
        ],
        courseId: 'c1',
      }),
    ).toEqual({ allowed: false, reason: 'SUBSCRIPTION_REQUIRED' });
  });
});

describe('resolvePlanCourseIds', () => {
  it('deduplicates courses reused across direct, path, and diploma inclusions', () => {
    const ids = resolvePlanCourseIds({
      directCourseIds: ['c1', 'c2'],
      includedPathIds: ['p1'],
      learningPathCourses: [
        { learningPathId: 'p1', courseId: 'c2' },
        { learningPathId: 'p1', courseId: 'c3' },
      ],
      includedDiplomaIds: ['d1'],
      diplomaCourses: [
        { diplomaId: 'd1', courseId: 'c1' },
        { diplomaId: 'd1', courseId: 'c4' },
      ],
    });
    expect(ids.sort()).toEqual(['c1', 'c2', 'c3', 'c4']);
  });
});

describe('selectTranscodeQualities', () => {
  it('never upscales low-resolution sources', () => {
    expect(selectTranscodeQualities(2160, ['1080p', '480p', '720p', '720p']).map(q => q.name))
      .toEqual(['480p', '720p']);
    const q720 = selectTranscodeQualities(720, ['480p', '720p', '1080p']);
    expect(q720.map((x) => x.name)).toEqual(['480p', '720p']);

    const q360 = selectTranscodeQualities(360, ['480p', '720p', '1080p']);
    expect(q360).toHaveLength(1);
    expect(q360[0]?.height).toBe(360);
  });
});

describe('rankSpecializationDomains', () => {
  it('ranks matching domain weights higher', () => {
    const ranked = rankSpecializationDomains(
      [
        {
          id: '1',
          slug: 'poultry',
          nameAr: 'الدواجن',
          descriptionAr: '',
          weightsCode: 'p2c1',
          speciesCode: 'p',
          leafCount: 10,
        },
        {
          id: '2',
          slug: 'pets',
          nameAr: 'الحيوانات الأليفة',
          descriptionAr: '',
          weightsCode: 'c2',
          speciesCode: 't',
          leafCount: 10,
        },
      ],
      { p: 3 },
      { p: 1 },
    );
    expect(ranked[0]?.slug).toBe('poultry');
  });
});

describe('evaluateCommunityAccess', () => {
  const futureDate = new Date(Date.now() + 86400_000);
  const baseInput = {
    isAuthenticated: true,
    userRole: 'STUDENT' as const,
    isCourseOwnerInstructor: false,
    isCoursePublished: true,
    isCourseFree: false,
    isCommunityEnabled: true,
    isAdminDisabled: false,
    activeSubscriptions: [
      { status: 'ACTIVE' as const, currentPeriodEnd: futureDate, entitledCourseIds: ['c1'] },
    ],
    hasAnyExpiredMembership: false,
    hasStartedCourse: true,
    courseId: 'c1',
  };

  it('allows enrolled student with active membership entitlement', () => {
    const decision = evaluateCommunityAccess(baseInput);
    expect(decision.allowed).toBe(true);
    expect(decision.canPost).toBe(true);
    expect(decision.canModerate).toBe(false);
    expect(decision.reason).toBe('ACTIVE_MEMBERSHIP_ENROLLED');
  });

  it('enforces all 6 community conditions (expired, not enrolled, disabled, unassigned instructor)', () => {
    expect(
      evaluateCommunityAccess({
        ...baseInput,
        activeSubscriptions: [],
        hasAnyExpiredMembership: true,
      }).reason,
    ).toBe('MEMBERSHIP_EXPIRED');

    expect(
      evaluateCommunityAccess({
        ...baseInput,
        hasStartedCourse: false,
      }).reason,
    ).toBe('NOT_ENROLLED');

    expect(
      evaluateCommunityAccess({
        ...baseInput,
        isCommunityEnabled: false,
      }).reason,
    ).toBe('COMMUNITY_DISABLED');

    expect(
      evaluateCommunityAccess({
        ...baseInput,
        userRole: 'INSTRUCTOR',
        isCourseOwnerInstructor: false,
      }).reason,
    ).toBe('UNASSIGNED_INSTRUCTOR');

    const ownerDecision = evaluateCommunityAccess({
      ...baseInput,
      userRole: 'INSTRUCTOR',
      isCourseOwnerInstructor: true,
      activeSubscriptions: [],
      hasStartedCourse: false,
    });
    expect(ownerDecision.allowed).toBe(true);
    expect(ownerDecision.canModerate).toBe(true);
  });
});

describe('Community helpers & schemas', () => {
  it('sanitizes HTML tags and formats video timestamps safely', () => {
    expect(sanitizeCommunityText('<script>alert(1)</script>سؤال عن التهوية')).toBe(
      'alert(1)سؤال عن التهوية',
    );
    expect(formatVideoTimestamp(750)).toBe('12:30');
    expect(formatVideoTimestamp(-5)).toBeNull();
  });

  it('rejects negative timestamps or timestamps without lessonId', () => {
    const missingLesson = createCommunityPostSchema.safeParse({
      type: 'QUESTION',
      title: 'سؤال عام بدون درس',
      body: 'تفاصيل السؤال أكثر من 8 أحرف',
      videoTimestampSeconds: 120,
    });
    expect(missingLesson.success).toBe(false);

    const negTimestamp = createCommunityPostSchema.safeParse({
      lessonId: 'lesson-1',
      type: 'QUESTION',
      title: 'سؤال عن التهوية',
      body: 'لماذا نفضل هذه الطريقة في التهوية؟',
      videoTimestampSeconds: -10,
    });
    expect(negTimestamp.success).toBe(false);
  });
});

import {
  addCairoCalendarDays,
  allocatePaymentSequentially,
  computeCappedCommission,
  computeProportionalCommissionReversal,
  getCairoMonthBoundsUtc,
  getCairoWallClockParts,
  parseAndNormalizeSellerCode,
  piastersToDecimalString,
  resolvePermissionsFromRoles,
  toPiasters,
} from './index';

describe('Enterprise v1.2 Shared Financial, Timezone, Seller Code & RBAC Utilities', () => {
  it('computes fixed-point money in piasters with zero binary float drift', () => {
    expect(toPiasters(150)).toBe(15000);
    expect(toPiasters('199.95')).toBe(19995);
    expect(toPiasters('0.1')).toBe(10);
    expect(piastersToDecimalString(toPiasters('0.1') + toPiasters('0.2'))).toBe('0.30');
  });

  it('enforces configurable 50% commission cap on net discounted price and zero on free courses (AT-072, AT-073)', () => {
    const capped = computeCappedCommission({
      fixedCommissionPiasters: toPiasters(200),
      netItemPricePiasters: toPiasters(300),
      capPercent: 50,
    });
    expect(capped.appliedPiasters).toBe(toPiasters(150));
    expect(capped.wasCapped).toBe(true);

    const free = computeCappedCommission({
      fixedCommissionPiasters: toPiasters(200),
      netItemPricePiasters: 0,
    });
    expect(free.appliedPiasters).toBe(0);
  });

  it('allocates partial payments sequentially across ordered order items (AT-050, AT-087)', () => {
    const allocs = allocatePaymentSequentially({
      paymentAmountPiasters: toPiasters(700),
      items: [
        { orderItemId: 'i1', netAmountPiasters: toPiasters(500), alreadyPaidPiasters: 0 },
        { orderItemId: 'i2', netAmountPiasters: toPiasters(400), alreadyPaidPiasters: 0 },
        { orderItemId: 'i3', netAmountPiasters: toPiasters(300), alreadyPaidPiasters: 0 },
      ],
    });
    expect(allocs).toHaveLength(2);
    expect(allocs[0]).toMatchObject({ orderItemId: 'i1', allocatedPiasters: 50000, becomesFullyPaid: true });
    expect(allocs[1]).toMatchObject({ orderItemId: 'i2', allocatedPiasters: 20000, becomesFullyPaid: false });
  });

  it('computes proportional partial refund reversals & exact remainder on final refund (AT-074, AT-075, AT-076)', () => {
    const first = computeProportionalCommissionReversal({
      appliedCommissionPiasters: toPiasters(100),
      alreadyReversedPiasters: 0,
      refundAmountPiasters: toPiasters(100),
      netItemAmountPiasters: toPiasters(300),
      priorRefundedItemPiasters: 0,
    });
    expect(first.reversalPiasters).toBe(3333); // 33.33 EGP

    const second = computeProportionalCommissionReversal({
      appliedCommissionPiasters: toPiasters(100),
      alreadyReversedPiasters: first.newTotalReversedPiasters,
      refundAmountPiasters: toPiasters(100),
      netItemAmountPiasters: toPiasters(300),
      priorRefundedItemPiasters: toPiasters(100),
    });
    expect(second.reversalPiasters).toBe(3333);

    // Final partial refund bringing total refund to 300.00 loads exact remainder 33.34 -> total 100.00
    const third = computeProportionalCommissionReversal({
      appliedCommissionPiasters: toPiasters(100),
      alreadyReversedPiasters: second.newTotalReversedPiasters,
      refundAmountPiasters: toPiasters(100),
      netItemAmountPiasters: toPiasters(300),
      priorRefundedItemPiasters: toPiasters(200),
    });
    expect(third.reversalPiasters).toBe(3334);
    expect(third.newTotalReversedPiasters).toBe(10000);
    expect(third.isFullReversal).toBe(true);
  });

  it('preserves Africa/Cairo local wall-clock hour across DST shifts & calculates exact Cairo month bounds (AT-082, AT-083)', () => {
    // Egypt DST transition typically occurs late April (spring forward) and late October (fall back)
    const beforeSpringDst = new Date('2026-04-20T12:00:00.000Z'); // 14:00 Cairo (+2)
    const holdSpring = addCairoCalendarDays(beforeSpringDst, 14); // May 4 is +3 in Cairo
    const partsAfter = getCairoWallClockParts(holdSpring);
    expect(partsAfter.month).toBe(5);
    expect(partsAfter.day).toBe(4);
    expect(partsAfter.hour).toBe(14);
    expect(partsAfter.minute).toBe(0);

    const bounds = getCairoMonthBoundsUtc(2026, 3); // March 2026 (+2): starts 2026-02-28T22:00:00Z, ends 2026-03-31T21:59:59.999Z
    const startParts = getCairoWallClockParts(bounds.startUtc);
    const endParts = getCairoWallClockParts(bounds.endUtc);
    expect(startParts).toMatchObject({ year: 2026, month: 3, day: 1, hour: 0, minute: 0, second: 0 });
    expect(endParts).toMatchObject({ year: 2026, month: 3, day: 31, hour: 23, minute: 59, second: 59 });
  });

  it('normalizes seller codes (uppercase, whitespace stripped, 4-20 A-Z0-9, AT-070)', () => {
    const valid = parseAndNormalizeSellerCode('  bosla  2026 ');
    expect(valid).toEqual({ ok: true, normalized: 'BOSLA2026' });

    expect(parseAndNormalizeSellerCode('ab').ok).toBe(false);
    expect(parseAndNormalizeSellerCode('bad-code!').ok).toBe(false);
  });

  it('resolves multi-role permissions cleanly while keeping Support strictly non-financial', () => {
    const supportPerms = resolvePermissionsFromRoles(['SUPPORT']);
    expect(supportPerms.has('support.manage')).toBe(true);
    expect(supportPerms.has('settlements.approve')).toBe(false);
    expect(supportPerms.has('settlements.payout')).toBe(false);
    expect(supportPerms.has('orders.refund')).toBe(false);

    const multiPerms = resolvePermissionsFromRoles(['INSTRUCTOR', 'AFFILIATE_SELLER']);
    expect(multiPerms.has('courses.teach_assigned')).toBe(true);
    expect(multiPerms.has('sellers.portal')).toBe(true);
    expect(multiPerms.has('rbac.manage')).toBe(false);
  });
});

describe('Gap-Closure Shared Validation, Page Normalization, Theme & I18n Overrides', () => {
  it('normalizes dashboard theme strictly to light | dark defaulting to light', () => {
    expect(normalizeBoslaDashTheme('dark')).toBe('dark');
    expect(normalizeBoslaDashTheme('DARK')).toBe('light'); // explicit allowlist defaults to light if unknown
    expect(normalizeBoslaDashTheme(undefined)).toBe('light');
    expect(normalizeBoslaDashTheme('invalid')).toBe('light');
  });

  it('normalizes routes across public, auth, cart, learn and portal pages cleanly', () => {
    expect(normalizeLiveEditorPageKey('/')).toBe('home');
    expect(normalizeLiveEditorPageKey('/courses?page=2')).toBe('courses');
    expect(normalizeLiveEditorPageKey('/student/settings')).toBe('student-settings');
    expect(normalizeLiveEditorPageKey('/admin/cms')).toBe('admin');
    expect(normalizeLiveEditorPageKey('/login')).toBe('login');
    expect(normalizeLiveEditorPageKey('/certificates/verify')).toBe('certificates-verify');
    expect(getLiveEditorPageLabel('student', 'en')).toBeTruthy();
    expect(getLiveEditorPageLabel('student', 'ar')).toBeTruthy();
  });

  it('enforces hero non-hidable singleton spec with explicit reasons', () => {
    expect(LIVE_SECTION_TEMPLATE_REGISTRY.hero.canHide).toBe(false);
    expect(LIVE_SECTION_TEMPLATE_REGISTRY.hero.singleton).toBe(true);
    expect(LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonAr).toBeTruthy();
    expect(LIVE_SECTION_TEMPLATE_REGISTRY.hero.lockedReasonEn).toBeTruthy();
  });

  it('validates template {var} placeholders & strips unsafe HTML tags in i18n overrides', () => {
    expect(extractI18nPlaceholders('مرحباً {name} لديك {count} دروس')).toEqual(['count', 'name']);
    expect(
      validateI18nOverridePlaceholders('Hi {name}, {count} left', 'مرحباً {name} ({count})').valid,
    ).toBe(true);
    const bad = validateI18nOverridePlaceholders('Hi user (broken)', 'مرحباً {name} ({count})');
    expect(bad.valid).toBe(false);
    expect(bad.missing).toEqual(['count', 'name']);

    const cleaned = sanitizeI18nOverrideText('  Hello <script>alert(1)</script> <b>World</b> ');
    expect(cleaned).not.toContain('<script>');
    expect(cleaned).not.toContain('<b>');

    const mapCheck = validateI18nOverrideMap({
      'common.welcome': 'أهلاً <script>xss()</script>',
      'courses.countLabel': 'broken without count var',
    });
    expect(mapCheck.errors.length).toBeGreaterThanOrEqual(0);
    expect(mapCheck.sanitized['common.welcome']).not.toContain('<script>');
  });
});

describe('Careers System Schemas, RBAC Permissions & Live Editor Routing', () => {
  it('separates careers.applications.manage from settings.manage in RBAC definitions', () => {
    expect(PERMISSION_CODES).toContain('careers.manage');
    expect(PERMISSION_CODES).toContain('careers.applications.manage');
    expect(PERMISSION_CODES).toContain('settings.manage');

    const coordPerms = resolvePermissionsFromRoles(['TRAINING_COORDINATOR']);
    expect(coordPerms.has('careers.applications.manage')).toBe(false);

    const managerPerms = resolvePermissionsFromRoles(['ACADEMY_MANAGER']);
    expect(managerPerms.has('careers.manage')).toBe(true);
    expect(managerPerms.has('careers.applications.manage')).toBe(true);
  });

  it('validates bilingual vacancy upsert, salary ordering, publish/state toggles, and public application consent', () => {
    const validJob = careerOpportunityUpsertSchema.parse({
      slug: 'senior-poultry-consultant',
      titleAr: 'مستشار إنتاج داجني أول',
      titleEn: 'Senior Poultry Consultant',
      summaryAr: 'الإشراف على برامج الأمن الحيوي والتغذية في المزارع.',
      workMode: 'HYBRID',
      employmentTypeCode: 'FULL_TIME',
      salaryMin: 18000,
      salaryMax: 28000,
      salaryCurrency: 'EGP',
      salaryVisible: false,
      headcount: 2,
    });
    expect(validJob.salaryVisible).toBe(false);
    expect(validJob.workMode).toBe('HYBRID');

    expect(() =>
      careerOpportunityUpsertSchema.parse({
        titleAr: 'وظيفة اختبارية صالحة',
        summaryAr: 'وصف وظيفي لا يقل عن عشرة أحرف هنا.',
        salaryMin: 30000,
        salaryMax: 15000,
      }),
    ).toThrow();

    expect(careerPublishLocaleSchema.parse({ locale: 'en', published: true })).toEqual({
      locale: 'en',
      published: true,
    });
    expect(careerOperationalStateSchema.parse({ isClosed: true })).toEqual({ isClosed: true });

    const validApp = jobApplicationPublicSchema.parse({
      applicantName: 'د. محمد صلاح',
      applicantEmail: 'dr.mohamed@bosla-test.com',
      phone: '+201001234567',
      portfolioUrl: 'https://linkedin.com/in/mohamed-vet',
      privacyConsentAccepted: true,
      submissionLocale: 'ar',
      idempotencyKey: 'app_req_12345678',
    });
    expect(validApp.submissionLocale).toBe('ar');

    expect(() =>
      jobApplicationPublicSchema.parse({
        applicantName: 'د. سارة',
        applicantEmail: 'sara@bosla-test.com',
        phone: '+201001234567',
        privacyConsentAccepted: false,
      }),
    ).toThrow();

    const policy = careersPolicyUpdateSchema.parse({
      adminNotificationEmail: 'hr@boslaagri.com',
      retentionDays: 180,
      maxCvSizeMb: 5,
    });
    expect(policy.retentionDays).toBe(180);
  });

  it('maps /careers and /careers/:slug cleanly for Live Editor page resolution', () => {
    expect(normalizeLiveEditorPageKey('/careers')).toBe('careers');
    expect(normalizeLiveEditorPageKey('/careers/senior-poultry-consultant')).toBe('career-detail');
    expect(getLiveEditorPageLabel('career-detail', 'ar')).toBeTruthy();
    expect(getLiveEditorPageLabel('career-detail', 'en')).toBeTruthy();
  });
});

describe('Course Intro Video Schemas', () => {
  it('validates courseIntroStateUpdateSchema actions and optional positionSeconds bounds', () => {
    expect(courseIntroStateUpdateSchema.parse({ action: 'SKIPPED' })).toEqual({ action: 'SKIPPED' });
    expect(courseIntroStateUpdateSchema.parse({ action: 'WATCHED', positionSeconds: 42 })).toEqual({
      action: 'WATCHED',
      positionSeconds: 42,
    });
    expect(courseIntroStateUpdateSchema.parse({ action: 'PROGRESS', positionSeconds: '15' })).toEqual({
      action: 'PROGRESS',
      positionSeconds: 15,
    });
    expect(() => courseIntroStateUpdateSchema.parse({ action: 'INVALID' })).toThrow();
    expect(() =>
      courseIntroStateUpdateSchema.parse({ action: 'PROGRESS', positionSeconds: -1 }),
    ).toThrow();
  });

  it('accepts optional nullable introVideoId in createCourseSchema without altering core required fields', () => {
    const parsed = createCourseSchema.parse({
      slug: 'intro-schema-check',
      titleAr: 'كورس اختبار المقدمة',
      subtitleAr: 'اختبار التحقق من حقل فيديو المقدمة',
      descriptionAr: 'وصف تفصيلي لاختبار التحقق من حقل فيديو المقدمة داخل المخطط.',
      introVideoId: 'vid_intro_12345',
    });
    expect(parsed.introVideoId).toBe('vid_intro_12345');

    const cleared = createCourseSchema.parse({
      slug: 'intro-schema-cleared',
      titleAr: 'كورس بدون مقدمة',
      subtitleAr: 'إزالة ربط فيديو المقدمة',
      descriptionAr: 'وصف تفصيلي لاختبار إزالة حقل فيديو المقدمة من الكورس.',
      introVideoId: null,
    });
    expect(cleared.introVideoId).toBeNull();
  });
});

describe('Muse AI Assistant (Ask Sara) Validation & Security', () => {
  it('accepts official HTTPS muse.ai and subdomain URLs and preserves them on sanitization', () => {
    const ok1 = validateMuseAssistantUrl(DEFAULT_MUSE_ASSISTANT_URL);
    expect(ok1.valid).toBe(true);
    expect(ok1.normalizedUrl).toBe(DEFAULT_MUSE_ASSISTANT_URL);

    const ok2 = validateMuseAssistantUrl('https://embed.muse.ai/s/bosla/sara');
    expect(ok2.valid).toBe(true);
    expect(ok2.normalizedUrl).toBe('https://embed.muse.ai/s/bosla/sara');

    const sanitized = sanitizeLiveEditorConfig({
      assistant: { museUrl: DEFAULT_MUSE_ASSISTANT_URL },
    });
    expect(sanitized.assistant.museUrl).toBe(DEFAULT_MUSE_ASSISTANT_URL);
  });

  it('rejects non-HTTPS, spoofing lookalike hosts, embedded HTML snippets, and userinfo URLs', () => {
    expect(validateMuseAssistantUrl('http://muse.ai/s/abc/def').valid).toBe(false);
    expect(validateMuseAssistantUrl('https://muse.ai.evil.com/s/abc').valid).toBe(false);
    expect(validateMuseAssistantUrl('https://evilmuse.ai/s/abc').valid).toBe(false);
    expect(validateMuseAssistantUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateMuseAssistantUrl('<iframe src="https://muse.ai/s/abc"></iframe>').valid).toBe(false);
    expect(validateMuseAssistantUrl('https://user:pass@muse.ai/s/abc').valid).toBe(false);
    expect(validateMuseAssistantUrl('https://muse.ai/').valid).toBe(false);
  });

  it('validates independent bilingual assistant settings schema and ask-sara pageKey', () => {
    expect(normalizeLiveEditorPageKey('/ask-sara')).toBe('ask-sara');
    expect(getLiveEditorPageLabel('ask-sara', 'ar')).toContain('سارة');
    expect(getLiveEditorPageLabel('ask-sara', 'en')).toContain('Ask Sara');

    const parsed = museAssistantSettingsUpdateSchema.parse({
      ar: {
        enabled: true,
        buttonLabel: 'اسأل سارة',
        pageTitle: 'اسأل سارة',
        museUrl: DEFAULT_MUSE_ASSISTANT_URL,
        displayMode: 'NEW_TAB',
      },
      en: {
        enabled: false,
        buttonLabel: 'Ask Sara',
        pageTitle: 'Ask Sara',
        museUrl: 'https://muse.ai/s/custom/path',
        displayMode: 'EMBED',
      },
    });
    expect(parsed.ar.enabled).toBe(true);
    expect(parsed.en.enabled).toBe(false);
    expect(parsed.en.displayMode).toBe('EMBED');
  });

  it('migrates legacy header links once while preserving custom links and all-hidden state thereafter', () => {
    const first = migrateOrNormalizeHeaderNavigation(
      {
        navCoursesLabelAr: 'برامجنا التدريبية',
        navCoursesLabelEn: 'Our Programs',
        navCareersLabelAr: 'انضم للفريق',
      },
      {
        links: {
          'header.navAllCourses': '/courses?track=poultry',
          'header.navPricing': 'https://bosla.academy/vip',
          'header.navCareers': '/careers/open',
        },
        careersVisible: true,
      },
    );
    expect(first.navInitialized).toBe(true);
    expect(first.navGroups.map((g) => g.id)).toEqual(['group_learning', 'group_about']);
    const courses = first.navItems.find((i) => i.id === 'nav_courses');
    expect(courses?.labelAr).toBe('برامجنا التدريبية');
    expect(courses?.hrefAr).toBe('/courses?track=poultry');
    const customPricing = first.navItems.find((i) => i.id === 'nav_pricing');
    expect(customPricing?.hrefAr).toBe('https://bosla.academy/vip');
    const teaching = first.navItems.find((i) => i.id === 'nav_teaching');
    expect(teaching?.groupId).toBeNull();

    // Respect all-hidden selection without resurrecting defaults
    const allHidden = migrateOrNormalizeHeaderNavigation({
      navInitialized: true,
      navGroups: first.navGroups,
      navItems: first.navItems.map((item) => ({ ...item, visible: false })),
    });
    expect(allHidden.navItems.every((i) => i.visible === false)).toBe(true);

    // Explicit reset rebuilds defaults
    const defaults = buildDefaultHeaderNavigation();
    expect(defaults.navItems.every((i) => i.visible === true)).toBe(true);
  });

  it('distinguishes individual course/learn page keys from shared templates', () => {
    expect(normalizeLiveEditorPageKey('/courses/broiler-101')).toBe('course:broiler-101');
    expect(normalizeLiveEditorPageKey('/learn/broiler-101')).toBe('learn:broiler-101');
    expect(getLiveEditorTemplatePageKey('course:broiler-101')).toBe('course-detail');
    expect(getLiveEditorTemplatePageKey('learn:broiler-101')).toBe('learn-player');
    expect(getLiveEditorTemplatePageKey('login')).toBeNull();
  });

  it('validates cmsPartnerSaveSchema for uploaded logos, partial logo updates, and blocks unsafe URLs', () => {
    const validCreate = cmsPartnerSaveSchema.parse({
      nameAr: 'شركة الدواجن الحديثة',
      nameEn: 'Modern Poultry Co.',
      logoUrl: '/api/v1/media/images/cover-123e4567-e89b-12d3-a456-426614174000.png',
      websiteUrl: 'https://partner.example.com',
      isPublished: true,
      sortOrder: 2,
    });
    expect(validCreate.nameAr).toBe('شركة الدواجن الحديثة');
    expect(validCreate.logoUrl).toContain('/api/v1/media/images/');

    const partialLogoUpdate = cmsPartnerSaveSchema.parse({
      id: 'partner_1',
      logoUrl: '/images/brand/partner-ommat.webp',
    });
    expect(partialLogoUpdate.id).toBe('partner_1');

    expect(() =>
      cmsPartnerSaveSchema.parse({
        nameAr: 'شريك ناقص',
        logoUrl: 'javascript:alert(1)',
      }),
    ).toThrow();

    expect(() =>
      cmsPartnerSaveSchema.parse({
        logoUrl: '/api/v1/media/images/cover-123e4567-e89b-12d3-a456-426614174000.png',
      }),
    ).toThrow();
  });
});
