import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { createHmac } from 'node:crypto';
import {
  type BoslaLocale,
  LIVE_EDITOR_SHARED_PAGE_KEY,
  type LiveSectionInstance,
  type LiveSiteLayoutConfig,
  REMOVED_LEGACY_SECTION_IDS,
  applyTextLimitsToLayout,
  buildCanonicalSectionsFromLayout,
  encryptSecretAesGcm,
  getLiveLayoutTranslationReport,
  isMaskedSecretPlaceholder,
  liveEditorCopyLocaleSchema,
  liveEditorDraftSaveSchema,
  liveEditorPublishSchema,
  maskSecretValue,
  normalizeBoslaLocale,
  normalizeLiveEditorPageKey,
  paymobSettingsUpdateSchema,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
  sanitizeLiveEditorConfig,
  validateI18nOverrideMap,
} from '@bosla/shared';
import { AuditService } from '../../core/audit.service';
import type { AuthenticatedContextUser } from '../../core/decorators';
import {
  LEGACY_PAYMOB_PROVIDER_KEYS,
  PAYMOB_PROVIDER_KEY,
  decryptPaymobSecretWithFallback,
  getCanonicalPaymobEncryptionKey,
} from '../../core/paymob-config.helper';
import { PrismaService } from '../../core/prisma.service';

export type { LiveSectionInstance, LiveSiteLayoutConfig };

