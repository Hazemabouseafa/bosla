import { z } from 'zod';
import {
  sanitizeLiveEditorConfig,
  sanitizeLiveEditorHref,
  sanitizeLiveEditorMultilineString,
  sanitizeLiveEditorString,
} from './audit-helpers';
import {
  type BoslaLiveThemeConfig,
  type BoslaTypographyConfig,
  resolveBoslaThemeConfig,
  resolveBoslaTypographyConfig,
} from './theme';

export const LIVE_BUILTIN_SECTION_TYPES = [
  'hero',
  'courses',
  'pricing',
  'trainers',
  'testimonials',
  'partners',
  'faq',
  'contact',
] as const;

export const LIVE_CUSTOM_SECTION_TYPES = [
  'text_block',
  'media_text',
  'gallery',
  'video',
  'cta',
  'catalog_showcase',
] as const;

export const LIVE_SECTION_TYPES = [
  ...LIVE_BUILTIN_SECTION_TYPES,
  ...LIVE_CUSTOM_SECTION_TYPES,
] as const;

export type LiveSectionType = (typeof LIVE_SECTION_TYPES)[number];

/** Legacy sections deliberately removed in BOSLA redesign — never resurrect automatically. */
export const REMOVED_LEGACY_SECTION_IDS = new Set([
  'storytelling',
  'scene2',
  'pillars',
  'thesis',
  'elevation',
  'partner_apply',
  'careers',
]);

export const LIVE_EDITOR_TEXT_LIMITS = {
  badge: 80,
  title: 120,
  slogan: 140,
  subtitle: 340,
  body: 1600,
  ctaLabel: 60,
  shortLabel: 80,
  navLabel: 50,
  copyright: 200,
  tagline: 180,
  address: 200,
} as const;

export interface LiveSectionTemplateSpec {
  type: LiveSectionType;
  category: 'core' | 'editorial' | 'media' | 'catalog';
  singleton: boolean;
  canHide: boolean;
  lockedReasonAr?: string;
  lockedReasonEn?: string;
  canDeleteAdded: boolean;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  descriptionEn: string;
  defaultData: Record<string, any>;
}

export interface LiveSectionInstance {
  id: string;
  type: LiveSectionType;
  visible: boolean;
  singleton: boolean;
  lockedOrder?: boolean;
  data: Record<string, any>;
}

export const DEFAULT_MUSE_ASSISTANT_URL =
  'https://muse.ai/s/ms-d-sr-kdymy-bwsl-xfb710o0odtxf/R30DC0XKxIw6APpSTi-5jN3PZ2Qlt9MsRzW0PEf7alY';

export type MuseAssistantDisplayMode = 'NEW_TAB' | 'EMBED';

export interface MuseAssistantLocaleConfig {
  enabled: boolean;
  buttonLabel: string;
  pageTitle: string;
  museUrl: string;
  displayMode: MuseAssistantDisplayMode;
}

export interface BilingualMuseAssistantSettings {
  ar: MuseAssistantLocaleConfig;
  en: MuseAssistantLocaleConfig;
}

export interface LiveSiteAssistantConfig {
  enabled: boolean;
  buttonLabelAr: string;
  buttonLabelEn: string;
  pageTitleAr: string;
  pageTitleEn: string;
  museUrl: string;
  displayMode: MuseAssistantDisplayMode;
}

export const DEFAULT_MUSE_ASSISTANT_SETTINGS: BilingualMuseAssistantSettings = {
  ar: {
    enabled: true,
    buttonLabel: 'اسأل سارة',
    pageTitle: 'اسأل سارة',
    museUrl: DEFAULT_MUSE_ASSISTANT_URL,
    displayMode: 'NEW_TAB',
  },
  en: {
    enabled: true,
    buttonLabel: 'Ask Sara',
    pageTitle: 'Ask Sara',
    museUrl: DEFAULT_MUSE_ASSISTANT_URL,
    displayMode: 'NEW_TAB',
  },
};

/**
 * Strict Origin & URL validation for Muse AI share/embed URLs.
 * Allows ONLY HTTPS URLs on exact `muse.ai` or `*.muse.ai` hosts without HTML or credentials.
 */
export function validateMuseAssistantUrl(rawUrl: string): {
  valid: boolean;
  normalizedUrl?: string;
  errorAr?: string;
  errorEn?: string;
} {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return {
      valid: false,
      errorAr: 'رابط المساعد على Muse مطلوب.',
      errorEn: 'Muse assistant URL is required.',
    };
  }
  if (/[<>]/.test(trimmed)) {
    return {
      valid: false,
      errorAr: 'أدخل رابط URL مباشر من muse.ai فقط — لا تلصق كود HTML أو <iframe>.',
      errorEn: 'Enter a direct muse.ai HTTPS URL only — do not paste HTML or <iframe> markup.',
    };
  }
  try {
    const parsed = new URL(trimmed);
    const originGlobal = (globalThis as { Origin?: { from?: (v: unknown) => { isSameSite?: (o: unknown) => boolean } } }).Origin;
    if (originGlobal && typeof originGlobal.from === 'function') {
      const candidateOrigin = originGlobal.from(trimmed);
      const trustedMuseOrigin = originGlobal.from('https://muse.ai');
      if (typeof candidateOrigin?.isSameSite === 'function' && !candidateOrigin.isSameSite(trustedMuseOrigin)) {
        return {
          valid: false,
          errorAr: 'يجب أن يكون الرابط على النطاق المعتمد muse.ai عبر HTTPS.',
          errorEn: 'URL must use HTTPS on the trusted muse.ai domain.',
        };
      }
    }
    if (parsed.origin === 'null' || parsed.protocol !== 'https:') {
      return {
        valid: false,
        errorAr: 'يجب أن يبدأ رابط Muse ببروتوكول https:// الآمن.',
        errorEn: 'Muse assistant URL must use https://.',
      };
    }
    if (parsed.username || parsed.password) {
      return {
        valid: false,
        errorAr: 'غير مسموح ببيانات اعتماد داخل رابط URL.',
        errorEn: 'Credentials are not allowed inside the URL.',
      };
    }
    const host = parsed.hostname.toLowerCase();
    if (host !== 'muse.ai' && !host.endsWith('.muse.ai')) {
      return {
        valid: false,
        errorAr: 'النطاق المعتمد للرابط هو muse.ai أو نطاقاته الفرعية فقط.',
        errorEn: 'Only muse.ai (or *.muse.ai) hosts are permitted.',
      };
    }
    if (!parsed.pathname || parsed.pathname === '/') {
      return {
        valid: false,
        errorAr: 'أدخل رابط المساعد الكامل من Muse (مثال: https://muse.ai/s/...).',
        errorEn: 'Provide the full Muse assistant URL (e.g. https://muse.ai/s/...).',
      };
    }
    return { valid: true, normalizedUrl: parsed.toString() };
  } catch {
    return {
      valid: false,
      errorAr: 'صيغة رابط Muse غير صالحة.',
      errorEn: 'Invalid Muse URL format.',
    };
  }
}

export const museAssistantUrlSchema = z
  .string()
  .trim()
  .max(1000, 'الرابط طويل جداً')
  .superRefine((val, ctx) => {
    const check = validateMuseAssistantUrl(val);
    if (!check.valid) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.errorAr || 'رابط Muse غير صالح',
      });
    }
  })
  .transform((val) => validateMuseAssistantUrl(val).normalizedUrl || val.trim());

export const museAssistantLocaleSchema = z.object({
  enabled: z.boolean(),
  buttonLabel: z.string().trim().min(1, 'نص الزر مطلوب').max(60, 'نص الزر طويل جداً'),
  pageTitle: z.string().trim().min(1, 'عنوان الصفحة مطلوب').max(120, 'عنوان الصفحة طويل جداً'),
  museUrl: museAssistantUrlSchema,
  displayMode: z.enum(['NEW_TAB', 'EMBED']),
});

export const museAssistantSettingsUpdateSchema = z.object({
  ar: museAssistantLocaleSchema,
  en: museAssistantLocaleSchema,
});

export function normalizeBilingualMuseAssistantSettings(
  raw: unknown,
): BilingualMuseAssistantSettings {
  const input = raw && typeof raw === 'object' ? (raw as Record<string, any>) : {};
  const normalizeSide = (
    sideRaw: unknown,
    fallback: MuseAssistantLocaleConfig,
  ): MuseAssistantLocaleConfig => {
    const obj = sideRaw && typeof sideRaw === 'object' ? (sideRaw as Record<string, any>) : {};
    const urlCheck = validateMuseAssistantUrl(typeof obj.museUrl === 'string' ? obj.museUrl : '');
    return {
      enabled: typeof obj.enabled === 'boolean' ? obj.enabled : fallback.enabled,
      buttonLabel:
        typeof obj.buttonLabel === 'string' && sanitizeLiveEditorString(obj.buttonLabel)
          ? sanitizeLiveEditorString(obj.buttonLabel).slice(0, 60)
          : fallback.buttonLabel,
      pageTitle:
        typeof obj.pageTitle === 'string' && sanitizeLiveEditorString(obj.pageTitle)
          ? sanitizeLiveEditorString(obj.pageTitle).slice(0, 120)
          : fallback.pageTitle,
      museUrl: urlCheck.valid && urlCheck.normalizedUrl ? urlCheck.normalizedUrl : fallback.museUrl,
      displayMode:
        obj.displayMode === 'EMBED' || obj.displayMode === 'NEW_TAB'
          ? obj.displayMode
          : fallback.displayMode,
    };
  };

  return {
    ar: normalizeSide(input.ar, DEFAULT_MUSE_ASSISTANT_SETTINGS.ar),
    en: normalizeSide(input.en, DEFAULT_MUSE_ASSISTANT_SETTINGS.en),
  };
}

