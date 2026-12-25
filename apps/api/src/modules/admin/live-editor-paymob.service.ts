import { publicOffers } from '../membership/public-offers';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import {
  BOSLA_POLICY_IMPORT_VERSION,
  type BilingualMuseAssistantSettings,
  type BoslaLocale,
  DEFAULT_MUSE_ASSISTANT_SETTINGS,
  DEFAULT_MUSE_ASSISTANT_URL,
  LIVE_EDITOR_SHARED_PAGE_KEY,
  type LiveSectionInstance,
  type LiveSiteAssistantConfig,
  type LiveSiteLayoutConfig,
  REMOVED_LEGACY_SECTION_IDS,
  SHARED_EDITORIAL_LINK_IDS,
  applyTextLimitsToLayout,
  buildCanonicalSectionsFromLayout,
  buildLayoutAssistantFromSettings,
  formatBoslaPolicyBody,
  getBoslaPolicySpec,
  getLiveLayoutTranslationReport,
  isBoslaPolicySlug,
  liveEditorCopyLocaleSchema,
  liveEditorDraftSaveSchema,
  liveEditorPublishSchema,
  museAssistantSettingsUpdateSchema,
  normalizeBilingualMuseAssistantSettings,
  normalizeBoslaLocale,
  getLiveEditorTemplatePageKey,
  normalizeLiveEditorPageKey,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
  sanitizeLiveEditorConfig,
  seedCustomSectionLinkOrigins,
  validateI18nOverrideMap,
  validateLayoutEditorialLinks,
  validateMuseAssistantUrl,
} from '@bosla/shared';
import { AuditService } from '../../core/audit.service';
import type { AuthenticatedContextUser } from '../../core/decorators';
import { ensurePoliciesImportedNonDestructive } from '../../core/policy-cms.helper';
import { PrismaService } from '../../core/prisma.service';
import { PaymentSettingsService } from '../membership/payment-settings.service';

export type { LiveSectionInstance, LiveSiteLayoutConfig };