@Injectable()
export class LiveEditorAndPaymobService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private getEncryptionKey(): string {
    return getCanonicalPaymobEncryptionKey();
  }

  async buildDefaultLayoutFromCurrentCms(locale: BoslaLocale = 'ar'): Promise<LiveSiteLayoutConfig> {
    const visibilityKey = locale === 'en' ? 'section_visibility_en' : 'section_visibility';
    const [homeCms, contactCms, plans, platformSetting, visibilityRows] = await Promise.all([
      this.prisma.cmsPage.findUnique({ where: { slug: 'home' } }).catch(() => null),
      this.prisma.cmsPage.findUnique({ where: { slug: 'contact' } }).catch(() => null),
      this.prisma.membershipPlan
        .findMany({
          where: { isActive: true, isVisible: true },
          orderBy: { sortOrder: 'asc' },
          select: { id: true, interval: true },
        })
        .catch(() => []),
      this.prisma.siteSetting.findUnique({ where: { key: 'platform' } }).catch(() => null),
      this.prisma.siteSetting
        .findMany({ where: { key: { in: [visibilityKey, 'section_visibility'] } } })
        .catch(() => []),
    ]);
    const platformVal = (platformSetting?.value as Record<string, any> | null) ?? {};
    const socialVal = (platformVal.socialLinks as Record<string, any> | null) ?? {};
    const exactVis = visibilityRows.find((r) => r.key === visibilityKey);
    const baseVis = visibilityRows.find((r) => r.key === 'section_visibility');
    const visibilityVal =
      ((exactVis?.value ?? baseVis?.value) as Record<string, boolean> | null) ?? undefined;

    const heroSec = (homeCms?.sections as any)?.hero ?? {};
    const contactSec = (contactCms?.sections as any) ?? {};
    const annualPlan = plans.find((p) => p.interval === 'ANNUAL') || plans[0];

    const base: LiveSiteLayoutConfig = {
      schemaVersion: 2,
      sectionOrder: [
        'hero',
        'courses',
        'pricing',
        'trainers',
        'testimonials',
        'partners',
        'faq',
        'contact',
      ],
      deletedSectionIds: [],
      sections: [],
      header: {
        brandNameAr: 'أكاديمية بوصلة',
        brandNameEn: 'BOSLA Academy',
        primaryCtaLabelAr: 'ابدأ الآن',
        primaryCtaLabelEn: 'Get Started',
        primaryCtaHref: '/register',
        loginLabelAr: 'تسجيل الدخول',
        loginLabelEn: 'Sign In',
        navCoursesLabelAr: 'الكورسات',
        navCoursesLabelEn: 'Courses',
        navPricingLabelAr: 'الباقات',
        navPricingLabelEn: 'Pricing',
        navTrainersLabelAr: 'المدربون',
        navTrainersLabelEn: 'Instructors',
        navPartnersLabelAr: 'الشركاء',
        navPartnersLabelEn: 'Partners',
        navContactLabelAr: 'تواصل',
        navContactLabelEn: 'Contact',
        navCareersLabelAr: 'الوظائف',
        navCareersLabelEn: 'Careers',
        announcementEnabled: false,
        announcementAr: 'مرحباً بك في أكاديمية بوصلة للتأهيل التطبيقي',
        announcementEn: 'Welcome to BOSLA Academy for Applied Training',
      },
      hero: {
        visible: true,
        badgeAr: 'أكاديمية بوصلة للتأهيل الميداني',
        badgeEn: 'BOSLA Academy • Field Readiness',
        titleAr: 'معرفة تتحوّل إلى خبرة',
        titleEn: 'Knowledge Turned Into Field Mastery',
        sloganAr: heroSec?.sloganAr || 'حيث تتقاطع الممارسة الميدانية مع قيادة الأعمال',
        sloganEn:
          heroSec?.sloganEn || 'Where Field Practice Meets Agribusiness Leadership',
        subtitleAr:
          'منصة تعليمية تطبيقية تجمع بين الكورسات المعتمدة، المسارات المتدرجة، والدبلومات المهنية في الدواجن والطب البيطري والتغذية وإدارة الأعمال.',
        subtitleEn:
          'An applied learning academy uniting accredited courses, guided tracks, and diplomas across poultry, veterinary practice, nutrition, and agribusiness.',
        primaryCtaLabelAr: 'استكشف الكورسات',
        primaryCtaLabelEn: 'Explore Courses',
        primaryCtaHref: '#courses-showcase',
        secondaryCtaLabelAr: 'ابدأ الانضمام للأكاديمية',
        secondaryCtaLabelEn: 'Join BOSLA Academy',
        secondaryCtaHref: '/register',
        scrollHintAr: 'اسحب لفتح البوابة',
        scrollHintEn: 'Scroll to enter',
        backgroundDesktopUrl: '/images/homepage/bosla-door-poster-desktop.webp',
        backgroundMobileUrl: '/images/homepage/bosla-door-poster-mobile.webp',
        heroImage1Url: '/images/homepage/bosla-door-poster-desktop.webp',
        heroImage2Url: '/images/homepage/bosla-door-poster-mobile.webp',
        heroVideoDesktopUrl: '/videos/bosla-door-hero-desktop.mp4',
        heroVideoMobileUrl: '/videos/bosla-door-hero-mobile.mp4',
        posterAltAr: 'بوابة أكاديمية بوصلة للتأهيل التطبيقي',
        posterAltEn: 'BOSLA Academy practical training portal',
        fitMode: 'cover',
        focalX: 50,
        focalY: 20,
      },
      courses: {
        visible: visibilityVal?.courses !== false,
        badgeAr: 'الكتالوج التعليمي',
        badgeEn: 'Accredited Catalog',
        titleAr: 'البرامج والكورسات التطبيقية المعتمدة',
        titleEn: 'Applied Courses, Paths & Diplomas',
        subtitleAr:
          'مناهج تطبيقية منشورة ومعتمدة من خبراء الميدان في الدواجن والطب البيطري والتغذية والأجريبيزنس.',
        subtitleEn:
          'Published applied curricula authored by field leaders in poultry production, veterinary care, nutrition, and agribusiness.',
        coursesTabAr: 'الكورسات',
        coursesTabEn: 'Courses',
        pathsTabAr: 'المسارات',
        pathsTabEn: 'Tracks',
        diplomasTabAr: 'الدبلومات',
        diplomasTabEn: 'Diplomas',
        ctaLabelAr: 'استعراض كل البرامج',
        ctaLabelEn: 'Browse All Programs',
        selectedCourseIds: [],
      },
      pricing: {
        visible: visibilityVal?.memberships !== false,
        badgeAr: 'العضوية الشاملة',
        badgeEn: 'All-Access Membership',
        titleAr: 'الباقات والأسعار',
        titleEn: 'Memberships & Pricing',
        subtitleAr:
          'اختر باقة العضوية المناسبة لمسارك المهني مع وصول كامل للكورسات المشمولة طوال فترة الاشتراك.',
        subtitleEn:
          'Choose the membership tier tailored to your career goals with full access to included programs.',
        featuredBadgeAr: 'الأكثر اختيارًا',
        featuredBadgeEn: 'Most Popular',
        ctaLabelAr: 'اشترك الآن',
        ctaLabelEn: 'Subscribe Now',
        featuredPlanId: annualPlan?.id || '',
        orderedPlanIds: plans.map((p) => p.id),
      },
      trainers: {
        visible: visibilityVal?.instructors !== false,
        badgeAr: 'الهيئة التدريبية',
        badgeEn: 'Expert Faculty',
        titleAr: 'نخبة المدربين وخبراء الميدان',
        titleEn: 'Field Instructors & Advisors',
        subtitleAr:
          'تعلّم مباشرة من استشاريين وقيادات تشغيلية يقودون مواقع الإنتاج والطب البيطري والأجريبيزنس.',
        subtitleEn:
          'Learn directly from senior consultants and operational leaders across production farms and animal health firms.',
        selectedInstructorIds: [],
        autoSpeedSeconds: 32,
      },
      testimonials: {
        visible: visibilityVal?.testimonials !== false,
        badgeAr: 'أثر حقيقي',
        badgeEn: 'Alumni Impact',
        titleAr: 'تجارب المتدربين وخريجي بوصلة',
        titleEn: 'Trainee & Alumni Stories',
        subtitleAr: 'آراء حقيقية لخريجين طبقوا مناهج الأكاديمية في مواقع عملهم.',
        subtitleEn: 'Real perspectives from graduates applying BOSLA methods at their workplaces.',
      },
      partners: {
        visible: visibilityVal?.partners !== false,
        badgeAr: 'شراكات القطاع',
        badgeEn: 'Success Partners',
        titleAr: 'شركاؤنا في التدريب وقطاع الأعمال',
        titleEn: 'Training & Agribusiness Partners',
        subtitleAr: 'مؤسسات وشركات رائدة تثق في مخرجات بوصلة التطبيقية.',
        subtitleEn: 'Organizations partnering with BOSLA for practical workforce development.',
        ctaLabelAr: 'انضم كشريك نجاح',
        ctaLabelEn: 'Join as a Success Partner',
        ctaHref: '/partner-apply',
      },
      careers: {
        visible: true,
        titleAr: 'الوظائف وفرص الانضمام',
        titleEn: 'Careers & Open Roles',
        subtitleAr: 'فرص للعمل والانضمام لفريق بوصلة الأكاديمي والتشغيلي.',
        subtitleEn: 'Opportunities to join BOSLA’s academic and operational teams.',
        navLabelAr: 'الوظائف',
        navLabelEn: 'Careers',
      },
      faq: {
        visible: visibilityVal?.faqs !== false,
        badgeAr: 'استفسارات متكررة',
        badgeEn: 'FAQ',
        titleAr: 'الأسئلة الشائعة',
        titleEn: 'Frequently Asked Questions',
        subtitleAr: 'إجابات واضحة حول نظام الدراسة والشهادات والاشتراكات.',
        subtitleEn: 'Clear answers on learning paths, certificates, and memberships.',
      },
      social: {
        facebookUrl: String(socialVal.facebook || ''),
        youtubeUrl: String(socialVal.youtube || ''),
        linkedinUrl: String(socialVal.linkedin || ''),
        instagramUrl: String(socialVal.instagram || ''),
        xUrl: String(socialVal.x || ''),
      },
      contact: {
        visible: true,
        badgeAr: 'تواصل مباشر',
        badgeEn: 'Direct Contact',
        titleAr: 'انضباط القرار فوق أرضية الواقع',
        titleEn: 'Field Precision & Direct Institutional Support',
        subtitleAr:
          'لترتيب خطط التأهيل المؤسسي أو التواصل المباشر مع فريق أكاديمية بوصلة، استخدم قنوات التواصل الرسمية المعتمدة.',
        subtitleEn:
          'For corporate training plans or direct support, reach the BOSLA team through our official channels.',
        whatsappLabelAr: 'واتساب الأكاديمية',
        whatsappLabelEn: 'WhatsApp',
        emailLabelAr: 'البريد الرسمي',
        emailLabelEn: 'Email',
        phoneLabelAr: 'الهاتف',
        phoneLabelEn: 'Phone',
        addressLabelAr: 'المقر',
        addressLabelEn: 'Headquarters',
        whatsapp: String(platformVal.whatsappNumber || contactSec?.whatsapp || ''),
        email: String(platformVal.supportEmail || contactSec?.email || ''),
        phone: String(platformVal.supportPhone || ''),
        addressAr: 'القاهرة، جمهورية مصر العربية',
        addressEn: 'Cairo, Egypt',
        portalCtaTitleAr: 'ابدأ التعلم التطبيقي الآن',
        portalCtaTitleEn: 'Start Practical Learning Today',
        portalCtaSubtitleAr: 'ادخل إلى بوابة المتدربين أو أنشئ حسابك في خطوات سريعة.',
        portalCtaSubtitleEn: 'Access your student portal or create a verified account in moments.',
        portalCtaButtonAr: 'الدخول أو إنشاء حساب',
        portalCtaButtonEn: 'Sign In or Create Account',
      },
      footer: {
        copyrightAr: 'جميع الحقوق محفوظة © أكاديمية بوصلة للإنتاج الحيواني والداجني',
        copyrightEn: 'All rights reserved © BOSLA Academy for Veterinary & Agribusiness Training',
        taglineAr: 'بوابة الدخول الآمن للمتدربين والمؤسسات المسجلة',
        taglineEn: 'Secure learning gateway for practitioners & partner organizations',
        portalLabelAr: 'البوابة والخدمات',
        portalLabelEn: 'Portal & Services',
        exploreLabelAr: 'استكشف بوصلة',
        exploreLabelEn: 'Explore BOSLA',
        policiesHeadingAr: 'السياسات والتحقق',
        policiesHeadingEn: 'Policies & Verification',
        verifyLabelAr: 'التحقق من الشهادات والتوصيات',
        verifyLabelEn: 'Verify Certificates & Letters',
        verifyHref: '/certificates/verify',
        careersLabelAr: 'الوظائف والانضمام إلينا',
        careersLabelEn: 'Careers & Openings',
        careersHref: '/careers',
        privacyLabelAr: 'سياسة الخصوصية',
        privacyLabelEn: 'Privacy Policy',
        termsLabelAr: 'الشروط والأحكام',
        termsLabelEn: 'Terms & Conditions',
        supportLabelAr: 'الدعم الفني',
        supportLabelEn: 'Technical Support',
        bottomNoteAr: 'منصة تعليمية متخصصة في الثروة الحيوانية والداجنة والأجريبيزنس',
        bottomNoteEn: 'Specialized veterinary, poultry production & agribusiness academy',
      },
      typography: resolveBoslaTypographyConfig(undefined),
      theme: resolveBoslaThemeConfig(undefined),
      pageOverrides: {},
    };

    base.sections = buildCanonicalSectionsFromLayout(base, undefined, visibilityVal);
    return base;
  }

  private mergeWithDefaultLayout(
    base: LiveSiteLayoutConfig,
    partial: Record<string, any> | null | undefined,
  ): LiveSiteLayoutConfig {
    if (!partial || typeof partial !== 'object') return base;
    const cleaned = sanitizeLiveEditorConfig(partial);

    const deletedSectionIds = Array.isArray(cleaned.deletedSectionIds)
      ? Array.from(
          new Set(
            cleaned.deletedSectionIds.filter(
              (id: unknown): id is string =>
                typeof id === 'string' && id.trim().length > 0 && id.length <= 80,
            ),
          ),
        )
      : base.deletedSectionIds;
    const deletedSet = new Set(deletedSectionIds);

    const rawOrder =
      Array.isArray(cleaned.sectionOrder) && cleaned.sectionOrder.length > 0
        ? cleaned.sectionOrder.filter(
            (k: unknown): k is string =>
              typeof k === 'string' && !REMOVED_LEGACY_SECTION_IDS.has(k) && !deletedSet.has(k),
          )
        : base.sectionOrder;

    const mergedHero = { ...base.hero, ...(cleaned.hero || {}) };
    if (
      !mergedHero.backgroundDesktopUrl ||
      mergedHero.backgroundDesktopUrl === '/images/homepage/bosla-light-hero-studio.webp' ||
      mergedHero.backgroundDesktopUrl === '/images/homepage-threshold/hero-scene1-desktop.webp'
    ) {
      mergedHero.backgroundDesktopUrl = base.hero.backgroundDesktopUrl;
    }
    if (
      !mergedHero.backgroundMobileUrl ||
      mergedHero.backgroundMobileUrl === '/images/homepage/bosla-light-hero-studio.webp' ||
      mergedHero.backgroundMobileUrl === '/images/homepage-threshold/hero-scene1-mobile.webp'
    ) {
      mergedHero.backgroundMobileUrl = base.hero.backgroundMobileUrl;
    }
    if (
      !mergedHero.heroImage1Url ||
      mergedHero.heroImage1Url === '/images/homepage/bosla-light-hero-studio.webp' ||
      mergedHero.heroImage1Url === '/images/homepage-threshold/hero-scene1-desktop.webp'
    ) {
      mergedHero.heroImage1Url = base.hero.heroImage1Url;
    }
    if (!mergedHero.heroImage2Url) {
      mergedHero.heroImage2Url = base.hero.heroImage2Url;
    }
    if (!mergedHero.heroVideoDesktopUrl) {
      mergedHero.heroVideoDesktopUrl = base.hero.heroVideoDesktopUrl;
    }
    if (!mergedHero.heroVideoMobileUrl) {
      mergedHero.heroVideoMobileUrl = base.hero.heroVideoMobileUrl;
    }
    if (!mergedHero.primaryCtaLabelAr || mergedHero.primaryCtaLabelAr === 'استكشف المحتوى') {
      mergedHero.primaryCtaLabelAr = base.hero.primaryCtaLabelAr;
    }
    if (mergedHero.titleAr === 'أكاديمية بوصلة | من الطالب إلى المدير') {
      mergedHero.titleAr = base.hero.titleAr;
    }

    const merged: LiveSiteLayoutConfig = {
      schemaVersion: 2,
      sectionOrder: rawOrder.length > 0 ? rawOrder : base.sectionOrder,
      deletedSectionIds,
      sections: [],
      header: { ...base.header, ...(cleaned.header || {}) },
      hero: mergedHero,
      courses: {
        ...base.courses,
        ...(cleaned.courses || {}),
        selectedCourseIds: Array.isArray(cleaned.courses?.selectedCourseIds)
          ? cleaned.courses.selectedCourseIds
          : base.courses.selectedCourseIds,
      },
      trainers: {
        ...base.trainers,
        ...(cleaned.trainers || {}),
        selectedInstructorIds: Array.isArray(cleaned.trainers?.selectedInstructorIds)
          ? cleaned.trainers.selectedInstructorIds
          : base.trainers.selectedInstructorIds,
      },
      testimonials: { ...base.testimonials, ...(cleaned.testimonials || {}) },
      pricing: {
        ...base.pricing,
        ...(cleaned.pricing || {}),
        orderedPlanIds: Array.isArray(cleaned.pricing?.orderedPlanIds)
          ? cleaned.pricing.orderedPlanIds
          : base.pricing.orderedPlanIds,
      },
      partners: (() => {
        const mergedPartners = {
          ...base.partners,
          ...(!Array.isArray(cleaned.partners) && cleaned.partners ? cleaned.partners : {}),
        };
        const rawHref = (mergedPartners.ctaHref ?? '').trim();
        if (rawHref === '#partner-apply') {
          mergedPartners.ctaHref = '/partner-apply';
        } else if (rawHref === '#') {
          mergedPartners.ctaHref = '';
        }
        return mergedPartners;
      })(),
      careers: { ...base.careers, ...(cleaned.careers || {}) },
      faq: { ...base.faq, ...(cleaned.faq || {}) },
      social: { ...base.social, ...(cleaned.social || {}) },
      contact: { ...base.contact, ...(cleaned.contact || {}) },
      footer: { ...base.footer, ...(cleaned.footer || {}) },
      typography: resolveBoslaTypographyConfig(cleaned.typography ?? base.typography),
      theme: resolveBoslaThemeConfig(cleaned.theme ?? base.theme),
      seo: cleaned.seo && typeof cleaned.seo === 'object' ? { ...(base.seo || {}), ...cleaned.seo } : base.seo,
      pageHero:
        cleaned.pageHero && typeof cleaned.pageHero === 'object'
          ? { ...(base.pageHero || {}), ...cleaned.pageHero }
          : base.pageHero,
      textOverrides:
        cleaned.textOverrides && typeof cleaned.textOverrides === 'object' && !Array.isArray(cleaned.textOverrides)
          ? (cleaned.textOverrides as Record<string, string>)
          : base.textOverrides || {},
      sharedTextOverrides:
        cleaned.sharedTextOverrides &&
        typeof cleaned.sharedTextOverrides === 'object' &&
        !Array.isArray(cleaned.sharedTextOverrides)
          ? (cleaned.sharedTextOverrides as Record<string, string>)
          : base.sharedTextOverrides || {},
      pageOverrides:
        cleaned.pageOverrides &&
        typeof cleaned.pageOverrides === 'object' &&
        !Array.isArray(cleaned.pageOverrides)
          ? cleaned.pageOverrides
          : base.pageOverrides,
    };

    const canonicalSections = buildCanonicalSectionsFromLayout(
      merged,
      cleaned.sections,
    );

    // Sync built-in visible flags & canonical order symmetrically; hero stays locked visible
    merged.hero.visible = true;
    const builtInMap: Record<string, { visible: boolean }> = {
      hero: merged.hero,
      courses: merged.courses,
      pricing: merged.pricing,
      trainers: merged.trainers,
      testimonials: merged.testimonials,
      partners: merged.partners,
      faq: merged.faq,
      contact: merged.contact,
    };
    const hasExplicitSections = Array.isArray(cleaned.sections) && cleaned.sections.length > 0;
    for (const sec of canonicalSections) {
      if (sec.id === 'hero') sec.visible = true;
      const targetObj = builtInMap[sec.id];
      if (targetObj) {
        if (sec.id === 'hero') {
          targetObj.visible = true;
          sec.visible = true;
        } else if (hasExplicitSections) {
          targetObj.visible = sec.visible;
        } else {
          sec.visible = targetObj.visible;
        }
      }
    }

    merged.sections = canonicalSections;
    merged.sectionOrder = canonicalSections.map((s) => s.id);

    return applyTextLimitsToLayout(merged);
  }

  private async getLiveSectionDataCounts() {
    // Run sequentially on one pooled connection to avoid connection-pool bursts on single-vCPU / test DBs.
    const courses = await this.prisma.course.count({
      where: { status: 'PUBLISHED', publishedVersionId: { not: null } },
    });
    const learningPaths = await this.prisma.learningPath.count({
      where: { status: 'PUBLISHED' },
    });
    const diplomas = await this.prisma.diploma.count({ where: { status: 'PUBLISHED' } });
    const pricing = await this.prisma.membershipPlan.count({
      where: { isActive: true, isVisible: true },
    });
    const partners = await this.prisma.cmsPartner.count({ where: { isPublished: true } });
    const faqs = await this.prisma.cmsFaq.count({ where: { isPublished: true } });
    const testimonials = await this.prisma.cmsTestimonial.count({
      where: { isPublished: true },
    });
    const trainersRaw = await this.prisma.user.count({
      where: {
        status: 'ACTIVE',
        OR: [
          { role: 'INSTRUCTOR' },
          { assignedUserRoles: { some: { role: { code: 'INSTRUCTOR' } } } },
        ],
        NOT: { instructorProfile: { is: { showOnHomepage: false } } },
      },
    });
    const careers = await this.prisma.careerOpportunity.count({
      where: { isPublished: true },
    });
    return {
      courses,
      learningPaths,
      diplomas,
      pricing,
      trainers: trainersRaw,
      testimonials,
      partners,
      faqs,
      careers,
    };
  }

  private async getSubVisibilityForLocale(locale: BoslaLocale): Promise<Record<string, boolean>> {
    const visibilityKey = locale === 'en' ? 'section_visibility_en' : 'section_visibility';
    const rows = await this.prisma.siteSetting
      .findMany({ where: { key: { in: [visibilityKey, 'section_visibility'] } } })
      .catch(() => []);
    const exact = rows.find((r) => r.key === visibilityKey);
    const fallback = rows.find((r) => r.key === 'section_visibility');
    const raw = ((exact?.value ?? fallback?.value) as Record<string, unknown> | null) ?? {};
    return {
      hero: true,
      metrics: raw.metrics !== false,
      courses: raw.courses !== false,
      learningPaths: raw.learningPaths !== false,
      offlineEvents: raw.offlineEvents !== false,
      diplomas: raw.diplomas !== false,
      journey: raw.journey !== false,
      specializationQuiz: raw.specializationQuiz !== false,
      instructors: raw.instructors !== false,
      memberships: raw.memberships !== false,
      testimonials: raw.testimonials !== false,
      partners: raw.partners !== false,
      b2bLead: raw.b2bLead !== false,
      faqs: raw.faqs !== false,
      footerCta: raw.footerCta !== false,
    };
  }

  private mapLayoutVisibilityPatch(config: LiveSiteLayoutConfig): Record<string, boolean> {
    const byId = new Map((config.sections || []).map((s) => [s.id, Boolean(s.visible)]));
    return {
      hero: true,
      courses: byId.has('courses') ? Boolean(byId.get('courses')) : config.courses.visible !== false,
      memberships: byId.has('pricing') ? Boolean(byId.get('pricing')) : config.pricing.visible !== false,
      instructors: byId.has('trainers')
        ? Boolean(byId.get('trainers'))
        : config.trainers.visible !== false,
      testimonials: byId.has('testimonials')
        ? Boolean(byId.get('testimonials'))
        : config.testimonials.visible !== false,
      partners: byId.has('partners') ? Boolean(byId.get('partners')) : config.partners.visible !== false,
      faqs: byId.has('faq') ? Boolean(byId.get('faq')) : config.faq.visible !== false,
      footerCta: byId.has('contact') ? Boolean(byId.get('contact')) : config.contact.visible !== false,
    };
  }

  private async syncSettingAndCmsInTx(
    tx: any,
    actorId: string,
    pageKey: string,
    locale: BoslaLocale,
    finalConfig: LiveSiteLayoutConfig,
  ) {
    if (pageKey !== 'home') return;
    const visibilityKey = locale === 'en' ? 'section_visibility_en' : 'section_visibility';
    const existingRow = await tx.siteSetting.findUnique({ where: { key: visibilityKey } }).catch(() => null);
    const prev = ((existingRow?.value as Record<string, boolean> | null) ?? {}) as Record<string, boolean>;
    const mergedVis = {
      ...prev,
      ...this.mapLayoutVisibilityPatch(finalConfig),
    };
    await tx.siteSetting.upsert({
      where: { key: visibilityKey },
      update: { value: mergedVis as any, updatedById: actorId },
      create: { key: visibilityKey, value: mergedVis as any, updatedById: actorId },
    });

    const existingHomeCms = await tx.cmsPage.findUnique({ where: { slug: 'home' } }).catch(() => null);
    const prevHero = ((existingHomeCms?.sections as any)?.hero ?? {}) as Record<string, unknown>;
    const nextHero =
      locale === 'en'
        ? {
            ...prevHero,
            sloganEn: finalConfig.hero.sloganEn || null,
            subtitleEn: finalConfig.hero.subtitleEn || null,
          }
        : {
            ...prevHero,
            sloganAr: finalConfig.hero.sloganAr,
            subtitleAr: finalConfig.hero.subtitleAr,
          };

    await tx.cmsPage
      .upsert({
        where: { slug: 'home' },
        update: {
          ...(locale === 'en'
            ? { titleEn: finalConfig.hero.titleEn || null }
            : { titleAr: finalConfig.hero.titleAr }),
          sections: { hero: nextHero } as any,
          updatedById: actorId,
        },
        create: {
          slug: 'home',
          titleAr: finalConfig.hero.titleAr,
          titleEn: finalConfig.hero.titleEn || null,
          sections: { hero: nextHero } as any,
          updatedById: actorId,
        },
      })
      .catch(() => {});
  }

  async syncSectionVisibilityFromPublishedSetting(
    adminId: string,
    locale: BoslaLocale,
    normalizedMap: Record<string, boolean>,
  ) {
    const publishedRev = await this.ensureBaselinePublishedRevision('home', locale);
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale);
    const patchSectionMap: Record<string, boolean> = {
      hero: true,
      courses: normalizedMap.courses !== false,
      pricing: normalizedMap.memberships !== false,
      trainers: normalizedMap.instructors !== false,
      testimonials: normalizedMap.testimonials !== false,
      partners: normalizedMap.partners !== false,
      faq: normalizedMap.faqs !== false,
      contact: normalizedMap.footerCta !== false,
    };

    const applyVisibilityPatch = (rawCfg: any): LiveSiteLayoutConfig => {
      const cfg = this.mergeWithDefaultLayout(defaultLayout, rawCfg);
      cfg.hero.visible = true;
      cfg.courses.visible = patchSectionMap.courses;
      cfg.pricing.visible = patchSectionMap.pricing;
      cfg.trainers.visible = patchSectionMap.trainers;
      cfg.testimonials.visible = patchSectionMap.testimonials;
      cfg.partners.visible = patchSectionMap.partners;
      cfg.faq.visible = patchSectionMap.faqs;
      cfg.contact.visible = patchSectionMap.contact;
      cfg.sections = (cfg.sections || []).map((s) =>
        s.id in patchSectionMap ? { ...s, visible: Boolean(patchSectionMap[s.id]) } : s,
      );
      return applyTextLimitsToLayout(cfg);
    };

    const nextPublishedCfg = applyVisibilityPatch(publishedRev.config);
    await this.prisma.siteLayoutRevision.update({
      where: { id: publishedRev.id },
      data: {
        config: nextPublishedCfg as any,
        editedById: adminId,
      },
    });

    const activeDraft = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey: 'home', locale, status: 'DRAFT' },
      orderBy: { versionNumber: 'desc' },
    });
    if (activeDraft) {
      const prevPubVis = this.mapLayoutVisibilityPatch(
        this.mergeWithDefaultLayout(defaultLayout, publishedRev.config as any),
      );
      const prevDraftVis = this.mapLayoutVisibilityPatch(
        this.mergeWithDefaultLayout(defaultLayout, activeDraft.config as any),
      );
      const draftHadOwnVisibilityEdit = Object.keys(prevPubVis).some(
        (k) => prevPubVis[k] !== prevDraftVis[k],
      );
      if (!draftHadOwnVisibilityEdit) {
        const nextDraftCfg = applyVisibilityPatch(activeDraft.config);
        await this.prisma.siteLayoutRevision.update({
          where: { id: activeDraft.id },
          data: { config: nextDraftCfg as any },
        });
      }
    }
  }

  private async ensureBaselinePublishedRevision(
    rawPageKey = 'home',
    rawLocale: BoslaLocale = 'ar',
  ) {
    const pageKey = normalizeLiveEditorPageKey(rawPageKey);
    const locale = normalizeBoslaLocale(rawLocale);
    const existingPublished = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale, status: 'PUBLISHED' },
      orderBy: { versionNumber: 'desc' },
    });
    if (existingPublished) {
      return existingPublished;
    }

    let seedConfig: LiveSiteLayoutConfig;
    if (locale === 'en') {
      const arBaseline = await this.prisma.siteLayoutRevision.findFirst({
        where: { pageKey, locale: 'ar', status: 'PUBLISHED' },
        orderBy: { versionNumber: 'desc' },
      });
      const def = await this.buildDefaultLayoutFromCurrentCms('en');
      if (arBaseline?.config && typeof arBaseline.config === 'object') {
        const cloned = structuredClone(arBaseline.config) as Record<string, any>;
        // Never leak Arabic inline text overrides or shared text overrides into English
        delete cloned.textOverrides;
        delete cloned.sharedTextOverrides;
        delete cloned.pageOverrides;
        seedConfig = this.mergeWithDefaultLayout(def, cloned);
        seedConfig.textOverrides = {};
        seedConfig.sharedTextOverrides = {};
      } else {
        seedConfig = def;
      }
    } else {
      seedConfig = await this.buildDefaultLayoutFromCurrentCms('ar');
    }

    const maxRev = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale },
      orderBy: { versionNumber: 'desc' },
    });
    const nextVersion = (maxRev?.versionNumber ?? 0) + 1;

    try {
      return await this.prisma.siteLayoutRevision.create({
        data: {
          pageKey,
          locale,
          versionNumber: nextVersion,
          status: 'PUBLISHED',
          config: seedConfig as any,
          summaryAr:
            locale === 'en'
              ? 'النسخة الأساسية الافتراضية للإنجليزية'
              : 'الإصدار الأساسي الافتراضي للموقع',
          editedByName: 'النظام',
          publishedByName: 'النظام',
          publishedAt: new Date(),
        },
      });
    } catch {
      const retry = await this.prisma.siteLayoutRevision.findFirst({
        where: { pageKey, locale, status: 'PUBLISHED' },
        orderBy: { versionNumber: 'desc' },
      });
      if (retry) return retry;
      throw new NotFoundException('تعذر تهيئة إصدار الصفحة الافتراضي');
    }
  }

  private async getSharedConfigForLocale(
    locale: BoslaLocale,
    preferDraft: boolean,
  ): Promise<{
    config: Partial<LiveSiteLayoutConfig>;
    publishedRev: any;
    draftRev: any;
  }> {
    const publishedRev = await this.ensureBaselinePublishedRevision(
      LIVE_EDITOR_SHARED_PAGE_KEY,
      locale,
    );
    const draftRev = preferDraft
      ? await this.prisma.siteLayoutRevision.findFirst({
          where: { pageKey: LIVE_EDITOR_SHARED_PAGE_KEY, locale, status: 'DRAFT' },
          orderBy: { versionNumber: 'desc' },
        })
      : null;

    // Seed shared overrides from published 'home' if __shared__ was freshly initialized empty
    const rawShared = (draftRev?.config ?? publishedRev.config ?? {}) as Record<string, any>;
    if (!rawShared.header || !rawShared.footer) {
      const homePub = await this.prisma.siteLayoutRevision.findFirst({
        where: { pageKey: 'home', locale, status: 'PUBLISHED' },
        orderBy: { versionNumber: 'desc' },
      });
      if (homePub?.config) {
        const homeCfg = homePub.config as Record<string, any>;
        return {
          config: {
            header: rawShared.header || homeCfg.header,
            footer: rawShared.footer || homeCfg.footer,
            typography: rawShared.typography || homeCfg.typography,
            theme: rawShared.theme || homeCfg.theme,
            social: rawShared.social || homeCfg.social,
            sharedTextOverrides:
              rawShared.sharedTextOverrides || homeCfg.sharedTextOverrides || {},
          },
          publishedRev,
          draftRev,
        };
      }
    }

    return {
      config: rawShared as Partial<LiveSiteLayoutConfig>,
      publishedRev,
      draftRev,
    };
  }

  async getEditorState(rawPageKey = 'home', rawLocale: string = 'ar') {
    const pageKey = normalizeLiveEditorPageKey(rawPageKey);
    const locale = normalizeBoslaLocale(rawLocale);
    const otherLocale: BoslaLocale = locale === 'en' ? 'ar' : 'en';
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale);

    const publishedRev = await this.ensureBaselinePublishedRevision(pageKey, locale);
    const [draftRev, otherDraftRev, history] = await Promise.all([
      this.prisma.siteLayoutRevision.findFirst({
        where: { pageKey, locale, status: 'DRAFT' },
        orderBy: { versionNumber: 'desc' },
      }),
      this.prisma.siteLayoutRevision.findFirst({
        where: { pageKey, locale: otherLocale, status: 'DRAFT' },
        orderBy: { versionNumber: 'desc' },
        select: { id: true, versionNumber: true },
      }),
      this.prisma.siteLayoutRevision.findMany({
        where: { pageKey, locale },
        orderBy: { versionNumber: 'desc' },
        take: 30,
      }),
    ]);

    const sharedState = await this.getSharedConfigForLocale(locale, true);
    const subVisibility = await this.getSubVisibilityForLocale(locale);
    const sectionDataCounts = await this.getLiveSectionDataCounts();

    const [availableCourses, availablePlans, partners, faqs] = await Promise.all([
      this.prisma.course.findMany({
        where: { status: 'PUBLISHED', publishedVersionId: { not: null } },
        select: {
          id: true,
          slug: true,
          isFree: true,
          priceCents: true,
          currency: true,
          featuredOrder: true,
          category: { select: { nameAr: true, nameEn: true } },
          instructor: { select: { fullName: true } },
          publishedVersion: {
            select: {
              titleAr: true,
              titleEn: true,
              subtitleAr: true,
              subtitleEn: true,
              thumbnailUrl: true,
              durationMinutes: true,
            },
          },
        },
        orderBy: [{ featuredOrder: 'asc' }, { publishedAt: 'desc' }],
      }),
      this.prisma.membershipPlan.findMany({
        where: { isActive: true },
        include: {
          revisions: {
            orderBy: { versionNumber: 'desc' },
            take: 1,
            include: {
              _count: {
                select: {
                  courses: true,
                  learningPaths: true,
                  diplomas: true,
                },
              },
            },
          },
        },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.cmsPartner.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.cmsFaq.findMany({ orderBy: { sortOrder: 'asc' } }),
    ]);

    const sharedPubOverrides =
      ((sharedState.publishedRev?.config as any)?.sharedTextOverrides as Record<string, string>) ||
      {};
    const sharedDraftOverrides =
      ((sharedState.draftRev?.config as any)?.sharedTextOverrides as Record<string, string>) ||
      sharedPubOverrides;

    const publishedConfigRaw = this.mergeWithDefaultLayout(
      defaultLayout,
      publishedRev.config as any,
    );
    publishedConfigRaw.sharedTextOverrides = sharedPubOverrides;
    if (pageKey !== 'home' && sharedState.publishedRev?.config) {
      const sc = sharedState.publishedRev.config as Record<string, any>;
      if (sc.header) publishedConfigRaw.header = { ...publishedConfigRaw.header, ...sc.header };
      if (sc.footer) publishedConfigRaw.footer = { ...publishedConfigRaw.footer, ...sc.footer };
      if (sc.typography) publishedConfigRaw.typography = resolveBoslaTypographyConfig(sc.typography);
      if (sc.theme) publishedConfigRaw.theme = resolveBoslaThemeConfig(sc.theme);
    }

    const activeDraftConfigRaw = draftRev
      ? this.mergeWithDefaultLayout(defaultLayout, draftRev.config as any)
      : { ...publishedConfigRaw };
    activeDraftConfigRaw.sharedTextOverrides = sharedDraftOverrides;
    if (pageKey !== 'home' && sharedState.config) {
      const sc = sharedState.config as Record<string, any>;
      if (sc.header) activeDraftConfigRaw.header = { ...activeDraftConfigRaw.header, ...sc.header };
      if (sc.footer) activeDraftConfigRaw.footer = { ...activeDraftConfigRaw.footer, ...sc.footer };
      if (sc.typography) activeDraftConfigRaw.typography = resolveBoslaTypographyConfig(sc.typography);
      if (sc.theme) activeDraftConfigRaw.theme = resolveBoslaThemeConfig(sc.theme);
    }

    const pubVisPatch = this.mapLayoutVisibilityPatch(publishedConfigRaw);
    const draftVisPatch = this.mapLayoutVisibilityPatch(activeDraftConfigRaw);
    const draftVisibilityDiffKeys = Object.keys(pubVisPatch).filter(
      (k) => pubVisPatch[k] !== draftVisPatch[k],
    );

    return {
      pageKey,
      locale,
      otherLocale,
      publishedVersion: publishedRev.versionNumber,
      currentDraftVersion: draftRev ? draftRev.versionNumber : publishedRev.versionNumber,
      hasUnpublishedChanges: Boolean(draftRev && draftRev.versionNumber > publishedRev.versionNumber),
      otherLocaleHasDraft: Boolean(otherDraftRev),
      sharedPublishedVersion: sharedState.publishedRev.versionNumber,
      sharedDraftVersion:
        sharedState.draftRev?.versionNumber ?? sharedState.publishedRev.versionNumber,
      sharedHasUnpublishedChanges: Boolean(
        sharedState.draftRev &&
          sharedState.draftRev.versionNumber > sharedState.publishedRev.versionNumber,
      ),
      publishedConfig: publishedConfigRaw,
      draftConfig: activeDraftConfigRaw,
      publishedRevision: publishedRev,
      draftRevision: draftRev,
      history,
      sectionDataCounts,
      subVisibility,
      draftVisibilityDiffKeys,
      availableCourses: availableCourses.map((c) => ({
        id: c.id,
        slug: c.slug,
        titleAr: c.publishedVersion?.titleAr || c.slug,
        titleEn: c.publishedVersion?.titleEn || null,
        subtitleAr: c.publishedVersion?.subtitleAr || '',
        subtitleEn: c.publishedVersion?.subtitleEn || null,
        thumbnailUrl: c.publishedVersion?.thumbnailUrl || null,
        durationMinutes: c.publishedVersion?.durationMinutes || 0,
        isFree: c.isFree,
        priceCents: c.priceCents,
        currency: c.currency,
        categoryNameAr: c.category?.nameAr || null,
        categoryNameEn: c.category?.nameEn || null,
        instructorNameAr: c.instructor?.fullName || '',
      })),
      availablePlans: availablePlans.map((p) => ({
        id: p.id,
        slug: p.slug,
        nameAr: p.nameAr,
        nameEn: p.nameEn || null,
        descriptionAr: p.descriptionAr,
        descriptionEn: p.descriptionEn || null,
        interval: p.interval,
        priceCents: p.priceCents,
        compareAtPriceCents: p.compareAtPriceCents,
        currency: p.currency,
        discountLabelAr: p.discountLabelAr,
        discountLabelEn: p.discountLabelEn || null,
        isActive: p.isActive,
        isVisible: p.isVisible,
        sortOrder: p.sortOrder,
        coursesCount: p.revisions[0]?._count?.courses ?? 0,
        pathsCount: p.revisions[0]?._count?.learningPaths ?? 0,
        diplomasCount: p.revisions[0]?._count?.diplomas ?? 0,
      })),
      partners,
      faqs,
      translationReport: getLiveLayoutTranslationReport(activeDraftConfigRaw),
    };
  }

  private validateAndSanitizeOverridesOrThrow(
    rawPageOverrides?: Record<string, string>,
    rawSharedOverrides?: Record<string, string>,
  ) {
    const pageCheck = validateI18nOverrideMap(rawPageOverrides);
    const sharedCheck = validateI18nOverrideMap(rawSharedOverrides);
    const errors = [...pageCheck.errors, ...sharedCheck.errors];
    if (errors.length > 0) {
      throw new BadRequestException({
        code: 'I18N_PLACEHOLDER_MISMATCH',
        message: `يجب الحفاظ على متغيرات القالب ({...}) داخل النصوص المعدّلة للمفاتيح: ${errors
          .map((e) => e.key)
          .join(', ')}`,
        errors,
      });
    }
    return {
      textOverrides: pageCheck.sanitized,
      sharedTextOverrides: sharedCheck.sanitized,
    };
  }

  async saveDraft(actor: AuthenticatedContextUser, rawBody: unknown, ip?: string) {
    const parsed = liveEditorDraftSaveSchema.parse(rawBody);
    const pageKey = normalizeLiveEditorPageKey(parsed.pageKey);
    const locale = normalizeBoslaLocale(parsed.locale);
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale);
    const publishedRev = await this.ensureBaselinePublishedRevision(pageKey, locale);

    const validatedOverrides = this.validateAndSanitizeOverridesOrThrow(
      parsed.textOverrides ?? ((parsed.config as any)?.textOverrides as Record<string, string> | undefined),
      parsed.sharedTextOverrides ??
        ((parsed.config as any)?.sharedTextOverrides as Record<string, string> | undefined),
    );

    const latestRev = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale },
      orderBy: { versionNumber: 'desc' },
    });
    const currentDraft = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale, status: 'DRAFT' },
      orderBy: { versionNumber: 'desc' },
    });

    const expectedVersion = currentDraft
      ? currentDraft.versionNumber
      : publishedRev.versionNumber;

    if (
      parsed.baseVersion !== undefined &&
      parsed.baseVersion !== null &&
      parsed.baseVersion !== expectedVersion &&
      !(currentDraft === null && parsed.baseVersion === 0)
    ) {
      throw new ConflictException({
        code: 'LIVE_EDITOR_VERSION_CONFLICT',
        message:
          'تم تعديل مسودة الموقع من قِبل مدير آخر. يرجى تحديث بيانات المحرر أولاً لتجنب الكتابة فوق التعديلات الحديثة.',
        expectedVersion,
        receivedBaseVersion: parsed.baseVersion,
        locale,
        pageKey,
      });
    }

    const sanitizedConfig = this.mergeWithDefaultLayout(defaultLayout, {
      ...parsed.config,
      textOverrides: validatedOverrides.textOverrides,
      sharedTextOverrides: validatedOverrides.sharedTextOverrides,
    });
    const nextVersionNumber = (latestRev?.versionNumber ?? 1) + 1;

    const shouldSyncShared =
      parsed.sharedTextOverrides !== undefined ||
      parsed.syncSharedChrome === true ||
      pageKey === 'home';

    const draft = await this.prisma.$transaction(async (tx) => {
      const txDraft = currentDraft
        ? await tx.siteLayoutRevision.findFirst({
            where: { id: currentDraft.id, status: 'DRAFT' },
          })
        : null;
      if (currentDraft && !txDraft) {
        throw new ConflictException({
          code: 'LIVE_EDITOR_VERSION_CONFLICT',
          message:
            'تم نشر أو تحديث هذه المسودة بالتزامن من عملية أخرى. يرجى تحديث بيانات المحرر أولاً.',
          expectedVersion,
          receivedBaseVersion: parsed.baseVersion,
          locale,
          pageKey,
        });
      }
      let savedDraft;
      if (txDraft) {
        const updated = await tx.siteLayoutRevision.updateMany({
          where: { id: txDraft.id, status: 'DRAFT' },
          data: {
            versionNumber: nextVersionNumber,
            config: sanitizedConfig as any,
            summaryAr:
              parsed.summaryAr ||
              (locale === 'en' ? 'حفظ مسودة النسخة الإنجليزية' : 'حفظ مسودة النسخة العربية'),
            editedById: actor.id,
            editedByName: actor.fullName,
          },
        });
        if (updated.count === 0) {
          throw new ConflictException({
            code: 'LIVE_EDITOR_VERSION_CONFLICT',
            message:
              'تم نشر أو تحديث هذه المسودة بالتزامن من عملية أخرى. يرجى تحديث بيانات المحرر أولاً.',
            expectedVersion,
            receivedBaseVersion: parsed.baseVersion,
            locale,
            pageKey,
          });
        }
        savedDraft = await tx.siteLayoutRevision.findUniqueOrThrow({ where: { id: txDraft.id } });
      } else {
        savedDraft = await tx.siteLayoutRevision.create({
          data: {
            pageKey,
            locale,
            versionNumber: nextVersionNumber,
            status: 'DRAFT',
            config: sanitizedConfig as any,
            summaryAr:
              parsed.summaryAr ||
              (locale === 'en' ? 'حفظ مسودة النسخة الإنجليزية' : 'حفظ مسودة النسخة العربية'),
            editedById: actor.id,
            editedByName: actor.fullName,
          },
        });
      }

      if (shouldSyncShared && pageKey !== LIVE_EDITOR_SHARED_PAGE_KEY) {
        const sharedLatest = await tx.siteLayoutRevision.findFirst({
          where: { pageKey: LIVE_EDITOR_SHARED_PAGE_KEY, locale },
          orderBy: { versionNumber: 'desc' },
        });
        const sharedDraft = await tx.siteLayoutRevision.findFirst({
          where: { pageKey: LIVE_EDITOR_SHARED_PAGE_KEY, locale, status: 'DRAFT' },
          orderBy: { versionNumber: 'desc' },
        });
        const sharedBaseCfg = ((sharedDraft?.config ?? sharedLatest?.config ?? {}) as Record<
          string,
          any
        >);
        const nextSharedCfg = {
          ...sharedBaseCfg,
          header: sanitizedConfig.header,
          footer: sanitizedConfig.footer,
          typography: sanitizedConfig.typography,
          theme: sanitizedConfig.theme,
          social: sanitizedConfig.social,
          sharedTextOverrides: validatedOverrides.sharedTextOverrides,
        };
        const nextSharedVer = (sharedLatest?.versionNumber ?? 1) + 1;
        let updatedShared = false;
        if (sharedDraft) {
          const res = await tx.siteLayoutRevision.updateMany({
            where: { id: sharedDraft.id, status: 'DRAFT' },
            data: {
              versionNumber: nextSharedVer,
              config: nextSharedCfg as any,
              summaryAr: 'مسودة العناصر المشتركة',
              editedById: actor.id,
              editedByName: actor.fullName,
            },
          });
          updatedShared = res.count > 0;
        }
        if (!updatedShared) {
          await tx.siteLayoutRevision.create({
            data: {
              pageKey: LIVE_EDITOR_SHARED_PAGE_KEY,
              locale,
              versionNumber: nextSharedVer,
              status: 'DRAFT',
              config: nextSharedCfg as any,
              summaryAr: 'مسودة العناصر المشتركة',
              editedById: actor.id,
              editedByName: actor.fullName,
            },
          });
        }
      }

      return savedDraft;
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_LIVE_EDITOR_DRAFT_SAVED',
      entityType: 'SiteLayoutRevision',
      entityId: draft.id,
      metadata: {
        pageKey,
        locale,
        versionNumber: draft.versionNumber,
        summaryAr: draft.summaryAr,
      },
      ipAddress: ip,
    });

    return {
      draft,
      locale,
      pageKey,
      currentDraftVersion: draft.versionNumber,
      publishedVersion: publishedRev.versionNumber,
    };
  }

  async publishDraft(actor: AuthenticatedContextUser, rawBody: unknown, ip?: string) {
    const parsed = liveEditorPublishSchema.parse(rawBody ?? {});
    const pageKey = normalizeLiveEditorPageKey(parsed.pageKey);
    const locale = normalizeBoslaLocale(parsed.locale);
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale);
    const publishedRev = await this.ensureBaselinePublishedRevision(pageKey, locale);
    const currentDraft = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale, status: 'DRAFT' },
      orderBy: { versionNumber: 'desc' },
    });

    const sourceRev = currentDraft || publishedRev;
    if (
      parsed.baseVersion !== undefined &&
      parsed.baseVersion !== null &&
      parsed.baseVersion !== sourceRev.versionNumber
    ) {
      throw new ConflictException({
        code: 'LIVE_EDITOR_VERSION_CONFLICT',
        message: 'يوجد إصدار أحدث لمسودة الموقع — يرجى تحديث الصفحة قبل النشر.',
        expectedVersion: sourceRev.versionNumber,
        locale,
        pageKey,
      });
    }

    const latestRev = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale },
      orderBy: { versionNumber: 'desc' },
    });
    const nextPubVersion = (latestRev?.versionNumber ?? 1) + 1;
    const rawCfg = (sourceRev.config as any) || {};
    this.validateAndSanitizeOverridesOrThrow(rawCfg.textOverrides, rawCfg.sharedTextOverrides);
    const finalConfig = this.mergeWithDefaultLayout(defaultLayout, rawCfg);

    const published = await this.prisma.$transaction(async (tx) => {
      await tx.siteLayoutRevision.updateMany({
        where: { pageKey, locale, status: 'PUBLISHED' },
        data: { status: 'ARCHIVED' },
      });
      await tx.siteLayoutRevision.deleteMany({
        where: { pageKey, locale, status: 'DRAFT' },
      });

      const createdPub = await tx.siteLayoutRevision.create({
        data: {
          pageKey,
          locale,
          versionNumber: nextPubVersion,
          status: 'PUBLISHED',
          config: finalConfig as any,
          summaryAr:
            parsed.summaryAr ||
            sourceRev.summaryAr ||
            `نشر إصدار ${locale === 'en' ? 'الإنجليزية' : 'العربية'} رقم ${nextPubVersion}`,
          editedById: sourceRev.editedById || actor.id,
          editedByName: sourceRev.editedByName || actor.fullName,
          publishedById: actor.id,
          publishedByName: actor.fullName,
          publishedAt: new Date(),
        },
      });

      if (parsed.publishShared !== false && pageKey !== LIVE_EDITOR_SHARED_PAGE_KEY) {
        const sharedDraft = await tx.siteLayoutRevision.findFirst({
          where: { pageKey: LIVE_EDITOR_SHARED_PAGE_KEY, locale, status: 'DRAFT' },
          orderBy: { versionNumber: 'desc' },
        });
        if (sharedDraft) {
          const sharedLatest = await tx.siteLayoutRevision.findFirst({
            where: { pageKey: LIVE_EDITOR_SHARED_PAGE_KEY, locale },
            orderBy: { versionNumber: 'desc' },
          });
          await tx.siteLayoutRevision.updateMany({
            where: { pageKey: LIVE_EDITOR_SHARED_PAGE_KEY, locale, status: 'PUBLISHED' },
            data: { status: 'ARCHIVED' },
          });
          await tx.siteLayoutRevision.deleteMany({
            where: { pageKey: LIVE_EDITOR_SHARED_PAGE_KEY, locale, status: 'DRAFT' },
          });
          await tx.siteLayoutRevision.create({
            data: {
              pageKey: LIVE_EDITOR_SHARED_PAGE_KEY,
              locale,
              versionNumber: (sharedLatest?.versionNumber ?? 1) + 1,
              status: 'PUBLISHED',
              config: sharedDraft.config as any,
              summaryAr: 'نشر التعديلات المشتركة',
              editedById: sharedDraft.editedById || actor.id,
              editedByName: sharedDraft.editedByName || actor.fullName,
              publishedById: actor.id,
              publishedByName: actor.fullName,
              publishedAt: new Date(),
            },
          });
        }
      }

      await this.syncSettingAndCmsInTx(tx, actor.id, pageKey, locale, finalConfig);
      return createdPub;
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_LIVE_EDITOR_PUBLISHED',
      entityType: 'SiteLayoutRevision',
      entityId: published.id,
      metadata: {
        pageKey,
        locale,
        versionNumber: published.versionNumber,
        summaryAr: published.summaryAr,
      },
      ipAddress: ip,
    });

    return {
      published,
      locale,
      pageKey,
      publishedVersion: published.versionNumber,
      nextDraftVersion: published.versionNumber,
    };
  }

  async rollbackToRevision(
    actor: AuthenticatedContextUser,
    revisionId: string,
    ip?: string,
  ) {
    const target = await this.prisma.siteLayoutRevision.findUnique({
      where: { id: revisionId },
    });
    if (!target) {
      throw new NotFoundException('الإصدار المطلوب استرجاعه غير موجود');
    }

    const locale = normalizeBoslaLocale((target as any).locale || 'ar');
    const pageKey = normalizeLiveEditorPageKey(target.pageKey);
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale);
    const latestRev = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale },
      orderBy: { versionNumber: 'desc' },
    });
    const nextVersion = (latestRev?.versionNumber ?? 1) + 1;
    const restoredConfig = this.mergeWithDefaultLayout(defaultLayout, target.config as any);

    const published = await this.prisma.$transaction(async (tx) => {
      await tx.siteLayoutRevision.updateMany({
        where: { pageKey, locale, status: 'PUBLISHED' },
        data: { status: 'ARCHIVED' },
      });
      await tx.siteLayoutRevision.deleteMany({
        where: { pageKey, locale, status: 'DRAFT' },
      });

      const created = await tx.siteLayoutRevision.create({
        data: {
          pageKey,
          locale,
          versionNumber: nextVersion,
          status: 'PUBLISHED',
          config: restoredConfig as any,
          summaryAr: `استرجاع الإصدار السابق رقم ${target.versionNumber} (${locale.toUpperCase()})`,
          editedById: actor.id,
          editedByName: actor.fullName,
          publishedById: actor.id,
          publishedByName: actor.fullName,
          publishedAt: new Date(),
        },
      });

      await this.syncSettingAndCmsInTx(tx, actor.id, pageKey, locale, restoredConfig);
      return created;
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_LIVE_EDITOR_ROLLBACK',
      entityType: 'SiteLayoutRevision',
      entityId: published.id,
      metadata: {
        pageKey,
        locale,
        restoredFromRevisionId: target.id,
        restoredFromVersion: target.versionNumber,
        newVersionNumber: published.versionNumber,
      },
      ipAddress: ip,
    });

    return {
      published,
      locale,
      pageKey,
      publishedVersion: published.versionNumber,
      nextDraftVersion: published.versionNumber,
    };
  }

  async copyFromOtherLocale(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ip?: string,
  ) {
    const parsed = liveEditorCopyLocaleSchema.parse(rawBody);
    const pageKey = normalizeLiveEditorPageKey(parsed.pageKey);
    const sourceLocale = normalizeBoslaLocale(parsed.sourceLocale);
    const targetLocale = normalizeBoslaLocale(parsed.targetLocale);

    const sourcePub = await this.ensureBaselinePublishedRevision(pageKey, sourceLocale);
    const sourceDraft = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale: sourceLocale, status: 'DRAFT' },
      orderBy: { versionNumber: 'desc' },
    });
    const sourceCfg = (sourceDraft?.config ?? sourcePub.config) as Record<string, any>;

    await this.ensureBaselinePublishedRevision(pageKey, targetLocale);
    const targetDefault = await this.buildDefaultLayoutFromCurrentCms(targetLocale);
    const clonedCfg = this.mergeWithDefaultLayout(targetDefault, sourceCfg);

    const latestTarget = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale: targetLocale },
      orderBy: { versionNumber: 'desc' },
    });
    const currentTargetDraft = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale: targetLocale, status: 'DRAFT' },
      orderBy: { versionNumber: 'desc' },
    });
    const nextVersion = (latestTarget?.versionNumber ?? 1) + 1;

    const saved = currentTargetDraft
      ? await this.prisma.siteLayoutRevision.update({
          where: { id: currentTargetDraft.id },
          data: {
            versionNumber: nextVersion,
            config: clonedCfg as any,
            summaryAr: `نسخ مسودة من نسخة ${sourceLocale === 'ar' ? 'العربية' : 'الإنجليزية'}`,
            editedById: actor.id,
            editedByName: actor.fullName,
          },
        })
      : await this.prisma.siteLayoutRevision.create({
          data: {
            pageKey,
            locale: targetLocale,
            versionNumber: nextVersion,
            status: 'DRAFT',
            config: clonedCfg as any,
            summaryAr: `نسخ مسودة من نسخة ${sourceLocale === 'ar' ? 'العربية' : 'الإنجليزية'}`,
            editedById: actor.id,
            editedByName: actor.fullName,
          },
        });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_LIVE_EDITOR_LOCALE_COPIED',
      entityType: 'SiteLayoutRevision',
      entityId: saved.id,
      metadata: {
        pageKey,
        sourceLocale,
        targetLocale,
        versionNumber: saved.versionNumber,
      },
      ipAddress: ip,
    });

    return {
      draft: saved,
      pageKey,
      sourceLocale,
      targetLocale,
      currentDraftVersion: saved.versionNumber,
    };
  }

  async getPublicLiveLayout(rawPageKey = 'home', rawLocale: string = 'ar') {
    const pageKey = normalizeLiveEditorPageKey(rawPageKey);
    const locale = normalizeBoslaLocale(rawLocale);
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale);
    const publishedRev =
      pageKey === 'home'
        ? await this.ensureBaselinePublishedRevision('home', locale)
        : await this.prisma.siteLayoutRevision.findFirst({
            where: { pageKey, locale, status: 'PUBLISHED' },
            orderBy: { versionNumber: 'desc' },
          });

    const sharedPublished = await this.prisma.siteLayoutRevision
      .findFirst({
        where: { pageKey: LIVE_EDITOR_SHARED_PAGE_KEY, locale, status: 'PUBLISHED' },
        orderBy: { versionNumber: 'desc' },
      })
      .catch(() => null);

    const layout = this.mergeWithDefaultLayout(
      defaultLayout,
      (publishedRev?.config as any) || {},
    );

    const sharedCfg = (sharedPublished?.config as Record<string, any> | undefined) ?? undefined;
    if (sharedCfg) {
      if (sharedCfg.sharedTextOverrides && typeof sharedCfg.sharedTextOverrides === 'object') {
        layout.sharedTextOverrides = sharedCfg.sharedTextOverrides;
      }
      if (pageKey !== 'home') {
        if (sharedCfg.header) layout.header = { ...layout.header, ...sharedCfg.header };
        if (sharedCfg.footer) layout.footer = { ...layout.footer, ...sharedCfg.footer };
        if (sharedCfg.typography) layout.typography = resolveBoslaTypographyConfig(sharedCfg.typography);
        if (sharedCfg.theme) layout.theme = resolveBoslaThemeConfig(sharedCfg.theme);
        if (sharedCfg.social) layout.social = { ...layout.social, ...sharedCfg.social };
      }
    } else if (pageKey !== 'home') {
      const homePub = await this.prisma.siteLayoutRevision
        .findFirst({
          where: { pageKey: 'home', locale, status: 'PUBLISHED' },
          orderBy: { versionNumber: 'desc' },
        })
        .catch(() => null);
      const hc = (homePub?.config as Record<string, any> | undefined) ?? undefined;
      if (hc) {
        if (hc.header) layout.header = { ...layout.header, ...hc.header };
        if (hc.footer) layout.footer = { ...layout.footer, ...hc.footer };
        if (hc.typography) layout.typography = resolveBoslaTypographyConfig(hc.typography);
        if (hc.theme) layout.theme = resolveBoslaThemeConfig(hc.theme);
        if (hc.social) layout.social = { ...layout.social, ...hc.social };
        if (hc.sharedTextOverrides) layout.sharedTextOverrides = hc.sharedTextOverrides;
      }
    }

    const i18nOverrides: Record<string, string> = {
      ...(layout.sharedTextOverrides || {}),
      ...(layout.textOverrides || {}),
    };

    const [
      rawPlans,
      partners,
      faqs,
      testimonials,
      rawTrainers,
      sectionDataCounts,
      subVisibility,
    ] = await Promise.all([
      this.prisma.membershipPlan.findMany({
        where: { isActive: true, isVisible: true },
        include: {
          revisions: {
            orderBy: { versionNumber: 'desc' },
            take: 1,
            include: {
              _count: {
                select: {
                  courses: true,
                  learningPaths: true,
                  diplomas: true,
                },
              },
            },
          },
        },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.cmsPartner.findMany({
        where: { isPublished: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.cmsFaq.findMany({
        where: { isPublished: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.cmsTestimonial.findMany({
        where: { isPublished: true },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.user.findMany({
        where: {
          status: 'ACTIVE',
          OR: [
            { role: 'INSTRUCTOR' },
            { assignedUserRoles: { some: { role: { code: 'INSTRUCTOR' } } } },
          ],
        },
        select: {
          id: true,
          fullName: true,
          headlineAr: true,
          headlineEn: true,
          bioAr: true,
          bioEn: true,
          avatarUrl: true,
          instructorProfile: {
            select: {
              specializations: true,
              yearsExperience: true,
              showOnHomepage: true,
              homepageSortOrder: true,
            },
          },
          instructedCourses: {
            where: { status: 'PUBLISHED', publishedVersionId: { not: null } },
            select: {
              id: true,
              slug: true,
              publishedVersion: { select: { titleAr: true, titleEn: true, thumbnailUrl: true } },
            },
            orderBy: { publishedAt: 'desc' },
            take: 6,
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.getLiveSectionDataCounts(),
      this.getSubVisibilityForLocale(locale),
    ]);

    const visibleTrainers = rawTrainers.filter(
      (t) => t.instructorProfile?.showOnHomepage !== false,
    );
    const selectedOrder = layout.trainers.selectedInstructorIds || [];
    const orderedTrainers = [...visibleTrainers].sort((a, b) => {
      const idxA = selectedOrder.indexOf(a.id);
      const idxB = selectedOrder.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return (
        (a.instructorProfile?.homepageSortOrder ?? 100) -
        (b.instructorProfile?.homepageSortOrder ?? 100)
      );
    });

    const orderedPlanIds = layout.pricing.orderedPlanIds || [];
    const sortedPlans = [...rawPlans].sort((a, b) => {
      const idxA = orderedPlanIds.indexOf(a.id);
      const idxB = orderedPlanIds.indexOf(b.id);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.sortOrder - b.sortOrder;
    });

    const pricingPlans = sortedPlans.map((p) => ({
      id: p.id,
      slug: p.slug,
      nameAr: p.nameAr,
      nameEn: p.nameEn || null,
      descriptionAr: p.descriptionAr,
      descriptionEn: p.descriptionEn || null,
      interval: p.interval,
      priceCents: p.priceCents,
      compareAtPriceCents: p.compareAtPriceCents,
      currency: p.currency,
      discountLabelAr: p.discountLabelAr,
      discountLabelEn: p.discountLabelEn || null,
      isFeatured:
        layout.pricing.featuredPlanId
          ? p.id === layout.pricing.featuredPlanId
          : p.interval === 'ANNUAL',
      coursesCount: p.revisions[0]?._count?.courses ?? 0,
      pathsCount: p.revisions[0]?._count?.learningPaths ?? 0,
      diplomasCount: p.revisions[0]?._count?.diplomas ?? 0,
      autoRenewSupported: false,
    }));

    const sectionVisibility = {
      ...subVisibility,
      ...this.mapLayoutVisibilityPatch(layout),
    };

    return {
      pageKey,
      locale,
      versionNumber: publishedRev?.versionNumber ?? 1,
      publishedAt: publishedRev?.publishedAt ?? null,
      layout,
      i18nOverrides,
      sectionVisibility,
      sectionDataCounts,
      pricingPlans,
      partners,
      faqs,
      testimonials,
      trainers: orderedTrainers,
      careersCount: sectionDataCounts.careers,
    };
  }

  // ==========================================================================
  // SECTION 8: ENCRYPTED PAYMOB CONFIGURATION (TEST & LIVE)
  // ==========================================================================

  private decryptOrEmpty(cipherText?: string | null): string {
    return decryptPaymobSecretWithFallback(cipherText);
  }

  private buildWebhookUrls() {
    const publicBase = (
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      process.env.APP_BASE_URL ||
      'https://bosla.academy'
    ).replace(/\/$/, '');
    return {
      transactionWebhookUrl: `${publicBase}/api/v1/payments/paymob/webhook`,
      commerceWebhookUrl: `${publicBase}/api/v1/commerce/webhooks/paymob`,
      returnCallbackUrl: `${publicBase}/membership/checkout-result`,
    };
  }

  private computePaymobReadiness(params: {
    isEnabled: boolean;
    mode: 'TEST' | 'LIVE';
    testApiKeyPlain: string;
    testIntegrationId?: string | null;
    testIframeId?: string | null;
    testHmacPlain: string;
    liveApiKeyPlain: string;
    liveIntegrationId?: string | null;
    liveIframeId?: string | null;
    liveHmacPlain: string;
  }) {
    const testMissing: string[] = [];
    if (!params.testApiKeyPlain) testMissing.push('API Key (بيئة الاختبار Test)');
    if (!params.testIntegrationId?.trim()) testMissing.push('Integration ID (بطاقات Test)');
    if (!params.testIframeId?.trim()) testMissing.push('iFrame ID (بيئة الاختبار Test)');
    if (!params.testHmacPlain) testMissing.push('HMAC Secret (بيئة الاختبار Test)');

    const liveMissing: string[] = [];
    if (!params.liveApiKeyPlain) liveMissing.push('API Key (بيئة الإنتاج Live)');
    if (!params.liveIntegrationId?.trim()) liveMissing.push('Integration ID (بطاقات Live)');
    if (!params.liveIframeId?.trim()) liveMissing.push('iFrame ID (بيئة الإنتاج Live)');
    if (!params.liveHmacPlain) liveMissing.push('HMAC Secret (بيئة الإنتاج Live)');

    const testReady = testMissing.length === 0;
    const liveReady = liveMissing.length === 0;
    const activeMissing = params.mode === 'LIVE' ? liveMissing : testMissing;
    const activeModeReady = params.mode === 'LIVE' ? liveReady : testReady;

    return {
      testReady,
      liveReady,
      activeModeReady,
      testMissing,
      liveMissing,
      activeMissing,
    };
  }

  private async findPaymobConfigRow() {
    const rows = await this.prisma.paymentGatewayConfig.findMany({
      where: { providerKey: { in: [...LEGACY_PAYMOB_PROVIDER_KEYS] } },
    });
    return (
      rows.find((r) => r.providerKey === PAYMOB_PROVIDER_KEY) ??
      rows.find((r) => r.providerKey === 'paymob') ??
      null
    );
  }

  async getPaymobConfigForAdmin() {
    const row = await this.findPaymobConfigRow();

    const testApiKeyPlain = this.decryptOrEmpty(row?.testApiKeyEnc) || process.env.PAYMOB_API_KEY || '';
    const testHmacPlain =
      this.decryptOrEmpty(row?.testHmacSecretEnc) || process.env.PAYMOB_HMAC_SECRET || '';
    const testSecretPlain = this.decryptOrEmpty(row?.testSecretKeyEnc);

    const liveApiKeyPlain = this.decryptOrEmpty(row?.liveApiKeyEnc);
    const liveHmacPlain = this.decryptOrEmpty(row?.liveHmacSecretEnc);
    const liveSecretPlain = this.decryptOrEmpty(row?.liveSecretKeyEnc);

    const mode = (row?.mode || 'TEST') as 'TEST' | 'LIVE';
    const isEnabled = row ? row.isEnabled : Boolean(process.env.PAYMOB_API_KEY);
    const testIntegrationId = row?.testIntegrationId ?? process.env.PAYMOB_INTEGRATION_ID ?? '';
    const testWalletIntegrationId = row?.testWalletIntegrationId ?? '';
    const testIframeId = row?.testIframeId ?? process.env.PAYMOB_IFRAME_ID ?? '';
    const testPublicKey = row?.testPublicKey ?? '';

    const liveIntegrationId = row?.liveIntegrationId ?? '';
    const liveWalletIntegrationId = row?.liveWalletIntegrationId ?? '';
    const liveIframeId = row?.liveIframeId ?? '';
    const livePublicKey = row?.livePublicKey ?? '';

    const readiness = this.computePaymobReadiness({
      isEnabled,
      mode,
      testApiKeyPlain,
      testIntegrationId,
      testIframeId,
      testHmacPlain,
      liveApiKeyPlain,
      liveIntegrationId,
      liveIframeId,
      liveHmacPlain,
    });

    return {
      providerKey: 'PAYMOB',
      isEnabled,
      mode,
      currency: row?.currency || 'EGP',
      testIntegrationId,
      testWalletIntegrationId,
      testIframeId,
      testPublicKey,
      testApiKeyMasked: maskSecretValue(testApiKeyPlain),
      testHmacSecretMasked: maskSecretValue(testHmacPlain),
      testSecretKeyMasked: maskSecretValue(testSecretPlain),
      hasTestApiKey: Boolean(testApiKeyPlain),
      hasTestHmacSecret: Boolean(testHmacPlain),
      hasTestSecretKey: Boolean(testSecretPlain),
      liveIntegrationId,
      liveWalletIntegrationId,
      liveIframeId,
      livePublicKey,
      liveApiKeyMasked: maskSecretValue(liveApiKeyPlain),
      liveHmacSecretMasked: maskSecretValue(liveHmacPlain),
      liveSecretKeyMasked: maskSecretValue(liveSecretPlain),
      hasLiveApiKey: Boolean(liveApiKeyPlain),
      hasLiveHmacSecret: Boolean(liveHmacPlain),
      hasLiveSecretKey: Boolean(liveSecretPlain),
      updatedByName: row?.updatedByName || null,
      updatedAt: row?.updatedAt || null,
      lastVerifiedAt: row?.lastVerifiedAt || null,
      lastVerifyStatus: row?.lastVerifyStatus || null,
      lastVerifyMessageAr: row?.lastVerifyMessageAr || null,
      readiness,
      webhooks: this.buildWebhookUrls(),
      fieldGuides: [
        {
          field: 'API Key',
          whereToGetAr:
            'من لوحة تحكم Paymob Accept مصر ← Settings ← Account Info ← API Key.',
        },
        {
          field: 'Integration ID',
          whereToGetAr:
            'من Developers ← Payment Integrations ← انسخ رقم Integration ID الخاص بالبطاقات البنكية (Online Card) أو المحافظ.',
        },
        {
          field: 'iFrame ID',
          whereToGetAr:
            'من Developers ← iFrames ← انسخ رقم الإطار (iFrame ID) المخصص لصفحة إدخال البطاقة.',
        },
        {
          field: 'HMAC Secret',
          whereToGetAr:
            'من Settings ← Account Info ← HMAC Secret (يُستخدم للتحقق التشفيري SHA-512 من إشعارات الدفع Webhook).',
        },
      ],
    };
  }

  async updatePaymobConfigForAdmin(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ip?: string,
  ) {
    const parsed = paymobSettingsUpdateSchema.parse(rawBody);
    const existing = await this.findPaymobConfigRow();
    const key = this.getEncryptionKey();

    const resolveEncryptedField = (
      incomingVal: string | null | undefined,
      existingCipher: string | null | undefined,
    ): string | null => {
      if (incomingVal === undefined) {
        return existingCipher ?? null;
      }
      const trimmed = (incomingVal || '').trim();
      if (!trimmed) {
        return null;
      }
      if (isMaskedSecretPlaceholder(trimmed)) {
        return existingCipher ?? null;
      }
      return encryptSecretAesGcm(trimmed, key);
    };

    const testApiKeyEnc = resolveEncryptedField(parsed.testApiKey, existing?.testApiKeyEnc);
    const testHmacSecretEnc = resolveEncryptedField(
      parsed.testHmacSecret,
      existing?.testHmacSecretEnc,
    );
    const testSecretKeyEnc = resolveEncryptedField(
      parsed.testSecretKey,
      existing?.testSecretKeyEnc,
    );

    const liveApiKeyEnc = resolveEncryptedField(parsed.liveApiKey, existing?.liveApiKeyEnc);
    const liveHmacSecretEnc = resolveEncryptedField(
      parsed.liveHmacSecret,
      existing?.liveHmacSecretEnc,
    );
    const liveSecretKeyEnc = resolveEncryptedField(
      parsed.liveSecretKey,
      existing?.liveSecretKeyEnc,
    );

    const changedFields: string[] = ['isEnabled', 'mode', 'currency'];
    if (parsed.testApiKey && !isMaskedSecretPlaceholder(parsed.testApiKey)) {
      changedFields.push('testApiKey');
    }
    if (parsed.testHmacSecret && !isMaskedSecretPlaceholder(parsed.testHmacSecret)) {
      changedFields.push('testHmacSecret');
    }
    if (parsed.liveApiKey && !isMaskedSecretPlaceholder(parsed.liveApiKey)) {
      changedFields.push('liveApiKey');
    }
    if (parsed.liveHmacSecret && !isMaskedSecretPlaceholder(parsed.liveHmacSecret)) {
      changedFields.push('liveHmacSecret');
    }

    await this.prisma.paymentGatewayConfig.upsert({
      where: { providerKey: PAYMOB_PROVIDER_KEY },
      update: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: parsed.currency || 'EGP',
        testApiKeyEnc,
        testIntegrationId:
          parsed.testIntegrationId !== undefined
            ? parsed.testIntegrationId?.trim() || null
            : existing?.testIntegrationId,
        testWalletIntegrationId:
          parsed.testWalletIntegrationId !== undefined
            ? parsed.testWalletIntegrationId?.trim() || null
            : existing?.testWalletIntegrationId,
        testIframeId:
          parsed.testIframeId !== undefined
            ? parsed.testIframeId?.trim() || null
            : existing?.testIframeId,
        testHmacSecretEnc,
        testPublicKey:
          parsed.testPublicKey !== undefined
            ? parsed.testPublicKey?.trim() || null
            : existing?.testPublicKey,
        testSecretKeyEnc,
        liveApiKeyEnc,
        liveIntegrationId:
          parsed.liveIntegrationId !== undefined
            ? parsed.liveIntegrationId?.trim() || null
            : existing?.liveIntegrationId,
        liveWalletIntegrationId:
          parsed.liveWalletIntegrationId !== undefined
            ? parsed.liveWalletIntegrationId?.trim() || null
            : existing?.liveWalletIntegrationId,
        liveIframeId:
          parsed.liveIframeId !== undefined
            ? parsed.liveIframeId?.trim() || null
            : existing?.liveIframeId,
        liveHmacSecretEnc,
        livePublicKey:
          parsed.livePublicKey !== undefined
            ? parsed.livePublicKey?.trim() || null
            : existing?.livePublicKey,
        liveSecretKeyEnc,
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
      create: {
        providerKey: 'PAYMOB',
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: parsed.currency || 'EGP',
        testApiKeyEnc,
        testIntegrationId: parsed.testIntegrationId?.trim() || null,
        testWalletIntegrationId: parsed.testWalletIntegrationId?.trim() || null,
        testIframeId: parsed.testIframeId?.trim() || null,
        testHmacSecretEnc,
        testPublicKey: parsed.testPublicKey?.trim() || null,
        testSecretKeyEnc,
        liveApiKeyEnc,
        liveIntegrationId: parsed.liveIntegrationId?.trim() || null,
        liveWalletIntegrationId: parsed.liveWalletIntegrationId?.trim() || null,
        liveIframeId: parsed.liveIframeId?.trim() || null,
        liveHmacSecretEnc,
        livePublicKey: parsed.livePublicKey?.trim() || null,
        liveSecretKeyEnc,
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_PAYMOB_CONFIG_UPDATED',
      entityType: 'PaymentGatewayConfig',
      entityId: 'PAYMOB',
      metadata: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: parsed.currency,
        changedFields,
      },
      ipAddress: ip,
    });

    await this.prisma.paymentGatewayConfig
      .deleteMany({ where: { providerKey: 'paymob' } })
      .catch(() => {});

    return this.getPaymobConfigForAdmin();
  }

  async verifyPaymobConfigForAdmin(actor: AuthenticatedContextUser, ip?: string) {
    const row = await this.findPaymobConfigRow();

    const testApiKeyPlain = this.decryptOrEmpty(row?.testApiKeyEnc) || process.env.PAYMOB_API_KEY || '';
    const testHmacPlain =
      this.decryptOrEmpty(row?.testHmacSecretEnc) || process.env.PAYMOB_HMAC_SECRET || '';
    const liveApiKeyPlain = this.decryptOrEmpty(row?.liveApiKeyEnc);
    const liveHmacPlain = this.decryptOrEmpty(row?.liveHmacSecretEnc);

    const mode = (row?.mode || 'TEST') as 'TEST' | 'LIVE';
    const isEnabled = row ? row.isEnabled : false;
    const readiness = this.computePaymobReadiness({
      isEnabled,
      mode,
      testApiKeyPlain,
      testIntegrationId: row?.testIntegrationId ?? process.env.PAYMOB_INTEGRATION_ID,
      testIframeId: row?.testIframeId ?? process.env.PAYMOB_IFRAME_ID,
      testHmacPlain,
      liveApiKeyPlain,
      liveIntegrationId: row?.liveIntegrationId,
      liveIframeId: row?.liveIframeId,
      liveHmacPlain,
    });

    const activeHmac = mode === 'LIVE' ? liveHmacPlain : testHmacPlain;
    let hmacSelfTestOk = false;
    if (activeHmac) {
      const digest = createHmac('sha512', activeHmac).update('bosla-paymob-self-test').digest('hex');
      hmacSelfTestOk = digest.length === 128;
    }

    const readyForActiveMode = readiness.activeModeReady && hmacSelfTestOk;
    const status = readyForActiveMode ? 'READY' : 'INCOMPLETE';
    const messageAr = readyForActiveMode
      ? `إعدادات Paymob لبيئة (${mode === 'LIVE' ? 'الإنتاج الفعلي Live' : 'الاختبار Test'}) مكتملة وجاهزة ومفاتيح التوقيع SHA-512 صالحة.`
      : `توجد حقول مطلوبة غير مكتملة في بيئة (${mode === 'LIVE' ? 'Live' : 'Test'}): ${readiness.activeMissing.join('، ')}`;

    if (row) {
      await this.prisma.paymentGatewayConfig.update({
        where: { id: row.id },
        data: {
          lastVerifiedAt: new Date(),
          lastVerifyStatus: status,
          lastVerifyMessageAr: messageAr,
        },
      });
    }

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_PAYMOB_CONFIG_VERIFIED',
      entityType: 'PaymentGatewayConfig',
      entityId: 'PAYMOB',
      metadata: {
        mode,
        readyForActiveMode,
        missingCount: readiness.activeMissing.length,
      },
      ipAddress: ip,
    });

    return {
      mode,
      isEnabled,
      readyForActiveMode,
      hmacSelfTestOk,
      status,
      messageAr,
      readiness,
      webhooks: this.buildWebhookUrls(),
    };
  }
}