export function buildLayoutAssistantFromSettings(
  settings: BilingualMuseAssistantSettings,
  locale: 'ar' | 'en',
): LiveSiteAssistantConfig {
  const primary = locale === 'en' ? settings.en : settings.ar;
  return {
    enabled: primary.enabled,
    buttonLabelAr: settings.ar.buttonLabel,
    buttonLabelEn: settings.en.buttonLabel,
    pageTitleAr: settings.ar.pageTitle,
    pageTitleEn: settings.en.pageTitle,
    museUrl: primary.museUrl,
    displayMode: primary.displayMode,
  };
}

export interface LiveSiteHeaderConfig {
  brandNameAr: string;
  brandNameEn: string;
  primaryCtaLabelAr: string;
  primaryCtaLabelEn: string;
  primaryCtaHref: string;
  loginHref?: string;
  navCoursesHref?: string;
  navPricingHref?: string;
  navTrainersHref?: string;
  navPartnersHref?: string;
  navContactHref?: string;
  navCareersHref?: string;
  loginLabelAr: string;
  loginLabelEn: string;
  navCoursesLabelAr: string;
  navCoursesLabelEn: string;
  navPricingLabelAr: string;
  navPricingLabelEn: string;
  navTrainersLabelAr: string;
  navTrainersLabelEn: string;
  navPartnersLabelAr: string;
  navPartnersLabelEn: string;
  navContactLabelAr: string;
  navContactLabelEn: string;
  navCareersLabelAr: string;
  navCareersLabelEn: string;
  announcementEnabled: boolean;
  announcementAr: string;
  announcementEn: string;
  navInitialized?: boolean;
  navGroups?: LiveHeaderNavGroup[];
  navItems?: LiveHeaderNavItem[];
}

export interface LiveHeaderNavGroup {
  id: string;
  labelAr: string;
  labelEn: string;
  visible: boolean;
  order: number;
}

export interface LiveHeaderNavItem {
  id: string;
  groupId: string | null;
  linkId?: string;
  labelAr: string;
  labelEn: string;
  hrefAr: string;
  hrefEn: string;
  visible: boolean;
  order: number;
}

export interface LiveSiteFooterConfig {
  copyrightAr: string;
  copyrightEn: string;
  taglineAr: string;
  taglineEn: string;
  portalLabelAr: string;
  portalLabelEn: string;
  exploreLabelAr: string;
  exploreLabelEn: string;
  policiesHeadingAr: string;
  policiesHeadingEn: string;
  verifyLabelAr: string;
  verifyLabelEn: string;
  verifyHref: string;
  careersLabelAr: string;
  careersLabelEn: string;
  careersHref: string;
  privacyLabelAr: string;
  privacyLabelEn: string;
  termsLabelAr: string;
  termsLabelEn: string;
  returnRefundLabelAr?: string;
  returnRefundLabelEn?: string;
  supportLabelAr: string;
  supportLabelEn: string;
  bottomNoteAr: string;
  bottomNoteEn: string;
}

export interface LiveSiteLayoutConfig {
  schemaVersion: number;
  sectionOrder: string[];
  deletedSectionIds: string[];
  sections: LiveSectionInstance[];
  header: LiveSiteHeaderConfig;
  assistant?: LiveSiteAssistantConfig;
  hero: {
    visible: boolean;
    badgeAr: string;
    badgeEn: string;
    titleAr: string;
    titleEn: string;
    sloganAr: string;
    sloganEn: string;
    subtitleAr: string;
    subtitleEn: string;
    primaryCtaLabelAr: string;
    primaryCtaLabelEn: string;
    primaryCtaHref: string;
    secondaryCtaLabelAr: string;
    secondaryCtaLabelEn: string;
    secondaryCtaHref: string;
    scrollHintAr: string;
    scrollHintEn: string;
    backgroundDesktopUrl: string;
    backgroundMobileUrl: string;
    heroImage1Url: string;
    heroImage2Url: string;
    heroVideoDesktopUrl: string;
    heroVideoMobileUrl: string;
    posterAltAr: string;
    posterAltEn: string;
    fitMode: 'cover' | 'contain';
    focalX: number;
    focalY: number;
  };
  courses: {
    visible: boolean;
    badgeAr: string;
    badgeEn: string;
    titleAr: string;
    titleEn: string;
    subtitleAr: string;
    subtitleEn: string;
    coursesTabAr: string;
    coursesTabEn: string;
    pathsTabAr: string;
    pathsTabEn: string;
    diplomasTabAr: string;
    diplomasTabEn: string;
    ctaLabelAr: string;
    ctaLabelEn: string;
    selectedCourseIds: string[];
  };
  pricing: {
    visible: boolean;
    badgeAr: string;
    badgeEn: string;
    titleAr: string;
    titleEn: string;
    subtitleAr: string;
    subtitleEn: string;
    featuredBadgeAr: string;
    featuredBadgeEn: string;
    ctaLabelAr: string;
    ctaLabelEn: string;
    featuredPlanId: string;
    orderedPlanIds: string[];
  };
  trainers: {
    visible: boolean;
    badgeAr: string;
    badgeEn: string;
    titleAr: string;
    titleEn: string;
    subtitleAr: string;
    subtitleEn: string;
    selectedInstructorIds: string[];
    autoSpeedSeconds: number;
  };
  testimonials: {
    visible: boolean;
    badgeAr: string;
    badgeEn: string;
    titleAr: string;
    titleEn: string;
    subtitleAr: string;
    subtitleEn: string;
  };
  partners: {
    visible: boolean;
    badgeAr: string;
    badgeEn: string;
    titleAr: string;
    titleEn: string;
    subtitleAr: string;
    subtitleEn: string;
    ctaLabelAr: string;
    ctaLabelEn: string;
    ctaHref: string;
  };
  careers: {
    visible: boolean;
    titleAr: string;
    titleEn: string;
    subtitleAr: string;
    subtitleEn: string;
    navLabelAr: string;
    navLabelEn: string;
  };
  faq: {
    visible: boolean;
    badgeAr: string;
    badgeEn: string;
    titleAr: string;
    titleEn: string;
    subtitleAr: string;
    subtitleEn: string;
  };
  social: {
    facebookUrl: string;
    youtubeUrl: string;
    linkedinUrl: string;
    instagramUrl: string;
    xUrl: string;
  };
  contact: {
    visible: boolean;
    badgeAr: string;
    badgeEn: string;
    titleAr: string;
    titleEn: string;
    subtitleAr: string;
    subtitleEn: string;
    whatsappLabelAr: string;
    whatsappLabelEn: string;
    emailLabelAr: string;
    emailLabelEn: string;
    phoneLabelAr: string;
    phoneLabelEn: string;
    addressLabelAr: string;
    addressLabelEn: string;
    whatsapp: string;
    email: string;
    phone: string;
    addressAr: string;
    addressEn: string;
    portalCtaTitleAr: string;
    portalCtaTitleEn: string;
    portalCtaSubtitleAr: string;
    portalCtaSubtitleEn: string;
    portalCtaButtonAr: string;
    portalCtaButtonEn: string;
  };
  footer: LiveSiteFooterConfig;
  typography: BoslaTypographyConfig;
  theme: BoslaLiveThemeConfig;
  seo?: {
    titleAr?: string;
    titleEn?: string;
    descriptionAr?: string;
    descriptionEn?: string;
  };
  pageHero?: {
    badgeAr?: string;
    badgeEn?: string;
    titleAr?: string;
    titleEn?: string;
    subtitleAr?: string;
    subtitleEn?: string;
    primaryCtaLabelAr?: string;
    primaryCtaLabelEn?: string;
    primaryCtaHref?: string;
    imageUrl?: string;
    altAr?: string;
    altEn?: string;
    focalX?: number;
    focalY?: number;
  };
  /** Editable policy page document content stored independently per locale revision & synced to CmsPage */
  policyContent?: {
    titleAr?: string;
    titleEn?: string;
    bodyAr?: string;
    bodyEn?: string;
    enReviewStatus?: 'PENDING_REVIEW' | 'PUBLISHED';
  };
  textOverrides?: Record<string, string>;
  sharedTextOverrides?: Record<string, string>;
  templateTextOverrides?: Record<string, string>;
  /** Editorial link destination overrides keyed by stable linkId (per page & locale revision) */
  links?: Record<string, string>;
  /** Documented canonical origins keyed by stable linkId (never overwritten on subsequent edits) */
  linkOrigins?: Record<string, string>;
  /** Legacy customized linkIds lacking a documented origin (displays explicit undocumented notice) */
  legacyMissingOriginIds?: string[];
  pageOverrides: Record<
    string,
    {
      titleAr?: string;
      titleEn?: string;
      subtitleAr?: string;
      subtitleEn?: string;
      badgeAr?: string;
      badgeEn?: string;
      ctaLabelAr?: string;
      ctaLabelEn?: string;
      ctaHref?: string;
    }
  >;
}

export const LIVE_EDITOR_SHARED_PAGE_KEY = '__shared__';

export const LIVE_EDITOR_PAGE_LABELS: Readonly<
  Record<string, { labelAr: string; labelEn: string }>