@Injectable()
export class LiveEditorAndPaymobService implements OnModuleInit {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Optional()
    @Inject(PaymentSettingsService)
    private readonly paymentSettings?: PaymentSettingsService,
  ) {}

  async onModuleInit() {
    await ensurePoliciesImportedNonDestructive(this.prisma).catch(() => undefined);
  }

  private getPaymentSettingsService(): PaymentSettingsService {
    return this.paymentSettings ?? new PaymentSettingsService(this.prisma, this.audit);
  }

  async buildDefaultLayoutFromCurrentCms(
    locale: BoslaLocale = 'ar',
    pageKey?: string,
  ): Promise<LiveSiteLayoutConfig> {
    const normalizedPageKey = pageKey ? normalizeLiveEditorPageKey(pageKey) : undefined;
    if (normalizedPageKey && isBoslaPolicySlug(normalizedPageKey)) {
      await ensurePoliciesImportedNonDestructive(this.prisma, [normalizedPageKey]);
    }
    const visibilityKey = locale === 'en' ? 'section_visibility_en' : 'section_visibility';
    const [homeCms, contactCms, policyCms, plans, platformSetting, visibilityRows, museSettingRow] =
      await Promise.all([
        this.prisma.cmsPage.findUnique({ where: { slug: 'home' } }).catch(() => null),
        this.prisma.cmsPage.findUnique({ where: { slug: 'contact' } }).catch(() => null),
        normalizedPageKey && isBoslaPolicySlug(normalizedPageKey)
          ? this.prisma.cmsPage.findUnique({ where: { slug: normalizedPageKey } }).catch(() => null)
          : Promise.resolve(null),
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
      this.prisma.siteSetting.findUnique({ where: { key: 'muse_assistant' } }).catch(() => null),
    ]);
    const museSettings = normalizeBilingualMuseAssistantSettings(museSettingRow?.value);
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
      assistant: buildLayoutAssistantFromSettings(museSettings, locale),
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
        backgroundDesktopUrl: '/images/homepage/bosla-door-poster-desktop.webp?v=20261202',
        backgroundMobileUrl: '/images/homepage/bosla-door-poster-mobile.webp?v=20261202',
        heroImage1Url: '/images/homepage/bosla-door-poster-desktop.webp?v=20261202',
        heroImage2Url: '/images/homepage/bosla-door-poster-mobile.webp?v=20261202',
        heroVideoDesktopUrl: '/videos/bosla-door-hero-desktop.mp4?v=20261202',
        heroVideoMobileUrl: '/videos/bosla-door-hero-mobile.mp4?v=20261202',
        posterAltAr: 'بوابة أكاديمية بوصلة للتأهيل التطبيقي',
        posterAltEn: 'BOSLA Academy practical training portal',
        fitMode: 'cover',
        focalX: 50,
        focalY: 8,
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
        returnRefundLabelAr: 'سياسة الاستبدال والاسترجاع',
        returnRefundLabelEn: 'Return & Refund Policy',
        supportLabelAr: 'الدعم الفني',
        supportLabelEn: 'Technical Support',
        bottomNoteAr: 'منصة تعليمية متخصصة في الثروة الحيوانية والداجنة والأجريبيزنس',
        bottomNoteEn: 'Specialized veterinary, poultry production & agribusiness academy',
      },
      typography: resolveBoslaTypographyConfig(undefined),
      theme: resolveBoslaThemeConfig(undefined),
      links: {},
      linkOrigins: (() => {
        const origins: Record<string, string> = {};
        const addIfPresent = (id: string, val: unknown) => {
          const s = typeof val === 'string' ? val.trim() : '';
          if (s) origins[id] = s;
        };
        addIfPresent('social.facebook', socialVal.facebook);
        addIfPresent('social.youtube', socialVal.youtube);
        addIfPresent('social.linkedin', socialVal.linkedin);
        addIfPresent('social.instagram', socialVal.instagram);
        addIfPresent('social.x', socialVal.x);
        const waDigits = String(platformVal.whatsappNumber || contactSec?.whatsapp || '').replace(
          /[^0-9]/g,
          '',
        );
        if (waDigits) {
          origins['contact.whatsapp'] = `https://wa.me/${waDigits}`;
          origins['footer.whatsapp'] = `https://wa.me/${waDigits}`;
        }
        const emailStr = String(platformVal.supportEmail || contactSec?.email || '').trim();
        if (emailStr) {
          origins['contact.email'] = `mailto:${emailStr}`;
          origins['footer.email'] = `mailto:${emailStr}`;
        }
        return origins;
      })(),
      pageOverrides: {},
      ...(normalizedPageKey && isBoslaPolicySlug(normalizedPageKey)
        ? (() => {
            const pSec =
              policyCms?.sections &&
              typeof policyCms.sections === 'object' &&
              !Array.isArray(policyCms.sections)
                ? (policyCms.sections as Record<string, any>)
                : {};
            const spec = getBoslaPolicySpec(normalizedPageKey);
            return {
              policyContent: {
                titleAr: policyCms?.titleAr || spec.titleAr,
                titleEn: policyCms?.titleEn || spec.titleEn,
                bodyAr:
                  typeof pSec.bodyAr === 'string' && pSec.bodyAr.trim()
                    ? pSec.bodyAr
                    : formatBoslaPolicyBody(normalizedPageKey, 'ar'),
                bodyEn:
                  typeof pSec.bodyEn === 'string' && pSec.bodyEn.trim()
                    ? pSec.bodyEn
                    : formatBoslaPolicyBody(normalizedPageKey, 'en'),
                enReviewStatus:
                  pSec.enReviewStatus === 'PUBLISHED'
                    ? ('PUBLISHED' as const)
                    : ('PENDING_REVIEW' as const),
              },
            };
          })()
        : {}),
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
      mergedHero.backgroundDesktopUrl === '/images/homepage/bosla-door-poster-desktop.webp' ||
      mergedHero.backgroundDesktopUrl === '/images/homepage/bosla-hero-poster-desktop.webp' ||
      mergedHero.backgroundDesktopUrl === '/images/homepage/bosla-light-hero-studio.webp' ||
      mergedHero.backgroundDesktopUrl === '/images/homepage-threshold/hero-scene1-desktop.webp'
    ) {
      mergedHero.backgroundDesktopUrl = base.hero.backgroundDesktopUrl;
    }
    if (
      !mergedHero.backgroundMobileUrl ||
      mergedHero.backgroundMobileUrl === '/images/homepage/bosla-door-poster-mobile.webp' ||
      mergedHero.backgroundMobileUrl === '/images/homepage/bosla-hero-poster-mobile.webp' ||
      mergedHero.backgroundMobileUrl === '/images/homepage/bosla-light-hero-studio.webp' ||
      mergedHero.backgroundMobileUrl === '/images/homepage-threshold/hero-scene1-mobile.webp'
    ) {
      mergedHero.backgroundMobileUrl = base.hero.backgroundMobileUrl;
    }
    if (
      !mergedHero.heroImage1Url ||
      mergedHero.heroImage1Url === '/images/homepage/bosla-door-poster-desktop.webp' ||
      mergedHero.heroImage1Url === '/images/homepage/bosla-hero-poster-desktop.webp' ||
      mergedHero.heroImage1Url === '/images/homepage/bosla-light-hero-studio.webp' ||
      mergedHero.heroImage1Url === '/images/homepage-threshold/hero-scene1-desktop.webp'
    ) {
      mergedHero.heroImage1Url = base.hero.heroImage1Url;
    }
    if (
      !mergedHero.heroImage2Url ||
      mergedHero.heroImage2Url === '/images/homepage/bosla-door-poster-mobile.webp' ||
      mergedHero.heroImage2Url === '/images/homepage/bosla-hero-poster-mobile.webp'
    ) {
      mergedHero.heroImage2Url = base.hero.heroImage2Url;
    }
    if (
      !mergedHero.heroVideoDesktopUrl ||
      mergedHero.heroVideoDesktopUrl === '/videos/bosla-door-hero-desktop.mp4' ||
      mergedHero.heroVideoDesktopUrl === '/videos/bosla-hero-desktop.mp4'
    ) {
      mergedHero.heroVideoDesktopUrl = base.hero.heroVideoDesktopUrl;
    }
    if (
      !mergedHero.heroVideoMobileUrl ||
      mergedHero.heroVideoMobileUrl === '/videos/bosla-door-hero-mobile.mp4' ||
      mergedHero.heroVideoMobileUrl === '/videos/bosla-hero-mobile.mp4'
    ) {
      mergedHero.heroVideoMobileUrl = base.hero.heroVideoMobileUrl;
    }
    if (mergedHero.focalY === 20) {
      mergedHero.focalY = base.hero.focalY;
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
      header: (() => {
        const rawH =
          cleaned.header && typeof cleaned.header === 'object' ? cleaned.header : {};
        if (rawH.navInitialized === true) {
          return { ...base.header, ...rawH, navInitialized: true };
        }
        return {
          ...base.header,
          ...rawH,
          navInitialized: false,
          navGroups: undefined,
          navItems: undefined,
        };
      })(),
      assistant: (() => {
        const baseA = base.assistant ?? buildLayoutAssistantFromSettings(DEFAULT_MUSE_ASSISTANT_SETTINGS, 'ar');
        const rawA =
          cleaned.assistant && typeof cleaned.assistant === 'object' ? cleaned.assistant : {};
        const urlCheck = validateMuseAssistantUrl(
          typeof rawA.museUrl === 'string' ? rawA.museUrl : '',
        );
        return {
          enabled: typeof rawA.enabled === 'boolean' ? rawA.enabled : baseA.enabled,
          buttonLabelAr: String(rawA.buttonLabelAr || baseA.buttonLabelAr || 'اسأل سارة').trim(),
          buttonLabelEn: String(rawA.buttonLabelEn || baseA.buttonLabelEn || 'Ask Sara').trim(),
          pageTitleAr: String(rawA.pageTitleAr || baseA.pageTitleAr || 'اسأل سارة').trim(),
          pageTitleEn: String(rawA.pageTitleEn || baseA.pageTitleEn || 'Ask Sara').trim(),
          museUrl: urlCheck.valid && urlCheck.normalizedUrl ? urlCheck.normalizedUrl : baseA.museUrl,
          displayMode:
            rawA.displayMode === 'EMBED' || rawA.displayMode === 'NEW_TAB'
              ? rawA.displayMode
              : baseA.displayMode,
        };
      })(),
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
      templateTextOverrides:
        cleaned.templateTextOverrides &&
        typeof cleaned.templateTextOverrides === 'object' &&
        !Array.isArray(cleaned.templateTextOverrides)
          ? (cleaned.templateTextOverrides as Record<string, string>)
          : base.templateTextOverrides || {},
      links:
        cleaned.links && typeof cleaned.links === 'object' && !Array.isArray(cleaned.links)
          ? (cleaned.links as Record<string, string>)
          : base.links || {},
      linkOrigins: {
        ...(base.linkOrigins || {}),
        ...(cleaned.linkOrigins &&
        typeof cleaned.linkOrigins === 'object' &&
        !Array.isArray(cleaned.linkOrigins)
          ? (cleaned.linkOrigins as Record<string, string>)
          : {}),
      },
      legacyMissingOriginIds: Array.isArray(cleaned.legacyMissingOriginIds)
        ? cleaned.legacyMissingOriginIds
        : base.legacyMissingOriginIds,
      pageOverrides:
        cleaned.pageOverrides &&
        typeof cleaned.pageOverrides === 'object' &&
        !Array.isArray(cleaned.pageOverrides)
          ? cleaned.pageOverrides
          : base.pageOverrides,
      ...(base.policyContent || cleaned.policyContent
        ? {
            policyContent: {
              ...(base.policyContent || {}),
              ...(cleaned.policyContent && typeof cleaned.policyContent === 'object'
                ? cleaned.policyContent
                : {}),
            },
          }
        : {}),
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
        NOT: { instructorProfile: { is: { OR: [{ showOnHomepage: false }, { approvalStatus: { not: 'APPROVED' } }] } } },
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
    if (isBoslaPolicySlug(pageKey) && finalConfig.policyContent) {
      const existingPolicy = await tx.cmsPage.findUnique({ where: { slug: pageKey } }).catch(() => null);
      const prevSec =
        existingPolicy?.sections &&
        typeof existingPolicy.sections === 'object' &&
        !Array.isArray(existingPolicy.sections)
          ? (existingPolicy.sections as Record<string, any>)
          : {};
      const spec = getBoslaPolicySpec(pageKey);
      const pc = finalConfig.policyContent;
      const nextSections =
        locale === 'en'
          ? {
              ...prevSec,
              bodyEn: (pc.bodyEn || prevSec.bodyEn || formatBoslaPolicyBody(pageKey, 'en')).trim(),
              policyImportVersion: prevSec.policyImportVersion || BOSLA_POLICY_IMPORT_VERSION,
              enReviewStatus: 'PUBLISHED',
              adminEditedEn: true,
            }
          : {
              ...prevSec,
              bodyAr: (pc.bodyAr || prevSec.bodyAr || formatBoslaPolicyBody(pageKey, 'ar')).trim(),
              policyImportVersion: prevSec.policyImportVersion || BOSLA_POLICY_IMPORT_VERSION,
              adminEditedAr: true,
            };

      await tx.cmsPage
        .upsert({
          where: { slug: pageKey },
          update: {
            ...(locale === 'en'
              ? {
                  titleEn: (pc.titleEn || existingPolicy?.titleEn || spec.titleEn).trim(),
                  ...(finalConfig.seo?.titleEn ? { seoTitleEn: finalConfig.seo.titleEn } : {}),
                  ...(finalConfig.seo?.descriptionEn
                    ? { seoDescriptionEn: finalConfig.seo.descriptionEn }
                    : {}),
                }
              : {
                  titleAr: (pc.titleAr || existingPolicy?.titleAr || spec.titleAr).trim(),
                  ...(finalConfig.seo?.titleAr ? { seoTitleAr: finalConfig.seo.titleAr } : {}),
                  ...(finalConfig.seo?.descriptionAr
                    ? { seoDescriptionAr: finalConfig.seo.descriptionAr }
                    : {}),
                }),
            sections: nextSections as any,
            isPublished: true,
            updatedById: actorId,
          },
          create: {
            slug: pageKey,
            titleAr: (pc.titleAr || spec.titleAr).trim(),
            titleEn: (pc.titleEn || spec.titleEn).trim(),
            seoTitleAr: finalConfig.seo?.titleAr || spec.seoTitleAr,
            seoTitleEn: finalConfig.seo?.titleEn || spec.seoTitleEn,
            seoDescriptionAr: finalConfig.seo?.descriptionAr || spec.seoDescriptionAr,
            seoDescriptionEn: finalConfig.seo?.descriptionEn || spec.seoDescriptionEn,
            sections: nextSections as any,
            isPublished: true,
            updatedById: actorId,
          },
        })
        .catch(() => {});
      return;
    }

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

  private readonly initializingPages = new Map<string, Promise<import('@bosla/db').SiteLayoutRevision>>();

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

    // SSR and browser requests can reach a new page together. Share initialization
    // only while it is running so later reads still observe publish operations.
    const key = JSON.stringify([pageKey, locale]);
    const running = this.initializingPages.get(key);
    if (running) return running;
    const creating = this.initializePage(pageKey, locale);
    this.initializingPages.set(key, creating);
    try {
      return await creating;
    } finally {
      this.initializingPages.delete(key);
    }
  }

  private async initializePage(pageKey: ReturnType<typeof normalizeLiveEditorPageKey>, locale: BoslaLocale) {
    let seedConfig: LiveSiteLayoutConfig;
    if (locale === 'en') {
      const arBaseline = await this.prisma.siteLayoutRevision.findFirst({
        where: { pageKey, locale: 'ar', status: 'PUBLISHED' },
        orderBy: { versionNumber: 'desc' },
      });
      const def = await this.buildDefaultLayoutFromCurrentCms('en', pageKey);
      if (arBaseline?.config && typeof arBaseline.config === 'object') {
        const cloned = structuredClone(arBaseline.config) as Record<string, any>;
        // Never leak Arabic inline text overrides, shared text overrides, assistant settings, policy content, or link customizations into English
        delete cloned.textOverrides;
        delete cloned.sharedTextOverrides;
        delete cloned.pageOverrides;
        delete cloned.policyContent;
        delete cloned.assistant;
        delete cloned.links;
        delete cloned.linkOrigins;
        delete cloned.legacyMissingOriginIds;
        if (cloned.header && typeof cloned.header === 'object') {
          cloned.header = {
            ...cloned.header,
            primaryCtaHref: def.header.primaryCtaHref,
          };
          delete cloned.header.loginHref;
          delete cloned.header.navCoursesHref;
          delete cloned.header.navPricingHref;
          delete cloned.header.navTrainersHref;
          delete cloned.header.navPartnersHref;
          delete cloned.header.navContactHref;
          delete cloned.header.navCareersHref;
        }
        if (cloned.hero && typeof cloned.hero === 'object') {
          cloned.hero = {
            ...cloned.hero,
            primaryCtaHref: def.hero.primaryCtaHref,
            secondaryCtaHref: def.hero.secondaryCtaHref,
          };
        }
        if (cloned.partners && typeof cloned.partners === 'object' && !Array.isArray(cloned.partners)) {
          cloned.partners = {
            ...cloned.partners,
            ctaHref: def.partners.ctaHref,
          };
        }
        if (cloned.footer && typeof cloned.footer === 'object') {
          cloned.footer = {
            ...cloned.footer,
            verifyHref: def.footer.verifyHref,
            careersHref: def.footer.careersHref,
          };
        }
        cloned.social = { ...def.social };
        seedConfig = this.mergeWithDefaultLayout(def, cloned);
        seedConfig.textOverrides = {};
        seedConfig.sharedTextOverrides = {};
        seedConfig.links = {};
      } else {
        seedConfig = def;
      }
    } else {
      seedConfig = await this.buildDefaultLayoutFromCurrentCms('ar', pageKey);
    }

    const maxRev = await this.prisma.siteLayoutRevision.findFirst({
      where: { pageKey, locale },
      orderBy: { versionNumber: 'desc' },
    });
    if (maxRev?.status === 'PUBLISHED') return maxRev;
    const nextVersion = (maxRev?.versionNumber ?? 0) + 1;

    try {
      const createdPub = await this.prisma.siteLayoutRevision.create({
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

      if (
        isBoslaPolicySlug(pageKey) &&
        locale === 'en' &&
        seedConfig.policyContent?.enReviewStatus !== 'PUBLISHED'
      ) {
        const existingDraft = await this.prisma.siteLayoutRevision
          .findFirst({ where: { pageKey, locale: 'en', status: 'DRAFT' } })
          .catch(() => null);
        if (!existingDraft) {
          await this.prisma.siteLayoutRevision
            .create({
              data: {
                pageKey,
                locale: 'en',
                versionNumber: nextVersion + 1,
                status: 'DRAFT',
                config: seedConfig as any,
                summaryAr: 'مسودة الترجمة الإنجليزية الجاهزة للمراجعة قبل النشر',
                editedByName: 'النظام',
              },
            })
            .catch(() => {});
        }
      }

      return createdPub;
    } catch {
      const retry = await this.prisma.siteLayoutRevision.findFirst({
        where: { pageKey, locale, status: 'PUBLISHED' },
        orderBy: { versionNumber: 'desc' },
      });
      if (retry) return retry;
      throw new NotFoundException('تعذر تهيئة إصدار الصفحة الافتراضي');
    }
  }

  private readonly sharedLinkIdSet = new Set<string>(SHARED_EDITORIAL_LINK_IDS);

  private pickSharedLinksMap(links?: Record<string, unknown>): Record<string, string> {
    const out: Record<string, string> = {};
    if (!links || typeof links !== 'object') return out;
    for (const [k, v] of Object.entries(links)) {
      if (this.sharedLinkIdSet.has(k) && typeof v === 'string') {
        out[k] = v;
      }
    }
    return out;
  }

  private mergeSharedChromeIntoConfig(
    target: LiveSiteLayoutConfig,
    sharedCfg: Record<string, any> | undefined,
  ): void {
    if (!sharedCfg) return;
    if (sharedCfg.sharedTextOverrides && typeof sharedCfg.sharedTextOverrides === 'object') {
      target.sharedTextOverrides = sharedCfg.sharedTextOverrides;
    }
    if (sharedCfg.header && typeof sharedCfg.header === 'object') {
      if (sharedCfg.header.navInitialized === true) {
        target.header = { ...target.header, ...sharedCfg.header, navInitialized: true };
      } else {
        target.header = {
          ...target.header,
          ...sharedCfg.header,
          navInitialized: false,
          navGroups: undefined,
          navItems: undefined,
        };
      }
    }
    if (sharedCfg.footer && typeof sharedCfg.footer === 'object') {
      target.footer = { ...target.footer, ...sharedCfg.footer };
    }
    if (sharedCfg.social && typeof sharedCfg.social === 'object') {
      target.social = { ...target.social, ...sharedCfg.social };
    }
    if (sharedCfg.typography) {
      target.typography = resolveBoslaTypographyConfig(sharedCfg.typography);
    }
    if (sharedCfg.theme) {
      target.theme = resolveBoslaThemeConfig(sharedCfg.theme);
    }
    const nextLinks: Record<string, string> = { ...(target.links || {}) };
    for (const sid of SHARED_EDITORIAL_LINK_IDS) {
      delete nextLinks[sid];
    }
    Object.assign(nextLinks, this.pickSharedLinksMap(sharedCfg.links));
    target.links = nextLinks;

    if (sharedCfg.linkOrigins && typeof sharedCfg.linkOrigins === 'object') {
      const nextOrigins: Record<string, string> = { ...(target.linkOrigins || {}) };
      Object.assign(nextOrigins, this.pickSharedLinksMap(sharedCfg.linkOrigins));
      target.linkOrigins = nextOrigins;
    }
    if (Array.isArray(sharedCfg.legacyMissingOriginIds)) {
      const mergedMissing = new Set<string>(target.legacyMissingOriginIds || []);
      for (const id of sharedCfg.legacyMissingOriginIds) {
        if (typeof id === 'string' && this.sharedLinkIdSet.has(id)) {
          mergedMissing.add(id);
        }
      }
      target.legacyMissingOriginIds = Array.from(mergedMissing);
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
            assistant: rawShared.assistant || homeCfg.assistant,
            footer: rawShared.footer || homeCfg.footer,
            typography: rawShared.typography || homeCfg.typography,
            theme: rawShared.theme || homeCfg.theme,
            social: rawShared.social || homeCfg.social,
            sharedTextOverrides:
              rawShared.sharedTextOverrides || homeCfg.sharedTextOverrides || {},
            links: rawShared.links || this.pickSharedLinksMap(homeCfg.links),
            linkOrigins: rawShared.linkOrigins || this.pickSharedLinksMap(homeCfg.linkOrigins),
            legacyMissingOriginIds:
              rawShared.legacyMissingOriginIds || homeCfg.legacyMissingOriginIds,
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
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale, pageKey);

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

    const templateKey = getLiveEditorTemplatePageKey(pageKey);
    let templatePubOverrides: Record<string, string> = {};
    let templateDraftOverrides: Record<string, string> = {};
    if (templateKey && templateKey !== pageKey) {
      const [tmplPubRev, tmplDraftRev] = await Promise.all([
        this.prisma.siteLayoutRevision.findFirst({
          where: { pageKey: templateKey, locale, status: 'PUBLISHED' },
          orderBy: { versionNumber: 'desc' },
        }),
        this.prisma.siteLayoutRevision.findFirst({
          where: { pageKey: templateKey, locale, status: 'DRAFT' },
          orderBy: { versionNumber: 'desc' },
        }),
      ]);
      templatePubOverrides =
        ((tmplPubRev?.config as any)?.templateTextOverrides as Record<string, string>) ||
        ((tmplPubRev?.config as any)?.textOverrides as Record<string, string>) ||
        {};
      templateDraftOverrides =
        ((tmplDraftRev?.config as any)?.templateTextOverrides as Record<string, string>) ||
        ((tmplDraftRev?.config as any)?.textOverrides as Record<string, string>) ||
        templatePubOverrides;
    }

    const publishedConfigRaw = this.mergeWithDefaultLayout(
      defaultLayout,
      publishedRev.config as any,
    );
    publishedConfigRaw.sharedTextOverrides = sharedPubOverrides;
    if (templateKey) {
      publishedConfigRaw.templateTextOverrides =
        templateKey === pageKey
          ? publishedConfigRaw.templateTextOverrides || {}
          : templatePubOverrides;
    }
    if (sharedState.publishedRev?.config) {
      const sc = sharedState.publishedRev.config as Record<string, any>;
      if (sc.assistant) publishedConfigRaw.assistant = { ...publishedConfigRaw.assistant, ...sc.assistant };
      if (pageKey !== 'home') {
        this.mergeSharedChromeIntoConfig(publishedConfigRaw, sc);
      }
    }
    const publishedConfigClean = applyTextLimitsToLayout(publishedConfigRaw);

    const activeDraftConfigRaw = draftRev
      ? this.mergeWithDefaultLayout(defaultLayout, draftRev.config as any)
      : structuredClone(publishedConfigClean);
    activeDraftConfigRaw.sharedTextOverrides = sharedDraftOverrides;
    if (templateKey) {
      activeDraftConfigRaw.templateTextOverrides =
        templateKey === pageKey
          ? activeDraftConfigRaw.templateTextOverrides || {}
          : templateDraftOverrides;
    }
    if (sharedState.config) {
      const sc = sharedState.config as Record<string, any>;
      if (sc.assistant) activeDraftConfigRaw.assistant = { ...activeDraftConfigRaw.assistant, ...sc.assistant };
      if (pageKey !== 'home' || sharedState.draftRev) {
        this.mergeSharedChromeIntoConfig(activeDraftConfigRaw, sc);
      }
    }
    const activeDraftConfigClean = applyTextLimitsToLayout(activeDraftConfigRaw);
    Object.assign(publishedConfigRaw, publishedConfigClean);
    Object.assign(activeDraftConfigRaw, activeDraftConfigClean);

    const dynamicLinkDefaults: Record<string, string> = {
      ...(defaultLayout.linkOrigins || {}),
    };
    for (const pt of partners) {
      if (pt?.websiteUrl && String(pt.websiteUrl).trim()) {
        dynamicLinkDefaults[`partners.item.${pt.id}.website`] = String(pt.websiteUrl).trim();
      }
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
      dynamicLinkDefaults,
      translationReport: getLiveLayoutTranslationReport(activeDraftConfigRaw),
    };
  }

  private validateAndSanitizeOverridesOrThrow(
    rawPageOverrides?: Record<string, string>,
    rawSharedOverrides?: Record<string, string>,
    rawTemplateOverrides?: Record<string, string>,
  ) {
    const pageCheck = validateI18nOverrideMap(rawPageOverrides);
    const sharedCheck = validateI18nOverrideMap(rawSharedOverrides);
    const templateCheck = validateI18nOverrideMap(rawTemplateOverrides);
    const errors = [...pageCheck.errors, ...sharedCheck.errors, ...templateCheck.errors];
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
      templateTextOverrides: templateCheck.sanitized,
    };
  }

  async saveDraft(actor: AuthenticatedContextUser, rawBody: unknown, ip?: string) {
    const parsed = liveEditorDraftSaveSchema.parse(rawBody);
    const pageKey = normalizeLiveEditorPageKey(parsed.pageKey);
    const locale = normalizeBoslaLocale(parsed.locale);
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale, pageKey);
    const publishedRev = await this.ensureBaselinePublishedRevision(pageKey, locale);

    const validatedOverrides = this.validateAndSanitizeOverridesOrThrow(
      parsed.textOverrides ?? ((parsed.config as any)?.textOverrides as Record<string, string> | undefined),
      parsed.sharedTextOverrides ??
        ((parsed.config as any)?.sharedTextOverrides as Record<string, string> | undefined),
      parsed.templateTextOverrides ??
        ((parsed.config as any)?.templateTextOverrides as Record<string, string> | undefined),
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

    const rawIncomingAssistant = (parsed.config as any)?.assistant;
    if (rawIncomingAssistant && typeof rawIncomingAssistant.museUrl === 'string') {
      const urlCheck = validateMuseAssistantUrl(rawIncomingAssistant.museUrl);
      if (!urlCheck.valid) {
        throw new BadRequestException(urlCheck.errorAr || 'رابط المساعد على Muse غير صالح');
      }
    }

    const linkValidation = validateLayoutEditorialLinks(parsed.config, locale);
    if (!linkValidation.valid) {
      throw new BadRequestException({
        code: 'INVALID_EDITORIAL_LINK',
        message: linkValidation.errors[0]?.errorAr || 'رابط تحريري غير صالح',
        errors: linkValidation.errors,
      });
    }

    const prevKnownSections = new Set<string>();
    for (const s of (publishedRev.config as any)?.sections || []) {
      if (s?.id) prevKnownSections.add(String(s.id));
    }
    for (const s of (currentDraft?.config as any)?.sections || []) {
      if (s?.id) prevKnownSections.add(String(s.id));
    }

    let sanitizedConfig = this.mergeWithDefaultLayout(defaultLayout, {
      ...parsed.config,
      textOverrides: validatedOverrides.textOverrides,
      sharedTextOverrides: validatedOverrides.sharedTextOverrides,
      templateTextOverrides: validatedOverrides.templateTextOverrides,
    });

    // Record first saved origins ONLY for newly created custom sections/items
    sanitizedConfig = seedCustomSectionLinkOrigins(sanitizedConfig, prevKnownSections);

    // Protect existing recorded origins against overwriting across subsequent edits
    const immutableOrigins: Record<string, string> = {
      ...(defaultLayout.linkOrigins || {}),
      ...(((publishedRev.config as any)?.linkOrigins as Record<string, string>) || {}),
      ...(((currentDraft?.config as any)?.linkOrigins as Record<string, string>) || {}),
    };
    const missingOriginUnion = new Set<string>(
      sanitizedConfig.legacyMissingOriginIds || [],
    );
    for (const id of ((publishedRev.config as any)?.legacyMissingOriginIds as string[]) || []) {
      missingOriginUnion.add(id);
    }
    for (const id of ((currentDraft?.config as any)?.legacyMissingOriginIds as string[]) || []) {
      missingOriginUnion.add(id);
    }
    sanitizedConfig.legacyMissingOriginIds = Array.from(missingOriginUnion);
    sanitizedConfig.linkOrigins = {
      ...(sanitizedConfig.linkOrigins || {}),
      ...immutableOrigins,
    };
    for (const missingId of sanitizedConfig.legacyMissingOriginIds) {
      delete sanitizedConfig.linkOrigins[missingId];
    }

    const nextVersionNumber = (latestRev?.versionNumber ?? 1) + 1;

    const sharedState = await this.getSharedConfigForLocale(locale, true);
    const hasSharedLinksPayload =
      Object.keys(this.pickSharedLinksMap(sanitizedConfig.links)).length > 0 ||
      Boolean(
        (parsed.config as any)?.header ||
          (parsed.config as any)?.footer ||
          (parsed.config as any)?.social ||
          (parsed.config as any)?.typography ||
          (parsed.config as any)?.theme,
      );

    const shouldSyncShared =
      parsed.sharedTextOverrides !== undefined ||
      parsed.syncSharedChrome === true ||
      Boolean(rawIncomingAssistant) ||
      hasSharedLinksPayload ||
      pageKey === 'home' ||
      pageKey === 'ask-sara';

    // Also keep shared immutable origins from __shared__ protected
    if (shouldSyncShared && sharedState.config?.linkOrigins) {
      const sharedOrigins = this.pickSharedLinksMap(sharedState.config.linkOrigins);
      sanitizedConfig.linkOrigins = {
        ...sanitizedConfig.linkOrigins,
        ...sharedOrigins,
      };
      for (const missingId of sanitizedConfig.legacyMissingOriginIds) {
        delete sanitizedConfig.linkOrigins[missingId];
      }
    }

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
          where: { id: txDraft.id, status: 'DRAFT', versionNumber: expectedVersion },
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
          assistant: sanitizedConfig.assistant,
          footer: sanitizedConfig.footer,
          typography: sanitizedConfig.typography,
          theme: sanitizedConfig.theme,
          social: sanitizedConfig.social,
          sharedTextOverrides: validatedOverrides.sharedTextOverrides,
          links: this.pickSharedLinksMap(sanitizedConfig.links),
          linkOrigins: {
            ...(this.pickSharedLinksMap(sharedBaseCfg.linkOrigins) || {}),
            ...this.pickSharedLinksMap(sanitizedConfig.linkOrigins),
          },
          legacyMissingOriginIds: (sanitizedConfig.legacyMissingOriginIds || []).filter((id) =>
            this.sharedLinkIdSet.has(id),
          ),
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

      const templateKey = getLiveEditorTemplatePageKey(pageKey);
      if (
        templateKey &&
        pageKey !== templateKey &&
        (parsed.syncTemplateScope === true || parsed.templateTextOverrides !== undefined)
      ) {
        const tmplLatest = await tx.siteLayoutRevision.findFirst({
          where: { pageKey: templateKey, locale },
          orderBy: { versionNumber: 'desc' },
        });
        const tmplDraft = await tx.siteLayoutRevision.findFirst({
          where: { pageKey: templateKey, locale, status: 'DRAFT' },
          orderBy: { versionNumber: 'desc' },
        });
        const tmplBaseCfg = (tmplDraft?.config ?? tmplLatest?.config ?? {}) as Record<string, any>;
        const nextTmplCfg = {
          ...tmplBaseCfg,
          templateTextOverrides: validatedOverrides.templateTextOverrides,
        };
        const nextTmplVer = (tmplLatest?.versionNumber ?? 1) + 1;
        let updatedTmpl = false;
        if (tmplDraft) {
          const res = await tx.siteLayoutRevision.updateMany({
            where: { id: tmplDraft.id, status: 'DRAFT' },
            data: {
              versionNumber: nextTmplVer,
              config: nextTmplCfg as any,
              summaryAr: `مسودة القالب المشترك (${templateKey})`,
              editedById: actor.id,
              editedByName: actor.fullName,
            },
          });
          updatedTmpl = res.count > 0;
        }
        if (!updatedTmpl) {
          await tx.siteLayoutRevision.create({
            data: {
              pageKey: templateKey,
              locale,
              versionNumber: nextTmplVer,
              status: 'DRAFT',
              config: nextTmplCfg as any,
              summaryAr: `مسودة القالب المشترك (${templateKey})`,
              editedById: actor.id,
              editedByName: actor.fullName,
            },
          });
        }
      }

      return savedDraft;
    }).catch((error: unknown) => {
      // A concurrent first save can win the unique page/locale/revision constraint.
      if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
        throw new ConflictException({
          code: 'LIVE_EDITOR_VERSION_CONFLICT',
          message: 'تم تعديل المسودة بالتزامن. حدّث بيانات المحرر أولاً.',
          expectedVersion,
          receivedBaseVersion: parsed.baseVersion,
          locale,
          pageKey,
        });
      }
      throw error;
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
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale, pageKey);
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
    this.validateAndSanitizeOverridesOrThrow(
      rawCfg.textOverrides,
      rawCfg.sharedTextOverrides,
      rawCfg.templateTextOverrides,
    );
    const linkCheck = validateLayoutEditorialLinks(rawCfg, locale);
    if (!linkCheck.valid) {
      throw new BadRequestException({
        code: 'INVALID_EDITORIAL_LINK',
        message: linkCheck.errors[0]?.errorAr || 'رابط تحريري غير صالح للنشر',
        errors: linkCheck.errors,
      });
    }
    const finalConfig = this.mergeWithDefaultLayout(defaultLayout, rawCfg);
    if (isBoslaPolicySlug(pageKey) && locale === 'en' && finalConfig.policyContent) {
      finalConfig.policyContent = {
        ...finalConfig.policyContent,
        enReviewStatus: 'PUBLISHED',
      };
    }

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

          // If published from a subpage, propagate shared chrome/links cleanly to published home revision
          if (pageKey !== 'home') {
            const homePub = await tx.siteLayoutRevision.findFirst({
              where: { pageKey: 'home', locale, status: 'PUBLISHED' },
              orderBy: { versionNumber: 'desc' },
            });
            if (homePub?.config && typeof homePub.config === 'object') {
              const homeMerged = this.mergeWithDefaultLayout(
                defaultLayout,
                homePub.config as any,
              );
              this.mergeSharedChromeIntoConfig(homeMerged, sharedDraft.config as any);
              await tx.siteLayoutRevision.update({
                where: { id: homePub.id },
                data: { config: homeMerged as any },
              });
            }
          }
        }
      }

      const templateKey = getLiveEditorTemplatePageKey(pageKey);
      if (parsed.publishTemplate !== false && templateKey && pageKey !== templateKey) {
        const tmplDraft = await tx.siteLayoutRevision.findFirst({
          where: { pageKey: templateKey, locale, status: 'DRAFT' },
          orderBy: { versionNumber: 'desc' },
        });
        if (tmplDraft) {
          const tmplLatest = await tx.siteLayoutRevision.findFirst({
            where: { pageKey: templateKey, locale },
            orderBy: { versionNumber: 'desc' },
          });
          await tx.siteLayoutRevision.updateMany({
            where: { pageKey: templateKey, locale, status: 'PUBLISHED' },
            data: { status: 'ARCHIVED' },
          });
          await tx.siteLayoutRevision.deleteMany({
            where: { pageKey: templateKey, locale, status: 'DRAFT' },
          });
          await tx.siteLayoutRevision.create({
            data: {
              pageKey: templateKey,
              locale,
              versionNumber: (tmplLatest?.versionNumber ?? 1) + 1,
              status: 'PUBLISHED',
              config: tmplDraft.config as any,
              summaryAr: `نشر تعديلات القالب (${templateKey})`,
              editedById: tmplDraft.editedById || actor.id,
              editedByName: tmplDraft.editedByName || actor.fullName,
              publishedById: actor.id,
              publishedByName: actor.fullName,
              publishedAt: new Date(),
            },
          });
        }
      }

      await this.syncSettingAndCmsInTx(tx, actor.id, pageKey, locale, finalConfig);
      if (finalConfig.assistant) {
        const curSetting = await tx.siteSetting.findUnique({ where: { key: 'muse_assistant' } }).catch(() => null);
        const norm = normalizeBilingualMuseAssistantSettings(curSetting?.value);
        const nextSide = {
          enabled: finalConfig.assistant.enabled !== false,
          buttonLabel:
            (locale === 'en'
              ? finalConfig.assistant.buttonLabelEn
              : finalConfig.assistant.buttonLabelAr) || norm[locale].buttonLabel,
          pageTitle:
            (locale === 'en'
              ? finalConfig.assistant.pageTitleEn
              : finalConfig.assistant.pageTitleAr) || norm[locale].pageTitle,
          museUrl: finalConfig.assistant.museUrl || norm[locale].museUrl,
          displayMode: finalConfig.assistant.displayMode || norm[locale].displayMode,
        };
        const updatedSettings = { ...norm, [locale]: nextSide };
        await tx.siteSetting.upsert({
          where: { key: 'muse_assistant' },
          update: { value: updatedSettings as any, updatedById: actor.id },
          create: { key: 'muse_assistant', value: updatedSettings as any, updatedById: actor.id },
        });
        await this.syncAssistantIntoRevisionsTx(tx, locale, buildLayoutAssistantFromSettings(updatedSettings, locale));
      }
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
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale, pageKey);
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
    const targetDefault = await this.buildDefaultLayoutFromCurrentCms(targetLocale, pageKey);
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
    const defaultLayout = await this.buildDefaultLayoutFromCurrentCms(locale, pageKey);
    const publishedRev =
      pageKey === 'home' || isBoslaPolicySlug(pageKey)
        ? await this.ensureBaselinePublishedRevision(pageKey, locale)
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

    const templateKey = getLiveEditorTemplatePageKey(pageKey);
    if (templateKey && templateKey !== pageKey) {
      const templatePub = await this.prisma.siteLayoutRevision
        .findFirst({
          where: { pageKey: templateKey, locale, status: 'PUBLISHED' },
          orderBy: { versionNumber: 'desc' },
        })
        .catch(() => null);
      const tCfg = (templatePub?.config as Record<string, any> | undefined) ?? undefined;
      if (tCfg) {
        layout.templateTextOverrides =
          (tCfg.templateTextOverrides as Record<string, string>) ||
          (tCfg.textOverrides as Record<string, string>) ||
          {};
      }
    }

    const sharedCfg = (sharedPublished?.config as Record<string, any> | undefined) ?? undefined;
    if (sharedCfg) {
      if (sharedCfg.sharedTextOverrides && typeof sharedCfg.sharedTextOverrides === 'object') {
        layout.sharedTextOverrides = sharedCfg.sharedTextOverrides;
      }
      if (sharedCfg.assistant) {
        layout.assistant = this.mergeWithDefaultLayout(defaultLayout, {
          assistant: sharedCfg.assistant,
        }).assistant;
      }
      if (pageKey !== 'home') {
        this.mergeSharedChromeIntoConfig(layout, sharedCfg);
      } else if (
        sharedPublished?.publishedAt &&
        publishedRev?.publishedAt &&
        sharedPublished.publishedAt > publishedRev.publishedAt
      ) {
        this.mergeSharedChromeIntoConfig(layout, sharedCfg);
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
        this.mergeSharedChromeIntoConfig(layout, hc);
        if (hc.assistant) {
          layout.assistant = this.mergeWithDefaultLayout(defaultLayout, {
            assistant: hc.assistant,
          }).assistant;
        }
      }
    }

    applyTextLimitsToLayout(layout);

    const i18nOverrides: Record<string, string> = {
      ...(layout.sharedTextOverrides || {}),
      ...(layout.templateTextOverrides || {}),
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
      publicOffers(this.prisma),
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
              approvalStatus: true,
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
      (t) => !t.instructorProfile || (t.instructorProfile.showOnHomepage && t.instructorProfile.approvalStatus === 'APPROVED'),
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
      coursesCount: p.coursesCount,
      pathsCount: p.pathsCount,
      diplomasCount: p.diplomasCount,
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

  private async syncAssistantIntoRevisionsTx(
    tx: any,
    locale: BoslaLocale,
    assistantCfg: LiveSiteAssistantConfig,
  ) {
    const targetPages = [LIVE_EDITOR_SHARED_PAGE_KEY, 'home', 'ask-sara'];
    const rows = await tx.siteLayoutRevision.findMany({
      where: {
        pageKey: { in: targetPages },
        locale,
        status: { in: ['PUBLISHED', 'DRAFT'] },
      },
      orderBy: { versionNumber: 'desc' },
    });
    const seen = new Set<string>();
    for (const r of rows) {
      const k = `${r.pageKey}:${r.status}`;
      if (seen.has(k)) continue;
      seen.add(k);
      const prevCfg = r.config && typeof r.config === 'object' ? (r.config as Record<string, any>) : {};
      await tx.siteLayoutRevision.update({
        where: { id: r.id },
        data: {
          config: { ...prevCfg, assistant: assistantCfg } as any,
        },
      });
    }
  }

  // ==========================================================================
  // SECTION 7B: MUSE AI ASSISTANT SETTINGS (BILINGUAL AR/EN + LIVE SYNC)
  // ==========================================================================

  async getMuseAssistantSettingsForAdmin(): Promise<{
    settings: BilingualMuseAssistantSettings;
    defaultUrl: string;
    embedNoticeAr: string;
    embedNoticeEn: string;
  }> {
    const row = await this.prisma.siteSetting
      .findUnique({ where: { key: 'muse_assistant' } })
      .catch(() => null);
    const settings = normalizeBilingualMuseAssistantSettings(row?.value);
    return {
      settings,
      defaultUrl: DEFAULT_MUSE_ASSISTANT_URL,
      embedNoticeAr:
        'تنبيه التضمين: روابط المشاركة العامة على muse.ai/s/... ترسل ترويسة frame-ancestors تمنع عرضها داخل iframe على مواقع أخرى؛ لذا يُنصح بوضع «فتح في نافذة جديدة» مع رابط المشاركة الحالي حتى يتوفر رابط تضمين رسمي من Muse. كما لا يرسل بوصلة أي بيانات طالب لـ Muse، وفي حال الرغبة بقصر المحادثة على المشتركين فقط يجب تفعيل التحكم بالوصول من إعدادات Muse نفسها.',
      embedNoticeEn:
        'Embed policy note: Muse public share links (muse.ai/s/...) send Content-Security-Policy frame-ancestors restrictions that block cross-site iframe rendering; "Open in new tab" works immediately while internal embed requires an official embeddable Muse URL. BOSLA sends zero student/course/session data to Muse; subscriber-only access control must be configured inside Muse.',
    };
  }

  async updateMuseAssistantSettings(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ip?: string,
  ) {
    const parsed = museAssistantSettingsUpdateSchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message || 'بيانات إعدادات مساعد Muse غير صالحة',
      );
    }
    const nextSettings = normalizeBilingualMuseAssistantSettings(parsed.data);

    await this.prisma.$transaction(async (tx) => {
      await tx.siteSetting.upsert({
        where: { key: 'muse_assistant' },
        update: { value: nextSettings as any, updatedById: actor.id },
        create: { key: 'muse_assistant', value: nextSettings as any, updatedById: actor.id },
      });
      await this.syncAssistantIntoRevisionsTx(
        tx,
        'ar',
        buildLayoutAssistantFromSettings(nextSettings, 'ar'),
      );
      await this.syncAssistantIntoRevisionsTx(
        tx,
        'en',
        buildLayoutAssistantFromSettings(nextSettings, 'en'),
      );
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_MUSE_ASSISTANT_UPDATED',
      entityType: 'SiteSetting',
      entityId: 'muse_assistant',
      metadata: {
        arEnabled: nextSettings.ar.enabled,
        arDisplayMode: nextSettings.ar.displayMode,
        enEnabled: nextSettings.en.enabled,
        enDisplayMode: nextSettings.en.displayMode,
      },
      ipAddress: ip,
    });

    return this.getMuseAssistantSettingsForAdmin();
  }

  // ==========================================================================
  // SECTION 8: ENCRYPTED PAYMOB CONFIGURATION (DELEGATED TO PaymentSettingsService)
  // ==========================================================================

  getPaymobConfigForAdmin() {
    return this.getPaymentSettingsService().getPaymobConfigForAdmin();
  }

  updatePaymobConfigForAdmin(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ip?: string,
  ) {
    return this.getPaymentSettingsService().updatePaymobConfigForAdmin(actor, rawBody, ip);
  }

  verifyPaymobConfigForAdmin(actor: AuthenticatedContextUser, ip?: string) {
    return this.getPaymentSettingsService().verifyPaymobConfigForAdmin(actor, ip);
  }
}