> = {
  home: { labelAr: 'الصفحة الرئيسية', labelEn: 'Homepage' },
  courses: { labelAr: 'كتالوج الكورسات', labelEn: 'Courses Catalog' },
  'course-detail': { labelAr: 'تفاصيل الكورس', labelEn: 'Course Detail' },
  'learning-paths': { labelAr: 'المسارات التعليمية', labelEn: 'Learning Paths' },
  'learning-path-detail': { labelAr: 'تفاصيل المسار', labelEn: 'Learning Path Detail' },
  diplomas: { labelAr: 'الدبلومات المعتمدة', labelEn: 'Accredited Diplomas' },
  'diploma-detail': { labelAr: 'تفاصيل الدبلومة', labelEn: 'Diploma Detail' },
  pricing: { labelAr: 'الباقات والأسعار', labelEn: 'Pricing & Plans' },
  events: { labelAr: 'الفعاليات الحضورية', labelEn: 'Offline Events' },
  'event-detail': { labelAr: 'تفاصيل الفعالية', labelEn: 'Event Detail' },
  instructors: { labelAr: 'المدربون والخبراء', labelEn: 'Instructors' },
  teaching: { labelAr: 'درّب مع بوصلة (/teaching)', labelEn: 'Teach with BOSLA (/teaching)' },
  'instructor-profile': { labelAr: 'ملف المدرب', labelEn: 'Instructor Profile' },
  partners: { labelAr: 'شركاء النجاح', labelEn: 'Success Partners' },
  'partner-apply': { labelAr: 'طلب شراكة', labelEn: 'Partner Application' },
  careers: { labelAr: 'الوظائف والفرص', labelEn: 'Careers' },
  'career-detail': { labelAr: 'تفاصيل الوظيفة', labelEn: 'Career Vacancy Detail' },
  about: { labelAr: 'عن الأكاديمية', labelEn: 'About BOSLA' },
  'ask-sara': { labelAr: 'اسأل سارة (المساعد الذكي)', labelEn: 'Ask Sara (AI Assistant)' },
  contact: { labelAr: 'تواصل معنا', labelEn: 'Contact Us' },
  privacy: { labelAr: 'سياسة الخصوصية', labelEn: 'Privacy Policy' },
  terms: { labelAr: 'الشروط والأحكام', labelEn: 'Terms of Service' },
  'return-refund': { labelAr: 'سياسة الاستبدال والاسترجاع', labelEn: 'Return & Refund Policy' },
  'certificates-verify': { labelAr: 'التحقق من الشهادات', labelEn: 'Certificate Verification' },
  cart: { labelAr: 'سلة المشتريات', labelEn: 'Shopping Cart' },
  community: { labelAr: 'المجتمع والنقاشات', labelEn: 'Community' },
  'course-community': { labelAr: 'مجتمع الكورس', labelEn: 'Course Community' },
  login: { labelAr: 'تسجيل الدخول', labelEn: 'Sign In' },
  register: { labelAr: 'إنشاء حساب', labelEn: 'Create Account' },
  recovery: { labelAr: 'استرداد الحساب', labelEn: 'Account Recovery' },
  student: { labelAr: 'بوابة المتدرب', labelEn: 'Student Portal' },
  'student-settings': { labelAr: 'إعدادات المتدرب', labelEn: 'Student Settings' },
  instructor: { labelAr: 'بوابة المدرب', labelEn: 'Instructor Portal' },
  'instructor-courses': { labelAr: 'كورسات المدرب', labelEn: 'Instructor Courses' },
  'instructor-videos': { labelAr: 'مكتبة فيديو المدرب', labelEn: 'Instructor Videos' },
  seller: { labelAr: 'بوابة المسوق', labelEn: 'Affiliate Portal' },
  org: { labelAr: 'بوابة المؤسسة', labelEn: 'Enterprise Portal' },
  support: { labelAr: 'مركز الدعم', labelEn: 'Support Desk' },
  notifications: { labelAr: 'مركز الإشعارات', labelEn: 'Notifications' },
  'learn-player': { labelAr: 'مشغل الدروس', labelEn: 'Lesson Player' },
  'referral-landing': { labelAr: 'صفحة الإحالة', labelEn: 'Referral Landing' },
  admin: { labelAr: 'لوحة الإدارة', labelEn: 'Admin Console' },
};

export function normalizeLiveEditorPageKey(raw?: string | null): string {
  const clean = (raw || '')
    .split(/[?#]/)[0]
    .trim()
    .replace(/^\/+|\/+$/g, '')
    .toLowerCase();
  if (!clean || clean === 'home') return 'home';
  if (clean === LIVE_EDITOR_SHARED_PAGE_KEY) return LIVE_EDITOR_SHARED_PAGE_KEY;
  if (/^(course|learn):[a-z0-9_-]{1,80}$/.test(clean)) return clean;
  if (/^courses\/[^/]+\/community$/.test(clean)) return 'course-community';
  if (/^courses\/[^/]+$/.test(clean)) {
    const courseSlug = clean.slice('courses/'.length).replace(/[^a-z0-9_-]/g, '-').slice(0, 80);
    return courseSlug ? `course:${courseSlug}` : 'course-detail';
  }
  if (/^learning-paths\/[^/]+$/.test(clean)) return 'learning-path-detail';
  if (/^diplomas\/[^/]+$/.test(clean)) return 'diploma-detail';
  if (/^events\/[^/]+$/.test(clean)) return 'event-detail';
  if (/^careers\/[^/]+$/.test(clean)) return 'career-detail';
  if (/^instructors\/[^/]+$/.test(clean)) return 'instructor-profile';
  if (/^learn\/[^/]+$/.test(clean)) {
    const learnSlug = clean.slice('learn/'.length).replace(/[^a-z0-9_-]/g, '-').slice(0, 80);
    return learnSlug ? `learn:${learnSlug}` : 'learn-player';
  }
  if (/^r\/[^/]+$/.test(clean)) return 'referral-landing';
  if (clean === 'certificates/verify') return 'certificates-verify';
  if (clean === 'student/settings') return 'student-settings';
  if (clean === 'instructor/courses') return 'instructor-courses';
  if (clean === 'instructor/videos') return 'instructor-videos';
  if (clean.startsWith('admin')) return 'admin';
  const slug = clean.replace(/\//g, '-').replace(/[^a-z0-9_-]/g, '');
  if (slug.length >= 2 && slug.length <= 80) return slug;
  return 'home';
}

export function getLiveEditorTemplatePageKey(pageKey: string): 'course-detail' | 'learn-player' | null {
  const normalized = normalizeLiveEditorPageKey(pageKey);
  if (normalized === 'course-detail' || normalized.startsWith('course:')) return 'course-detail';
  if (normalized === 'learn-player' || normalized.startsWith('learn:')) return 'learn-player';
  return null;
}

export function getLiveEditorPageLabel(pageKey: string, locale: 'ar' | 'en' = 'ar'): string {
  const normalized = normalizeLiveEditorPageKey(pageKey);
  if (normalized.startsWith('course:')) {
    const slug = normalized.slice(7);
    return locale === 'en' ? `Course: ${slug}` : `الكورس: ${slug}`;
  }
  if (normalized.startsWith('learn:')) {
    const slug = normalized.slice(6);
    return locale === 'en' ? `Lesson: ${slug}` : `الدرس: ${slug}`;
  }
  const meta = LIVE_EDITOR_PAGE_LABELS[normalized];
  if (meta) return locale === 'en' ? meta.labelEn : meta.labelAr;
  return normalized;
}

export const LIVE_SECTION_TEMPLATE_REGISTRY: Readonly<
  Record<LiveSectionType, LiveSectionTemplateSpec>
> = {
  hero: {
    type: 'hero',
    category: 'core',
    singleton: true,
    canHide: false,
    lockedReasonAr: 'قسم أساسي إلزامي: يدير بوابة الدخول المتحركة (GSAP ScrollTrigger) وأول شاشة على الرئيسية.',
    lockedReasonEn: 'Required core stage: anchors the primary entrance animation (GSAP ScrollTrigger) above the fold.',
    canDeleteAdded: false,
    labelAr: 'واجهة الافتتاح وفيديو السكرول (Hero)',
    labelEn: 'Scroll-Driven Hero Entrance',
    descriptionAr: 'قسم فريد مرتبط بحركة فتح البوابة والـ GSAP ScrollTrigger — لا يمكن إخفاؤه أو تكراره.',
    descriptionEn: 'Unique portal stage pinned with scroll video choreography; cannot be hidden or duplicated.',
    defaultData: {},
  },
  courses: {
    type: 'courses',
    category: 'catalog',
    singleton: false,
    canHide: true,
    canDeleteAdded: false,
    labelAr: 'الكورسات والمسارات والدبلومات',
    labelEn: 'Courses, Paths & Diplomas Showcase',
    descriptionAr: 'يقرأ البرامج المعتمدة وأسعارها الحقيقية مباشرة من قاعدة البيانات.',
    descriptionEn: 'Reads published programs and authentic pricing directly from the catalog database.',
    defaultData: {
      badgeAr: 'الكتالوج التعليمي',
      badgeEn: 'Accredited Catalog',
      titleAr: 'البرامج والكورسات التطبيقية المعتمدة',
      titleEn: 'Applied Courses, Paths & Diplomas',
      subtitleAr:
        'مناهج تطبيقية منشورة ومعتمدة من خبراء الميدان في الدواجن والطب البيطري والتغذية والأجريبيزنس.',
      subtitleEn:
        'Field-tested programs across poultry production, veterinary diagnostics, nutrition, and agribusiness.',
    },
  },
  pricing: {
    type: 'pricing',
    category: 'catalog',
    singleton: true,
    canHide: true,
    canDeleteAdded: false,
    labelAr: 'باقات العضوية والأسعار',
    labelEn: 'Membership Plans & Pricing',
    descriptionAr: 'يقرأ باقات العضوية الرسمية وأسعارها بالجنيه من قاعدة البيانات.',
    descriptionEn: 'Displays live membership tiers and database-governed EGP pricing.',
    defaultData: {
      badgeAr: 'العضوية الشاملة',
      badgeEn: 'Membership Plans',
      titleAr: 'الباقات والأسعار',
      titleEn: 'Plans & Pricing',
      subtitleAr: 'اختر باقة العضوية المناسبة لمسارك المهني مع وصول كامل للكورسات المشمولة.',
      subtitleEn: 'Select the membership plan tailored to your veterinary or agribusiness career.',
    },
  },
  trainers: {
    type: 'trainers',
    category: 'catalog',
    singleton: false,
    canHide: true,
    canDeleteAdded: false,
    labelAr: 'نخبة المدربين وخبراء الميدان',
    labelEn: 'Instructors & Field Experts',
    descriptionAr: 'يعرض سجل المدربين المعتمدين للعرض على الرئيسية.',
    descriptionEn: 'Renders verified homepage instructor profiles from the faculty directory.',
    defaultData: {
      badgeAr: 'الهيئة التدريبية',
      badgeEn: 'Expert Faculty',
      titleAr: 'نخبة المدربين وخبراء الميدان',
      titleEn: 'Field Instructors & Advisors',
      subtitleAr: 'تعلّم مباشرة من استشاريين وقيادات تشغيلية يقودون مواقع الإنتاج والأجريبيزنس.',
      subtitleEn: 'Learn directly from practicing consultants and operational leaders.',
    },
  },
  testimonials: {
    type: 'testimonials',
    category: 'editorial',
    singleton: false,
    canHide: true,
    canDeleteAdded: false,
    labelAr: 'آراء وتجارب المتدربين',
    labelEn: 'Student Testimonials',
    descriptionAr: 'آراء وتجارب الخريجين في الميدان مع إمكانية تكراره بقسم مخصص.',
    descriptionEn: 'Verified alumni stories and field outcomes; duplicable with custom highlights.',
    defaultData: {
      badgeAr: 'أثر حقيقي',
      badgeEn: 'Graduate Impact',
      titleAr: 'تجارب المتدربين وخريجي بوصلة',
      titleEn: 'Graduate Experiences',
      subtitleAr: 'آراء حقيقية لخريجين طبقوا مناهج الأكاديمية في مواقع عملهم.',
      subtitleEn: 'Authentic stories from trainees applying BOSLA protocols in the field.',
      customItems: [],
    },
  },
  partners: {
    type: 'partners',
    category: 'editorial',
    singleton: false,
    canHide: true,
    canDeleteAdded: false,
    labelAr: 'شركاء النجاح والأعمال',
    labelEn: 'Success Partners',
    descriptionAr: 'شركاء التدريب والقطاع البيطري والزراعي مع زر الانضمام كشريك.',
    descriptionEn: 'Corporate training partners showcase with customizable Join as Partner CTA.',
    defaultData: {
      badgeAr: 'شراكات القطاع',
      badgeEn: 'Industry Partners',
      titleAr: 'شركاؤنا في التدريب وقطاع الأعمال',
      titleEn: 'Training & Agribusiness Partners',
      subtitleAr: 'مؤسسات وشركات رائدة تثق في مخرجات بوصلة التطبيقية.',
      subtitleEn: 'Leading organizations trusting BOSLA’s field-ready talent pipeline.',
      ctaLabelAr: 'انضم كشريك نجاح',
      ctaLabelEn: 'Become a Success Partner',
      ctaHref: '/partner-apply',
    },
  },
  faq: {
    type: 'faq',
    category: 'editorial',
    singleton: false,
    canHide: true,
    canDeleteAdded: false,
    labelAr: 'الأسئلة الشائعة',
    labelEn: 'Frequently Asked Questions',
    descriptionAr: 'أسئلة وأجوبة مرنة بالعربية والإنجليزية (من السجل العام أو مخصصة لهذا القسم).',
    descriptionEn: 'Collapsible Q&A items sourced from CMS FAQs or custom per-section questions.',
    defaultData: {
      badgeAr: 'استفسارات متكررة',
      badgeEn: 'FAQ',
      titleAr: 'الأسئلة الشائعة',
      titleEn: 'Frequently Asked Questions',
      subtitleAr: 'إجابات واضحة حول نظام الدراسة والشهادات والاشتراكات.',
      subtitleEn: 'Clear answers about curriculum structure, certificates, and memberships.',
      items: [],
    },
  },
  contact: {
    type: 'contact',
    category: 'core',
    singleton: true,
    canHide: true,
    canDeleteAdded: false,
    labelAr: 'قنوات التواصل والدخول المباشر',
    labelEn: 'Contact & Portal Access',
    descriptionAr: 'بيانات التواصل الرسمية وروابط البوابات الرئيسية.',
    descriptionEn: 'Official contact channels and quick portal access band.',
    defaultData: {},
  },
  text_block: {
    type: 'text_block',
    category: 'editorial',
    singleton: false,
    canHide: true,
    canDeleteAdded: true,
    labelAr: 'عنوان ونص تحريري',
    labelEn: 'Editorial Heading & Text',
    descriptionAr: 'قسم نظيف يحتوي شارة، عنوان، فقرة وصفية، وزر اختياري.',
    descriptionEn: 'Clean editorial block with badge, heading, multi-line body copy, and optional CTA.',
    defaultData: {
      badgeAr: 'رؤية أكاديمية',
      badgeEn: 'Academy Note',
      titleAr: 'من المعرفة إلى التطبيق الفوري',
      titleEn: 'From Theory to Field Execution',
      subtitleAr: 'منهجية تطبيقية متدرجة مصممة لبيئات العمل البيطرية والزراعية الحديثة.',
      subtitleEn: 'A structured applied methodology tailored to modern veterinary and agribusiness teams.',
      bodyAr:
        'نربط بين التشخيص الميداني، اقتصاديات التشغيل، وبرامج التأهيل المعتمدة لرفع كفاءة الكوادر والمنشآت.',
      bodyEn:
        'We connect field diagnostics, farm economics, and accredited training to elevate operational readiness.',
      ctaLabelAr: 'استعرض البرامج',
      ctaLabelEn: 'Explore Programs',
      ctaHref: '/courses',
      align: 'start',
    },
  },
  media_text: {
    type: 'media_text',
    category: 'media',
    singleton: false,
    canHide: true,
    canDeleteAdded: true,
    labelAr: 'صورة ونص تفاعلي',
    labelEn: 'Image & Story Split',
    descriptionAr: 'تخطيط ثنائي العمود يجمع صورة عالية الجودة مع عنوان ونص وزر.',
    descriptionEn: 'Balanced two-column showcase pairing an academy image with editorial copy and CTA.',
    defaultData: {
      badgeAr: 'تأهيل ميداني',
      badgeEn: 'Field Training',
      titleAr: 'تدريب عملي داخل بيئات الإنتاج الحقيقية',
      titleEn: 'Practical Training Inside Production Environments',
      bodyAr:
        'برامج مصممة لتقليص الفجوة بين الدراسة الأكاديمية ومتطلبات الإدارة والتشغيل اليومي.',
      bodyEn:
        'Designed to close the gap between academic study and real-world operational leadership.',
      imageUrl: '/images/homepage-threshold/hero-scene1-desktop.webp',
      altAr: 'فريق متدربي أكاديمية بوصلة في الموقع الميداني',
      altEn: 'BOSLA Academy trainees on site',
      imageSide: 'end',
      ctaLabelAr: 'ابدأ التعلم',
      ctaLabelEn: 'Start Learning',
      ctaHref: '/courses',
    },
  },
  gallery: {
    type: 'gallery',
    category: 'media',
    singleton: false,
    canHide: true,
    canDeleteAdded: true,
    labelAr: 'معرض صور ميداني',
    labelEn: 'Media Gallery',
    descriptionAr: 'شبكة صور متناسقة بأبعاد موحدة مع تسميات اختيارية.',
    descriptionEn: 'Responsive 3-column photo grid with optional bilingual captions.',
    defaultData: {
      badgeAr: 'من الميدان',
      badgeEn: 'Field Gallery',
      titleAr: 'لقطات من مواقع التدريب والتطبيق',
      titleEn: 'Inside BOSLA Field & Lab Sessions',
      subtitleAr: 'تغطية مرئية لأنشطة المختبر، العنابر، والتخطيط التشغيلي.',
      subtitleEn: 'Snapshots from diagnostics labs, production halls, and farm planning.',
      items: [
        {
          imageUrl: '/images/homepage-threshold/scene2-lab-core.webp',
          captionAr: 'معمل التشخيص وضبط الجودة',
          captionEn: 'Diagnostics & Quality Lab',
        },
        {
          imageUrl: '/images/homepage-threshold/scene3-poultry-hall.webp',
          captionAr: 'هندسة العنابر والإنتاج الداجني',
          captionEn: 'Poultry House Engineering',
        },
        {
          imageUrl: '/images/homepage-threshold/scene6-command-bridge.webp',
          captionAr: 'إدارة المنشآت والتخطيط التجاري',
          captionEn: 'Agribusiness Management',
        },
      ],
    },
  },
  video: {
    type: 'video',
    category: 'media',
    singleton: false,
    canHide: true,
    canDeleteAdded: true,
    labelAr: 'عرض فيديو تعريفي',
    labelEn: 'Featured Video Block',
    descriptionAr: 'قسم فيديو ترويجي أو تعريفي مع صورة غلاف آمنة وخيار التشغيل المرن.',
    descriptionEn: 'Promotional or walkthrough video block with poster fallback and reduced-motion support.',
    defaultData: {
      badgeAr: 'نظرة عن قرب',
      badgeEn: 'Inside BOSLA',
      titleAr: 'جولة داخل تجربة الدراسة في بوصلة',
      titleEn: 'Inside the BOSLA Learning Experience',
      subtitleAr: 'تعرّف على بيئة التعلم الميدانية وكيفية متابعة تقدمك وشهاداتك.',
      subtitleEn: 'See how field video modules, labs, and verified credentials work together.',
      videoUrl: '/videos/bosla-door-hero-desktop.mp4?v=20261202',
      posterUrl: '/images/homepage/bosla-door-poster-desktop.webp?v=20261202',
      ctaLabelAr: 'ابدأ رحلتك الآن',
      ctaLabelEn: 'Start Your Journey',
      ctaHref: '/register',
    },
  },
  cta: {
    type: 'cta',
    category: 'editorial',
    singleton: false,
    canHide: true,
    canDeleteAdded: true,
    labelAr: 'دعوة لاتخاذ إجراء (CTA)',
    labelEn: 'Call To Action Banner',
    descriptionAr: 'شريط تركيز مباشر لحث الزائر على التسجيل أو استعراض الباقات.',
    descriptionEn: 'Focused conversion banner with dual primary and secondary CTAs.',
    defaultData: {
      badgeAr: 'خطوتك التالية',
      badgeEn: 'Next Step',
      titleAr: 'جاهز لبدء مسارك المهني مع بوصلة؟',
      titleEn: 'Ready to Advance Your Career with BOSLA?',
      subtitleAr: 'انضم الآن وابدأ بالكورسات التأسيسية المعتمدة أو اختر باقة العضوية الشاملة.',
      subtitleEn: 'Join today with accredited foundation courses or an all-access membership.',
      primaryLabelAr: 'إنشاء حساب',
      primaryLabelEn: 'Create Account',
      primaryHref: '/register',
      secondaryLabelAr: 'تصفح الباقات',
      secondaryLabelEn: 'View Pricing',
      secondaryHref: '/pricing',
    },
  },
  catalog_showcase: {
    type: 'catalog_showcase',
    category: 'catalog',
    singleton: false,
    canHide: true,
    canDeleteAdded: true,
    labelAr: 'عرض محتوى الكتالوج (مختار)',
    labelEn: 'Curated Catalog Block',
    descriptionAr: 'يعرض الكورسات أو المسارات أو الدبلومات الحقيقية من قاعدة البيانات دون أسعار وهمية.',
    descriptionEn: 'Renders filtered courses, paths, or diplomas straight from live DB sources.',
    defaultData: {
      badgeAr: 'مختارات الأكاديمية',
      badgeEn: 'Curated Programs',
      titleAr: 'مسارات ودبلومات موصى بها',
      titleEn: 'Recommended Tracks & Diplomas',
      subtitleAr: 'محتوى فعلي محدث بالأسعار والتفاصيل المعتمدة من لوحة الإدارة.',
      subtitleEn: 'Live published catalog entries synchronized directly with admin pricing.',
      sourceType: 'all', // 'all' | 'courses' | 'paths' | 'diplomas'
      maxItems: 6,
      ctaLabelAr: 'عرض كل البرامج',
      ctaLabelEn: 'View All Programs',
      ctaHref: '/courses',
    },
  },
};

export const liveSectionInstanceSchema = z.object({
  id: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9_-]+$/),
  type: z.enum(LIVE_SECTION_TYPES),
  visible: z.boolean().default(true),
  singleton: z.boolean().default(false),
  lockedOrder: z.boolean().optional(),
  data: z.record(z.string(), z.unknown()).default({}),
});

export function isSingletonSectionType(type: LiveSectionType): boolean {
  return LIVE_SECTION_TEMPLATE_REGISTRY[type]?.singleton ?? false;
}

export function createNewSectionInstance(
  type: LiveSectionType,
  existingSections: readonly LiveSectionInstance[],
  customSuffix?: string,
): LiveSectionInstance | null {
  const spec = LIVE_SECTION_TEMPLATE_REGISTRY[type];
  if (!spec) return null;
  if (spec.singleton && existingSections.some((s) => s.type === type)) {
    return null;
  }
  const suffix =
    customSuffix ||
    `${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 5)}`;
  const id = `${type}_${suffix}`.slice(0, 64);
  return {
    id,
    type,
    visible: true,
    singleton: spec.singleton,
    data: JSON.parse(JSON.stringify(spec.defaultData)),
  };
}

export const DEFAULT_BUILTIN_SECTION_ORDER: readonly string[] = [
  'hero',
  'courses',
  'pricing',
  'trainers',
  'testimonials',
  'partners',
  'faq',
  'contact',
];

function trimToLimit(value: unknown, limit: number): string {
  if (typeof value !== 'string') return '';
  const clean = sanitizeLiveEditorString(value);
  return clean.length > limit ? clean.slice(0, limit) : clean;
}

function defaultBuiltinInstance(
  id: string,
  base: LiveSiteLayoutConfig,
  visibilityOverrides?: Record<string, boolean>,
): LiveSectionInstance {
  const type = (LIVE_BUILTIN_SECTION_TYPES as readonly string[]).includes(id)
    ? (id as LiveSectionType)
    : 'text_block';
  const visMap: Record<string, boolean> = {
    hero: visibilityOverrides?.hero ?? base.hero?.visible ?? true,
    courses:
      visibilityOverrides?.courses !== undefined
        ? Boolean(visibilityOverrides.courses)
        : (base.courses?.visible ?? true),
    pricing:
      visibilityOverrides?.memberships !== undefined
        ? Boolean(visibilityOverrides.memberships)
        : (base.pricing?.visible ?? true),
    trainers:
      visibilityOverrides?.instructors !== undefined
        ? Boolean(visibilityOverrides.instructors)
        : (base.trainers?.visible ?? true),
    testimonials:
      visibilityOverrides?.testimonials !== undefined
        ? Boolean(visibilityOverrides.testimonials)
        : (base.testimonials?.visible ?? true),
    partners:
      visibilityOverrides?.partners !== undefined
        ? Boolean(visibilityOverrides.partners)
        : (base.partners?.visible ?? true),
    faq:
      visibilityOverrides?.faqs !== undefined
        ? Boolean(visibilityOverrides.faqs)
        : (base.faq?.visible ?? true),
    contact:
      visibilityOverrides?.footerCta !== undefined
        ? Boolean(visibilityOverrides.footerCta)
        : (base.contact?.visible ?? true),
  };
  return {
    id,
    type,
    visible: specLockedVisible(type) ? true : visMap[id] ?? true,
    singleton: isSingletonSectionType(type),
    data: {},
  };
}

function specLockedVisible(type: LiveSectionType): boolean {
  const spec = LIVE_SECTION_TEMPLATE_REGISTRY[type];
  return Boolean(spec && !spec.canHide);
}

export function buildCanonicalSectionsFromLayout(
  config: LiveSiteLayoutConfig,
  rawSectionsInput?: unknown,
  visibilityOverrides?: Record<string, boolean>,
): LiveSectionInstance[] {
  const deletedSet = new Set(
    Array.isArray(config.deletedSectionIds) ? config.deletedSectionIds : [],
  );
  const out: LiveSectionInstance[] = [];
  const seenIds = new Set<string>();
  const resolvedSectionsInput =
    rawSectionsInput !== undefined ? rawSectionsInput : config?.sections;

  if (Array.isArray(resolvedSectionsInput) && resolvedSectionsInput.length > 0) {
    for (const item of resolvedSectionsInput) {
      const parsed = liveSectionInstanceSchema.safeParse(item);
      if (!parsed.success) continue;
      const inst = parsed.data;
      if (REMOVED_LEGACY_SECTION_IDS.has(inst.id) || deletedSet.has(inst.id)) continue;
      if (seenIds.has(inst.id)) continue;
      if (isSingletonSectionType(inst.type) && out.some((s) => s.type === inst.type)) {
        continue;
      }
      seenIds.add(inst.id);
      out.push({
        id: inst.id,
        type: inst.type,
        visible: specLockedVisible(inst.type) ? true : Boolean(inst.visible),
        singleton: isSingletonSectionType(inst.type),
        lockedOrder: inst.lockedOrder,
        data: sanitizeLiveEditorConfig(inst.data ?? {}),
      });
    }
  } else {
    const rawOrder = Array.isArray(config.sectionOrder)
      ? config.sectionOrder
      : [...DEFAULT_BUILTIN_SECTION_ORDER];
    for (const key of rawOrder) {
      if (typeof key !== 'string') continue;
      if (REMOVED_LEGACY_SECTION_IDS.has(key) || deletedSet.has(key)) continue;
      if (seenIds.has(key)) continue;
      if (!(LIVE_BUILTIN_SECTION_TYPES as readonly string[]).includes(key)) continue;
      seenIds.add(key);
      out.push(defaultBuiltinInstance(key, config, visibilityOverrides));
    }
  }

  // Ensure built-ins not explicitly deleted remain accessible in order unless deleted by Admin
  for (const coreId of DEFAULT_BUILTIN_SECTION_ORDER) {
    if (deletedSet.has(coreId) || seenIds.has(coreId)) continue;
    seenIds.add(coreId);
    out.push(defaultBuiltinInstance(coreId, config, visibilityOverrides));
  }

  return out;
}

export function applyTextLimitsToLayout(cfg: LiveSiteLayoutConfig): LiveSiteLayoutConfig {
  cfg.header.brandNameAr = trimToLimit(cfg.header.brandNameAr, LIVE_EDITOR_TEXT_LIMITS.shortLabel);
  cfg.header.brandNameEn = trimToLimit(cfg.header.brandNameEn, LIVE_EDITOR_TEXT_LIMITS.shortLabel);
  cfg.header.primaryCtaLabelAr = trimToLimit(
    cfg.header.primaryCtaLabelAr,
    LIVE_EDITOR_TEXT_LIMITS.ctaLabel,
  );
  cfg.header.primaryCtaLabelEn = trimToLimit(
    cfg.header.primaryCtaLabelEn,
    LIVE_EDITOR_TEXT_LIMITS.ctaLabel,
  );
  cfg.header.primaryCtaHref = sanitizeLiveEditorHref(cfg.header.primaryCtaHref);
  const migratedHeader = migrateOrNormalizeHeaderNavigation(cfg.header, {
    links: cfg.links,
    careersVisible: cfg.careers?.visible !== false,
  });
  cfg.header.navInitialized = migratedHeader.navInitialized;
  cfg.header.navGroups = migratedHeader.navGroups;
  cfg.header.navItems = migratedHeader.navItems;
  if (cfg.assistant) {
    const fallbackUrl = DEFAULT_MUSE_ASSISTANT_URL;
    const urlCheck = validateMuseAssistantUrl(cfg.assistant.museUrl || '');
    cfg.assistant = {
      enabled: cfg.assistant.enabled !== false,
      buttonLabelAr: trimToLimit(
        cfg.assistant.buttonLabelAr || DEFAULT_MUSE_ASSISTANT_SETTINGS.ar.buttonLabel,
        LIVE_EDITOR_TEXT_LIMITS.ctaLabel,
      ),
      buttonLabelEn: trimToLimit(
        cfg.assistant.buttonLabelEn || DEFAULT_MUSE_ASSISTANT_SETTINGS.en.buttonLabel,
        LIVE_EDITOR_TEXT_LIMITS.ctaLabel,
      ),
      pageTitleAr: trimToLimit(
        cfg.assistant.pageTitleAr || DEFAULT_MUSE_ASSISTANT_SETTINGS.ar.pageTitle,
        LIVE_EDITOR_TEXT_LIMITS.title,
      ),
      pageTitleEn: trimToLimit(
        cfg.assistant.pageTitleEn || DEFAULT_MUSE_ASSISTANT_SETTINGS.en.pageTitle,
        LIVE_EDITOR_TEXT_LIMITS.title,
      ),
      museUrl: urlCheck.valid && urlCheck.normalizedUrl ? urlCheck.normalizedUrl : fallbackUrl,
      displayMode:
        cfg.assistant.displayMode === 'EMBED' || cfg.assistant.displayMode === 'NEW_TAB'
          ? cfg.assistant.displayMode
          : 'NEW_TAB',
    };
  }
  cfg.hero.badgeAr = trimToLimit(cfg.hero.badgeAr, LIVE_EDITOR_TEXT_LIMITS.badge);
  cfg.hero.badgeEn = trimToLimit(cfg.hero.badgeEn, LIVE_EDITOR_TEXT_LIMITS.badge);
  cfg.hero.titleAr = trimToLimit(cfg.hero.titleAr, LIVE_EDITOR_TEXT_LIMITS.title);
  cfg.hero.titleEn = trimToLimit(cfg.hero.titleEn, LIVE_EDITOR_TEXT_LIMITS.title);
  cfg.hero.sloganAr = trimToLimit(cfg.hero.sloganAr, LIVE_EDITOR_TEXT_LIMITS.slogan);
  cfg.hero.sloganEn = trimToLimit(cfg.hero.sloganEn, LIVE_EDITOR_TEXT_LIMITS.slogan);
  cfg.hero.subtitleAr = trimToLimit(cfg.hero.subtitleAr, LIVE_EDITOR_TEXT_LIMITS.subtitle);
  cfg.hero.subtitleEn = trimToLimit(cfg.hero.subtitleEn, LIVE_EDITOR_TEXT_LIMITS.subtitle);
  cfg.footer.copyrightAr = trimToLimit(cfg.footer.copyrightAr, LIVE_EDITOR_TEXT_LIMITS.copyright);
  cfg.footer.copyrightEn = trimToLimit(cfg.footer.copyrightEn, LIVE_EDITOR_TEXT_LIMITS.copyright);
  cfg.typography = resolveBoslaTypographyConfig(cfg.typography);
  cfg.theme = resolveBoslaThemeConfig(cfg.theme);
  if (cfg.seo) {
    cfg.seo = {
      titleAr: trimToLimit(cfg.seo.titleAr, 160),
      titleEn: trimToLimit(cfg.seo.titleEn, 160),
      descriptionAr: trimToLimit(cfg.seo.descriptionAr, 340),
      descriptionEn: trimToLimit(cfg.seo.descriptionEn, 340),
    };
  }
  if (cfg.pageHero) {
    cfg.pageHero = {
      badgeAr: trimToLimit(cfg.pageHero.badgeAr, LIVE_EDITOR_TEXT_LIMITS.badge),
      badgeEn: trimToLimit(cfg.pageHero.badgeEn, LIVE_EDITOR_TEXT_LIMITS.badge),
      titleAr: trimToLimit(cfg.pageHero.titleAr, LIVE_EDITOR_TEXT_LIMITS.title),
      titleEn: trimToLimit(cfg.pageHero.titleEn, LIVE_EDITOR_TEXT_LIMITS.title),
      subtitleAr: trimToLimit(cfg.pageHero.subtitleAr, LIVE_EDITOR_TEXT_LIMITS.subtitle),
      subtitleEn: trimToLimit(cfg.pageHero.subtitleEn, LIVE_EDITOR_TEXT_LIMITS.subtitle),
      primaryCtaLabelAr: trimToLimit(
        cfg.pageHero.primaryCtaLabelAr,
        LIVE_EDITOR_TEXT_LIMITS.ctaLabel,
      ),
      primaryCtaLabelEn: trimToLimit(
        cfg.pageHero.primaryCtaLabelEn,
        LIVE_EDITOR_TEXT_LIMITS.ctaLabel,
      ),
      primaryCtaHref: cfg.pageHero.primaryCtaHref
        ? sanitizeLiveEditorHref(cfg.pageHero.primaryCtaHref)
        : undefined,
      imageUrl: cfg.pageHero.imageUrl
        ? sanitizeLiveEditorHref(cfg.pageHero.imageUrl)
        : undefined,
      altAr: trimToLimit(cfg.pageHero.altAr, LIVE_EDITOR_TEXT_LIMITS.title),
      altEn: trimToLimit(cfg.pageHero.altEn, LIVE_EDITOR_TEXT_LIMITS.title),
      focalX:
        typeof cfg.pageHero.focalX === 'number' && Number.isFinite(cfg.pageHero.focalX)
          ? Math.max(0, Math.min(100, Math.round(cfg.pageHero.focalX)))
          : undefined,
      focalY:
        typeof cfg.pageHero.focalY === 'number' && Number.isFinite(cfg.pageHero.focalY)
          ? Math.max(0, Math.min(100, Math.round(cfg.pageHero.focalY)))
          : undefined,
    };
  }
  if (cfg.policyContent && typeof cfg.policyContent === 'object') {
    cfg.policyContent = {
      titleAr: trimToLimit(cfg.policyContent.titleAr, 200),
      titleEn: trimToLimit(cfg.policyContent.titleEn, 200),
      bodyAr: sanitizeLiveEditorMultilineString(cfg.policyContent.bodyAr || '').slice(0, 12000),
      bodyEn: sanitizeLiveEditorMultilineString(cfg.policyContent.bodyEn || '').slice(0, 12000),
      enReviewStatus:
        cfg.policyContent.enReviewStatus === 'PUBLISHED' ? 'PUBLISHED' : 'PENDING_REVIEW',
    };
  }
  if (cfg.textOverrides) {
    const cleanOverrides: Record<string, string> = {};
    for (const [k, v] of Object.entries(cfg.textOverrides)) {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        cleanOverrides[k.trim()] = sanitizeLiveEditorString(v).slice(0, 3000);
      }
    }
    cfg.textOverrides = cleanOverrides;
  }
  if (cfg.sharedTextOverrides) {
    const cleanShared: Record<string, string> = {};
    for (const [k, v] of Object.entries(cfg.sharedTextOverrides)) {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        cleanShared[k.trim()] = sanitizeLiveEditorString(v).slice(0, 3000);
      }
    }
    cfg.sharedTextOverrides = cleanShared;
  }
  if (cfg.templateTextOverrides) {
    const cleanTemplate: Record<string, string> = {};
    for (const [k, v] of Object.entries(cfg.templateTextOverrides)) {
      if (typeof k === 'string' && typeof v === 'string' && v.trim()) {
        cleanTemplate[k.trim()] = sanitizeLiveEditorString(v).slice(0, 3000);
      }
    }
    cfg.templateTextOverrides = cleanTemplate;
  }
  if (cfg.links) {
    const cleanLinks: Record<string, string> = {};
    for (const [k, v] of Object.entries(cfg.links)) {
      if (typeof k === 'string' && typeof v === 'string' && k.trim()) {
        const cleanVal = v.trim() ? sanitizeLiveEditorHref(v) : '';
        cleanLinks[k.trim().slice(0, 120)] = cleanVal.slice(0, 1000);
      }
    }
    cfg.links = cleanLinks;
  }
  if (cfg.linkOrigins) {
    const cleanOrigins: Record<string, string> = {};
    for (const [k, v] of Object.entries(cfg.linkOrigins)) {
      if (typeof k === 'string' && typeof v === 'string' && k.trim()) {
        const cleanVal = v.trim() ? sanitizeLiveEditorHref(v) : '';
        cleanOrigins[k.trim().slice(0, 120)] = cleanVal.slice(0, 1000);
      }
    }
    cfg.linkOrigins = cleanOrigins;
  }
  if (Array.isArray(cfg.legacyMissingOriginIds)) {
    cfg.legacyMissingOriginIds = Array.from(
      new Set(
        cfg.legacyMissingOriginIds
          .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
          .map((x) => x.trim().slice(0, 120)),
      ),
    );
  }
  return cfg;
}

export interface LiveTranslationFieldStatus {
  path: string;
  sectionId: string;
  labelAr: string;
  hasAr: boolean;
  hasEn: boolean;
}

export function getLiveLayoutTranslationReport(cfg: LiveSiteLayoutConfig): {
  totalFields: number;
  translatedFields: number;
  missingFields: LiveTranslationFieldStatus[];
} {
  const checks: Array<[string, string, string, string, string]> = [
    ['header', 'header.brandName', 'اسم الأكاديمية في الهيدر', cfg.header.brandNameAr, cfg.header.brandNameEn],
    ['header', 'header.primaryCtaLabel', 'زر الإجراء في الهيدر', cfg.header.primaryCtaLabelAr, cfg.header.primaryCtaLabelEn],
    ['header', 'header.loginLabel', 'زر الدخول في الهيدر', cfg.header.loginLabelAr, cfg.header.loginLabelEn],
    ['hero', 'hero.title', 'عنوان الهيرو', cfg.hero.titleAr, cfg.hero.titleEn],
    ['hero', 'hero.slogan', 'الشعار الافتتاحي للهيرو', cfg.hero.sloganAr, cfg.hero.sloganEn],
    ['hero', 'hero.subtitle', 'النص التوضيحي للهيرو', cfg.hero.subtitleAr, cfg.hero.subtitleEn],
    ['hero', 'hero.primaryCtaLabel', 'زر الهيرو الأساسي', cfg.hero.primaryCtaLabelAr, cfg.hero.primaryCtaLabelEn],
    ['courses', 'courses.title', 'عنوان قسم الكورسات', cfg.courses.titleAr, cfg.courses.titleEn],
    ['courses', 'courses.subtitle', 'وصف قسم الكورسات', cfg.courses.subtitleAr, cfg.courses.subtitleEn],
    ['pricing', 'pricing.title', 'عنوان الباقات والأسعار', cfg.pricing.titleAr, cfg.pricing.titleEn],
    ['pricing', 'pricing.subtitle', 'وصف الباقات والأسعار', cfg.pricing.subtitleAr, cfg.pricing.subtitleEn],
    ['trainers', 'trainers.title', 'عنوان المدربين', cfg.trainers.titleAr, cfg.trainers.titleEn],
    ['testimonials', 'testimonials.title', 'عنوان آراء الطلاب', cfg.testimonials.titleAr, cfg.testimonials.titleEn],
    ['partners', 'partners.title', 'عنوان الشركاء', cfg.partners.titleAr, cfg.partners.titleEn],
    ['partners', 'partners.ctaLabel', 'زر انضم كشريك نجاح', cfg.partners.ctaLabelAr, cfg.partners.ctaLabelEn],
    ['faq', 'faq.title', 'عنوان الأسئلة الشائعة', cfg.faq.titleAr, cfg.faq.titleEn],
    ['contact', 'contact.title', 'عنوان قسم التواصل', cfg.contact.titleAr, cfg.contact.titleEn],
    ['contact', 'contact.address', 'العنوان', cfg.contact.addressAr, cfg.contact.addressEn],
    ['footer', 'footer.copyright', 'حقوق النشر في الفوتر', cfg.footer.copyrightAr, cfg.footer.copyrightEn],
    ['footer', 'footer.tagline', 'سطر الفوتر التعريفي', cfg.footer.taglineAr, cfg.footer.taglineEn],
    ...(cfg.assistant
      ? ([
          [
            'header',
            'assistant.buttonLabel',
            'نص زر مساعد سارة',
            cfg.assistant.buttonLabelAr,
            cfg.assistant.buttonLabelEn,
          ],
          [
            'assistant',
            'assistant.pageTitle',
            'عنوان صفحة مساعد سارة',
            cfg.assistant.pageTitleAr,
            cfg.assistant.pageTitleEn,
          ],
        ] as Array<[string, string, string, string, string]>)
      : []),
  ];

  // Also inspect added custom sections
  for (const sec of cfg.sections || []) {
    if ((LIVE_CUSTOM_SECTION_TYPES as readonly string[]).includes(sec.type)) {
      const spec = LIVE_SECTION_TEMPLATE_REGISTRY[sec.type];
      const titleAr = String(sec.data?.titleAr || '');
      const titleEn = String(sec.data?.titleEn || '');
      if (titleAr.trim()) {
        checks.push([sec.id, `sections.${sec.id}.title`, `${spec.labelAr} — العنوان`, titleAr, titleEn]);
      }
      const bodyAr = String(sec.data?.bodyAr || sec.data?.subtitleAr || '');
      const bodyEn = String(sec.data?.bodyEn || sec.data?.subtitleEn || '');
      if (bodyAr.trim()) {
        checks.push([sec.id, `sections.${sec.id}.body`, `${spec.labelAr} — النص`, bodyAr, bodyEn]);
      }
    }
  }

  const statuses: LiveTranslationFieldStatus[] = checks.map(
    ([sectionId, path, labelAr, arVal, enVal]) => ({
      sectionId,
      path,
      labelAr,
      hasAr: arVal.trim().length > 0,
      hasEn: enVal.trim().length > 0,
    }),
  );

  const missingFields = statuses.filter((s) => s.hasAr && !s.hasEn);
  return {
    totalFields: statuses.length,
    translatedFields: statuses.filter((s) => s.hasEn).length,
    missingFields,
  };
}

const DEFAULT_HEADER_NAV_GROUPS: ReadonlyArray<LiveHeaderNavGroup> = [
  {
    id: 'group_learning',
    labelAr: 'تصفّح التعلّم',
    labelEn: 'Browse Learning',
    visible: true,
    order: 0,
  },
  {
    id: 'group_about',
    labelAr: 'عن بوصلة',
    labelEn: 'About BOSLA',
    visible: true,
    order: 1,
  },
];

const DEFAULT_HEADER_NAV_ITEMS: ReadonlyArray<LiveHeaderNavItem> = [
  {
    id: 'nav_courses',
    groupId: 'group_learning',
    linkId: 'header.navAllCourses',
    labelAr: 'الكورسات',
    labelEn: 'Courses',
    hrefAr: '/courses',
    hrefEn: '/courses',
    visible: true,
    order: 0,
  },
  {
    id: 'nav_learning_paths',
    groupId: 'group_learning',
    linkId: 'header.navLearningPaths',
    labelAr: 'مسارات التعلّم',
    labelEn: 'Learning Paths',
    hrefAr: '/learning-paths',
    hrefEn: '/learning-paths',
    visible: true,
    order: 1,
  },
  {
    id: 'nav_diplomas',
    groupId: 'group_learning',
    linkId: 'header.navDiplomas',
    labelAr: 'الدبلومات',
    labelEn: 'Diplomas',
    hrefAr: '/diplomas',
    hrefEn: '/diplomas',
    visible: true,
    order: 2,
  },
  {
    id: 'nav_about',
    groupId: 'group_about',
    linkId: 'header.navAbout',
    labelAr: 'عن بوصلة',
    labelEn: 'About BOSLA',
    hrefAr: '/about',
    hrefEn: '/about',
    visible: true,
    order: 0,
  },
  {
    id: 'nav_instructors',
    groupId: 'group_about',
    linkId: 'header.navTrainers',
    labelAr: 'المدربون',
    labelEn: 'Instructors',
    hrefAr: '/instructors',
    hrefEn: '/instructors',
    visible: true,
    order: 1,
  },
  {
    id: 'nav_careers',
    groupId: 'group_about',
    linkId: 'header.navCareers',
    labelAr: 'الوظائف',
    labelEn: 'Careers',
    hrefAr: '/careers',
    hrefEn: '/careers',
    visible: true,
    order: 2,
  },
  {
    id: 'nav_teaching',
    groupId: null,
    linkId: 'header.navTeaching',
    labelAr: 'درّب مع بوصلة',
    labelEn: 'Teach with BOSLA',
    hrefAr: '/teaching',
    hrefEn: '/teaching',
    visible: true,
    order: 0,
  },
];

export function buildDefaultHeaderNavigation(): {
  navInitialized: true;
  navGroups: LiveHeaderNavGroup[];
  navItems: LiveHeaderNavItem[];
} {
  return {
    navInitialized: true,
    navGroups: DEFAULT_HEADER_NAV_GROUPS.map((g) => ({ ...g })),
    navItems: DEFAULT_HEADER_NAV_ITEMS.map((item) => ({ ...item })),
  };
}

function cleanNavId(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' ? raw.trim().replace(/[^a-zA-Z0-9_-]/g, '') : '';
  return s.length >= 2 && s.length <= 64 ? s : fallback;
}

function cleanNavLabel(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' ? sanitizeLiveEditorString(raw).slice(0, 60) : '';
  return s || fallback;
}

function cleanNavHref(raw: unknown, fallback: string): string {
  const s = typeof raw === 'string' && raw.trim() ? sanitizeLiveEditorHref(raw).slice(0, 1000) : '';
  return s || fallback;
}

/**
 * Normalizes header dropdown groups & items while strictly preserving Admin edits.
 * - First-time legacy configs (`navInitialized !== true`): auto-migrates links into the
 *   initial 2 dropdown groups ("تصفّح التعلّم" & "عن بوصلة") + standalone "درّب مع بوصلة",
 *   preserving any previously customized labels, destinations, or visibility.
 * - Already-initialized configs (`navInitialized === true`): preserves exact group/item visibility
 *   including all-hidden states across refreshes & re-publishes; never re-adds deleted/hidden defaults.
 */
export function migrateOrNormalizeHeaderNavigation(
  rawHeader: Partial<LiveSiteHeaderConfig> | null | undefined,
  options?: { links?: Record<string, string>; careersVisible?: boolean },
): {
  navInitialized: true;
  navGroups: LiveHeaderNavGroup[];
  navItems: LiveHeaderNavItem[];
} {
  const h = rawHeader && typeof rawHeader === 'object' ? rawHeader : {};
  const links = options?.links && typeof options.links === 'object' ? options.links : {};

  if (h.navInitialized === true) {
    const rawGroups = Array.isArray(h.navGroups) ? h.navGroups : [];
    const rawItems = Array.isArray(h.navItems) ? h.navItems : [];
    const seenGroupIds = new Set<string>();
    const navGroups: LiveHeaderNavGroup[] = [];
    rawGroups.slice(0, 20).forEach((g, idx) => {
      if (!g || typeof g !== 'object') return;
      const obj = g as unknown as Record<string, unknown>;
      const id = cleanNavId(obj.id, `group_${idx + 1}`);
      if (seenGroupIds.has(id)) return;
      seenGroupIds.add(id);
      navGroups.push({
        id,
        labelAr: cleanNavLabel(obj.labelAr, 'مجموعة'),
        labelEn: cleanNavLabel(obj.labelEn, 'Group'),
        visible: obj.visible !== false,
        order: typeof obj.order === 'number' && Number.isFinite(obj.order) ? Math.round(obj.order) : idx,
      });
    });
    navGroups.sort((a, b) => a.order - b.order);

    const seenItemIds = new Set<string>();
    const navItems: LiveHeaderNavItem[] = [];
    rawItems.slice(0, 60).forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const obj = item as unknown as Record<string, unknown>;
      const id = cleanNavId(obj.id, `nav_${idx + 1}`);
      if (seenItemIds.has(id)) return;
      seenItemIds.add(id);
      const rawGroupId = typeof obj.groupId === 'string' && obj.groupId.trim() ? obj.groupId.trim() : null;
      const groupId = rawGroupId && seenGroupIds.has(rawGroupId) ? rawGroupId : null;
      const linkId = typeof obj.linkId === 'string' && obj.linkId.trim() ? obj.linkId.trim().slice(0, 120) : undefined;
      const hrefAr = cleanNavHref(obj.hrefAr ?? obj.href ?? (linkId ? links[linkId] : undefined), '/');
      const hrefEn = cleanNavHref(obj.hrefEn ?? obj.href ?? (linkId ? links[linkId] : undefined), hrefAr);
      navItems.push({
        id,
        groupId,
        ...(linkId ? { linkId } : {}),
        labelAr: cleanNavLabel(obj.labelAr, 'رابط'),
        labelEn: cleanNavLabel(obj.labelEn, 'Link'),
        hrefAr,
        hrefEn,
        visible: obj.visible !== false,
        order: typeof obj.order === 'number' && Number.isFinite(obj.order) ? Math.round(obj.order) : idx,
      });
    });
    navItems.sort((a, b) => a.order - b.order);
    return { navInitialized: true, navGroups, navItems };
  }

  // First-time automatic migration from legacy flat header links
  const navGroups = DEFAULT_HEADER_NAV_GROUPS.map((g) => ({ ...g }));
  const isCustomHref = (val: unknown, defaults: string[]): string | null => {
    if (typeof val !== 'string' || !val.trim()) return null;
    const clean = cleanNavHref(val, '');
    return clean && !defaults.includes(clean) ? clean : null;
  };
  const isCustomLabel = (val: unknown, defaults: string[]): string | null => {
    if (typeof val !== 'string' || !val.trim()) return null;
    const clean = cleanNavLabel(val, '');
    return clean && !defaults.includes(clean) ? clean : null;
  };

  const coursesHref =
    isCustomHref(links['header.navAllCourses'], ['/courses']) ??
    isCustomHref(links['header.navCourses'], ['#courses-showcase']) ??
    isCustomHref(h.navCoursesHref, ['#courses-showcase']) ??
    '/courses';
  const coursesLabelAr = isCustomLabel(h.navCoursesLabelAr, ['الكورسات', 'كل الكورسات']) ?? 'الكورسات';
  const coursesLabelEn = isCustomLabel(h.navCoursesLabelEn, ['Courses', 'All Courses']) ?? 'Courses';

  const trainersHref =
    isCustomHref(links['header.navTrainers'], ['#trainers', '#instructors']) ??
    isCustomHref(h.navTrainersHref, ['#trainers', '#instructors']) ??
    '/instructors';
  const trainersLabelAr = isCustomLabel(h.navTrainersLabelAr, ['المدربون']) ?? 'المدربون';
  const trainersLabelEn = isCustomLabel(h.navTrainersLabelEn, ['Trainers', 'Instructors']) ?? 'Instructors';

  const careersHref =
    cleanNavHref(links['header.navCareers'] ?? h.navCareersHref, '/careers');
  const careersLabelAr = cleanNavLabel(h.navCareersLabelAr, 'الوظائف');
  const careersLabelEn = cleanNavLabel(h.navCareersLabelEn, 'Careers');

  const aboutHref = cleanNavHref(links['header.navAbout'], '/about');
  const teachingHref = cleanNavHref(links['header.navTeaching'], '/teaching');

  const learningItems: LiveHeaderNavItem[] = [
    {
      id: 'nav_courses',
      groupId: 'group_learning',
      linkId: 'header.navAllCourses',
      labelAr: coursesLabelAr,
      labelEn: coursesLabelEn,
      hrefAr: coursesHref,
      hrefEn: coursesHref,
      visible: true,
      order: 0,
    },
    {
      id: 'nav_learning_paths',
      groupId: 'group_learning',
      linkId: 'header.navLearningPaths',
      labelAr: 'مسارات التعلّم',
      labelEn: 'Learning Paths',
      hrefAr: cleanNavHref(links['header.navLearningPaths'], '/learning-paths'),
      hrefEn: cleanNavHref(links['header.navLearningPaths'], '/learning-paths'),
      visible: true,
      order: 1,
    },
    {
      id: 'nav_diplomas',
      groupId: 'group_learning',
      linkId: 'header.navDiplomas',
      labelAr: 'الدبلومات',
      labelEn: 'Diplomas',
      hrefAr: cleanNavHref(links['header.navDiplomas'], '/diplomas'),
      hrefEn: cleanNavHref(links['header.navDiplomas'], '/diplomas'),
      visible: true,
      order: 2,
    },
  ];

  // Preserve customized Pricing link if Admin changed its label or destination before migration
  const customPricingHref =
    isCustomHref(links['header.navPricing'], ['#pricing-section', '#pricing']) ??
    isCustomHref(h.navPricingHref, ['#pricing-section', '#pricing']);
  const customPricingAr = isCustomLabel(h.navPricingLabelAr, ['الباقات والأسعار', 'الباقات']);
  const customPricingEn = isCustomLabel(h.navPricingLabelEn, ['Pricing', 'Packages']);
  if (customPricingHref || customPricingAr || customPricingEn) {
    learningItems.push({
      id: 'nav_pricing',
      groupId: 'group_learning',
      linkId: 'header.navPricing',
      labelAr: cleanNavLabel(h.navPricingLabelAr, 'الباقات'),
      labelEn: cleanNavLabel(h.navPricingLabelEn, 'Pricing'),
      hrefAr: customPricingHref ?? '/pricing',
      hrefEn: customPricingHref ?? '/pricing',
      visible: true,
      order: 3,
    });
  }

  const aboutItems: LiveHeaderNavItem[] = [
    {
      id: 'nav_about',
      groupId: 'group_about',
      linkId: 'header.navAbout',
      labelAr: 'عن بوصلة',
      labelEn: 'About BOSLA',
      hrefAr: aboutHref,
      hrefEn: aboutHref,
      visible: true,
      order: 0,
    },
    {
      id: 'nav_instructors',
      groupId: 'group_about',
      linkId: 'header.navTrainers',
      labelAr: trainersLabelAr,
      labelEn: trainersLabelEn,
      hrefAr: trainersHref,
      hrefEn: trainersHref,
      visible: true,
      order: 1,
    },
    {
      id: 'nav_careers',
      groupId: 'group_about',
      linkId: 'header.navCareers',
      labelAr: careersLabelAr,
      labelEn: careersLabelEn,
      hrefAr: careersHref,
      hrefEn: careersHref,
      visible: options?.careersVisible !== false,
      order: 2,
    },
  ];

  const customPartnersHref =
    isCustomHref(links['header.navPartners'], ['#partners-strip', '#partners']) ??
    isCustomHref(h.navPartnersHref, ['#partners-strip', '#partners']);
  const customPartnersAr = isCustomLabel(h.navPartnersLabelAr, ['شركاء النجاح', 'الشركاء']);
  const customPartnersEn = isCustomLabel(h.navPartnersLabelEn, ['Partners', 'Success Partners']);
  if (customPartnersHref || customPartnersAr || customPartnersEn) {
    aboutItems.push({
      id: 'nav_partners',
      groupId: 'group_about',
      linkId: 'header.navPartners',
      labelAr: cleanNavLabel(h.navPartnersLabelAr, 'الشركاء'),
      labelEn: cleanNavLabel(h.navPartnersLabelEn, 'Partners'),
      hrefAr: customPartnersHref ?? '/partners',
      hrefEn: customPartnersHref ?? '/partners',
      visible: true,
      order: aboutItems.length,
    });
  }

  const customContactHref =
    isCustomHref(links['header.navContact'], ['#footer', '#contact']) ??
    isCustomHref(h.navContactHref, ['#footer', '#contact']);
  const customContactAr = isCustomLabel(h.navContactLabelAr, ['تواصل معنا', 'اتصل بنا', 'تواصل']);
  const customContactEn = isCustomLabel(h.navContactLabelEn, ['Contact Us', 'Contact']);
  if (customContactHref || customContactAr || customContactEn) {
    aboutItems.push({
      id: 'nav_contact',
      groupId: 'group_about',
      linkId: 'header.navContact',
      labelAr: cleanNavLabel(h.navContactLabelAr, 'تواصل معنا'),
      labelEn: cleanNavLabel(h.navContactLabelEn, 'Contact'),
      hrefAr: customContactHref ?? '/contact',
      hrefEn: customContactHref ?? '/contact',
      visible: true,
      order: aboutItems.length,
    });
  }

  const standaloneItems: LiveHeaderNavItem[] = [
    {
      id: 'nav_teaching',
      groupId: null,
      linkId: 'header.navTeaching',
      labelAr: 'درّب مع بوصلة',
      labelEn: 'Teach with BOSLA',
      hrefAr: teachingHref,
      hrefEn: teachingHref,
      visible: true,
      order: 0,
    },
  ];

  return {
    navInitialized: true,
    navGroups,
    navItems: [...learningItems, ...aboutItems, ...standaloneItems],
  };
}
