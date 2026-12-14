import { sanitizeLiveEditorHref, sanitizeLiveEditorString } from './audit-helpers';

export type EditorialLinkScope = 'page' | 'shared';

export type EditorialLinkFieldType =
  | 'editorial_any'
  | 'external_https'
  | 'whatsapp_tel'
  | 'email_mailto';

export type EditorialLinkOriginStatus = 'system' | 'admin_created' | 'undocumented';

export interface BoslaRoutePickerOption {
  value: string;
  labelAr: string;
  labelEn: string;
  kind: 'internal' | 'anchor';
}

export const BOSLA_INTERNAL_PAGE_OPTIONS: readonly BoslaRoutePickerOption[] = [
  { value: '/', labelAr: 'الصفحة الرئيسية', labelEn: 'Homepage', kind: 'internal' },
  { value: '/courses', labelAr: 'كتالوج الكورسات', labelEn: 'Courses Catalog', kind: 'internal' },
  {
    value: '/learning-paths',
    labelAr: 'المسارات التعليمية',
    labelEn: 'Learning Paths',
    kind: 'internal',
  },
  {
    value: '/diplomas',
    labelAr: 'الدبلومات المعتمدة',
    labelEn: 'Accredited Diplomas',
    kind: 'internal',
  },
  { value: '/pricing', labelAr: 'الباقات والأسعار', labelEn: 'Membership & Pricing', kind: 'internal' },
  { value: '/events', labelAr: 'الفعاليات الحضورية', labelEn: 'Offline Events', kind: 'internal' },
  { value: '/instructors', labelAr: 'المدربون والخبراء', labelEn: 'Instructors', kind: 'internal' },
  { value: '/teaching', labelAr: 'درّب مع بوصلة', labelEn: 'Teach with BOSLA', kind: 'internal' },
  { value: '/partners', labelAr: 'شركاء النجاح', labelEn: 'Success Partners', kind: 'internal' },
  {
    value: '/partner-apply',
    labelAr: 'تقديم طلب شراكة',
    labelEn: 'Partner Application',
    kind: 'internal',
  },
  { value: '/careers', labelAr: 'الوظائف والفرص', labelEn: 'Careers', kind: 'internal' },
  { value: '/about', labelAr: 'عن أكاديمية بوصلة', labelEn: 'About BOSLA', kind: 'internal' },
  { value: '/contact', labelAr: 'تواصل معنا', labelEn: 'Contact Us', kind: 'internal' },
  { value: '/support', labelAr: 'مركز الدعم الفني', labelEn: 'Support Desk', kind: 'internal' },
  {
    value: '/certificates/verify',
    labelAr: 'التحقق من الشهادات',
    labelEn: 'Certificate Verification',
    kind: 'internal',
  },
  { value: '/assistant', labelAr: 'اسأل بوصلة (المساعد)', labelEn: 'Ask BOSLA (Assistant)', kind: 'internal' },
  { value: '/ask-sara', labelAr: 'اسأل سارة (المساعد الذكي)', labelEn: 'Ask Sara (AI Assistant)', kind: 'internal' },
  { value: '/privacy', labelAr: 'سياسة الخصوصية', labelEn: 'Privacy Policy', kind: 'internal' },
  { value: '/terms', labelAr: 'الشروط والأحكام', labelEn: 'Terms & Conditions', kind: 'internal' },
  {
    value: '/return-refund',
    labelAr: 'سياسة الاستبدال والاسترجاع',
    labelEn: 'Return & Refund Policy',
    kind: 'internal',
  },
  { value: '/apply-instructor', labelAr: 'التقديم كمدرب', labelEn: 'Apply as Instructor', kind: 'internal' },
  { value: '/login', labelAr: 'تسجيل الدخول', labelEn: 'Sign In', kind: 'internal' },
  { value: '/register', labelAr: 'إنشاء حساب جديد', labelEn: 'Create Account', kind: 'internal' },
];

export const BOSLA_PAGE_SECTION_ANCHORS: readonly BoslaRoutePickerOption[] = [
  { value: '#hero-stage', labelAr: 'قسم الواجهة الرئيسية (Hero)', labelEn: 'Hero Threshold Section', kind: 'anchor' },
  {
    value: '#courses-showcase',
    labelAr: 'قسم الكورسات والبرامج (#courses-showcase)',
    labelEn: 'Courses & Programs (#courses-showcase)',
    kind: 'anchor',
  },
  {
    value: '#pricing',
    labelAr: 'قسم الباقات والأسعار (#pricing)',
    labelEn: 'Plans & Pricing (#pricing)',
    kind: 'anchor',
  },
  {
    value: '#trainers',
    labelAr: 'قسم المدربون والخبراء (#trainers)',
    labelEn: 'Instructors & Experts (#trainers)',
    kind: 'anchor',
  },
  {
    value: '#testimonials',
    labelAr: 'قسم تجارب المتدربين (#testimonials)',
    labelEn: 'Trainee Testimonials (#testimonials)',
    kind: 'anchor',
  },
  {
    value: '#partners',
    labelAr: 'قسم شركاء النجاح (#partners)',
    labelEn: 'Success Partners (#partners)',
    kind: 'anchor',
  },
  {
    value: '#faqs',
    labelAr: 'قسم الأسئلة الشائعة (#faqs)',
    labelEn: 'FAQ Section (#faqs)',
    kind: 'anchor',
  },
  {
    value: '#contact',
    labelAr: 'قسم التواصل المباشر (#contact)',
    labelEn: 'Direct Contact (#contact)',
    kind: 'anchor',
  },
];

export interface EditorialLinkSpec {
  linkId: string;
  area:
    | 'header'
    | 'hero'
    | 'courses'
    | 'partners'
    | 'contact'
    | 'footer'
    | 'social'
    | 'custom_section';
  scope: EditorialLinkScope;
  fieldType: EditorialLinkFieldType;
  allowEmpty?: boolean;
  /** True for dynamic links populated from DB/SiteSettings (e.g. social.*, partner items, whatsapp) */
  dynamicOrigin?: boolean;
  labelAr: string;
  labelEn: string;
  defaultHrefAr: string | null;
  defaultHrefEn: string | null;
  layoutPath?: [string, string];
  locationAr: string;
  locationEn: string;
}

const BUILTIN_SPECS_LIST: EditorialLinkSpec[] = [
  // Header (shared across pages)
  {
    linkId: 'header.brandLogo',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'شعار بوصلة في الهيدر',
    labelEn: 'Header Brand Logo',
    defaultHrefAr: '/',
    defaultHrefEn: '/',
    locationAr: 'رابط شعار الهيدر',
    locationEn: 'Header logo link',
  },
  {
    linkId: 'header.primaryCta',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'الزر الأساسي في الهيدر',
    labelEn: 'Header Primary CTA',
    defaultHrefAr: '/register',
    defaultHrefEn: '/register',
    layoutPath: ['header', 'primaryCtaHref'],
    locationAr: 'الزر الأساسي في الهيدر',
    locationEn: 'Header primary CTA',
  },
  {
    linkId: 'header.login',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'زر تسجيل الدخول في الهيدر',
    labelEn: 'Header Login Button',
    defaultHrefAr: '/login',
    defaultHrefEn: '/login',
    layoutPath: ['header', 'loginHref'],
    locationAr: 'زر تسجيل الدخول في الهيدر',
    locationEn: 'Header login link',
  },
  {
    linkId: 'header.navCourses',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الكورسات في الشريط العلوي',
    labelEn: 'Header Courses Link',
    defaultHrefAr: '#courses-showcase',
    defaultHrefEn: '#courses-showcase',
    layoutPath: ['header', 'navCoursesHref'],
    locationAr: 'رابط الكورسات في الهيدر',
    locationEn: 'Header courses link',
  },
  {
    linkId: 'header.navPricing',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الباقات في الشريط العلوي',
    labelEn: 'Header Pricing Link',
    defaultHrefAr: '#pricing',
    defaultHrefEn: '#pricing',
    layoutPath: ['header', 'navPricingHref'],
    locationAr: 'رابط الباقات في الهيدر',
    locationEn: 'Header pricing link',
  },
  {
    linkId: 'header.navTrainers',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط المدربين في الشريط العلوي',
    labelEn: 'Header Instructors Link',
    defaultHrefAr: '/instructors',
    defaultHrefEn: '/instructors',
    layoutPath: ['header', 'navTrainersHref'],
    locationAr: 'رابط المدربين في الهيدر',
    locationEn: 'Header instructors link',
  },
  {
    linkId: 'header.navPartners',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الشركاء في الشريط العلوي',
    labelEn: 'Header Partners Link',
    defaultHrefAr: '#partners',
    defaultHrefEn: '#partners',
    layoutPath: ['header', 'navPartnersHref'],
    locationAr: 'رابط الشركاء في الهيدر',
    locationEn: 'Header partners link',
  },
  {
    linkId: 'header.navContact',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط التواصل في الشريط العلوي',
    labelEn: 'Header Contact Link',
    defaultHrefAr: '#contact',
    defaultHrefEn: '#contact',
    layoutPath: ['header', 'navContactHref'],
    locationAr: 'رابط التواصل في الهيدر',
    locationEn: 'Header contact link',
  },
  {
    linkId: 'header.navAllCourses',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط كل الكورسات في الهيدر',
    labelEn: 'Header All Courses Link',
    defaultHrefAr: '/courses',
    defaultHrefEn: '/courses',
    locationAr: 'رابط كل الكورسات في الهيدر',
    locationEn: 'Header all courses link',
  },
  {
    linkId: 'header.navLearningPaths',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط مسارات التعلّم في الهيدر',
    labelEn: 'Header Learning Paths Link',
    defaultHrefAr: '/learning-paths',
    defaultHrefEn: '/learning-paths',
    locationAr: 'رابط مسارات التعلّم في الهيدر',
    locationEn: 'Header learning paths link',
  },
  {
    linkId: 'header.navDiplomas',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الدبلومات في الهيدر',
    labelEn: 'Header Diplomas Link',
    defaultHrefAr: '/diplomas',
    defaultHrefEn: '/diplomas',
    locationAr: 'رابط الدبلومات في الهيدر',
    locationEn: 'Header diplomas link',
  },
  {
    linkId: 'header.navCareers',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الوظائف في الهيدر',
    labelEn: 'Header Careers Link',
    defaultHrefAr: '/careers',
    defaultHrefEn: '/careers',
    layoutPath: ['header', 'navCareersHref'],
    locationAr: 'رابط الوظائف في الهيدر',
    locationEn: 'Header careers link',
  },
  {
    linkId: 'header.navAbout',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط عن الأكاديمية في الهيدر',
    labelEn: 'Header About Link',
    defaultHrefAr: '/about',
    defaultHrefEn: '/about',
    locationAr: 'رابط عن الأكاديمية في الهيدر',
    locationEn: 'Header about link',
  },
  {
    linkId: 'header.navTeaching',
    area: 'header',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط درّب مع بوصلة في الهيدر',
    labelEn: 'Header Teach with BOSLA Link',
    defaultHrefAr: '/teaching',
    defaultHrefEn: '/teaching',
    locationAr: 'رابط درّب مع بوصلة في الهيدر',
    locationEn: 'Header Teach with BOSLA link',
  },

  // Hero (page)
  {
    linkId: 'hero.primaryCta',
    area: 'hero',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'الزر الأساسي في الهيرو',
    labelEn: 'Hero Primary CTA',
    defaultHrefAr: '#courses-showcase',
    defaultHrefEn: '#courses-showcase',
    layoutPath: ['hero', 'primaryCtaHref'],
    locationAr: 'زر الهيرو الأساسي',
    locationEn: 'Hero primary CTA',
  },
  {
    linkId: 'hero.secondaryCta',
    area: 'hero',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'الزر الثانوي في الهيرو',
    labelEn: 'Hero Secondary CTA',
    defaultHrefAr: '/register',
    defaultHrefEn: '/register',
    layoutPath: ['hero', 'secondaryCtaHref'],
    locationAr: 'زر الهيرو الثانوي',
    locationEn: 'Hero secondary CTA',
  },

  // Courses showcase (page)
  {
    linkId: 'courses.cta',
    area: 'courses',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'زر استعراض كل البرامج',
    labelEn: 'Browse All Programs CTA',
    defaultHrefAr: '/courses',
    defaultHrefEn: '/courses',
    layoutPath: ['courses', 'ctaHref'],
    locationAr: 'زر استعراض الكورسات',
    locationEn: 'Courses CTA button',
  },
  {
    linkId: 'courses.pathsTab',
    area: 'courses',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'زر المسارات التعليمية',
    labelEn: 'Learning Paths Link',
    defaultHrefAr: '/learning-paths',
    defaultHrefEn: '/learning-paths',
    locationAr: 'رابط المسارات التعليمية',
    locationEn: 'Learning paths link',
  },
  {
    linkId: 'courses.diplomasTab',
    area: 'courses',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'زر الدبلومات المهنية',
    labelEn: 'Diplomas Link',
    defaultHrefAr: '/diplomas',
    defaultHrefEn: '/diplomas',
    locationAr: 'رابط الدبلومات',
    locationEn: 'Diplomas link',
  },

  // Partners (page)
  {
    linkId: 'partners.cta',
    area: 'partners',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'زر انضم كشريك نجاح',
    labelEn: 'Join as a Success Partner CTA',
    defaultHrefAr: '/partner-apply',
    defaultHrefEn: '/partner-apply',
    layoutPath: ['partners', 'ctaHref'],
    locationAr: 'زر انضم كشريك نجاح',
    locationEn: 'Join as Success Partner CTA',
  },

  // Contact cards & portal bar (page)
  {
    linkId: 'contact.partnerCard',
    area: 'contact',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'بطاقة طلب الشراكة',
    labelEn: 'Contact Partner Card',
    defaultHrefAr: '/partner-apply',
    defaultHrefEn: '/partner-apply',
    locationAr: 'بطاقة طلب الشراكة',
    locationEn: 'Contact partner card',
  },
  {
    linkId: 'contact.supportCard',
    area: 'contact',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'بطاقة الدعم الفني',
    labelEn: 'Contact Support Card',
    defaultHrefAr: '/support',
    defaultHrefEn: '/support',
    locationAr: 'بطاقة الدعم الفني',
    locationEn: 'Contact support card',
  },
  {
    linkId: 'contact.verifyCard',
    area: 'contact',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'بطاقة التحقق من الشهادات',
    labelEn: 'Contact Verify Card',
    defaultHrefAr: '/certificates/verify',
    defaultHrefEn: '/certificates/verify',
    locationAr: 'بطاقة التحقق من الشهادات',
    locationEn: 'Contact verify card',
  },
  {
    linkId: 'contact.careersCard',
    area: 'contact',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'بطاقة الوظائف والفرص',
    labelEn: 'Contact Careers Card',
    defaultHrefAr: '/careers',
    defaultHrefEn: '/careers',
    locationAr: 'بطاقة الوظائف',
    locationEn: 'Contact careers card',
  },
  {
    linkId: 'contact.portalCourses',
    area: 'contact',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'زر الكورسات في شريط البوابة',
    labelEn: 'Portal Bar Courses Link',
    defaultHrefAr: '/courses',
    defaultHrefEn: '/courses',
    locationAr: 'زر الكورسات في شريط البوابة',
    locationEn: 'Portal bar courses link',
  },
  {
    linkId: 'contact.portalLogin',
    area: 'contact',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'زر الدخول في شريط البوابة',
    labelEn: 'Portal Bar Login Link',
    defaultHrefAr: '/login',
    defaultHrefEn: '/login',
    locationAr: 'زر الدخول في شريط البوابة',
    locationEn: 'Portal bar login link',
  },
  {
    linkId: 'contact.portalPrimaryCta',
    area: 'contact',
    scope: 'page',
    fieldType: 'editorial_any',
    labelAr: 'زر إنشاء حساب في شريط البوابة',
    labelEn: 'Portal Bar Register CTA',
    defaultHrefAr: '/register',
    defaultHrefEn: '/register',
    locationAr: 'زر التسجيل في شريط البوابة',
    locationEn: 'Portal bar CTA',
  },
  {
    linkId: 'contact.whatsapp',
    area: 'contact',
    scope: 'page',
    fieldType: 'whatsapp_tel',
    allowEmpty: true,
    dynamicOrigin: true,
    labelAr: 'رابط واتساب في قسم التواصل',
    labelEn: 'Contact WhatsApp Link',
    defaultHrefAr: null,
    defaultHrefEn: null,
    locationAr: 'رابط واتساب',
    locationEn: 'WhatsApp link',
  },
  {
    linkId: 'contact.email',
    area: 'contact',
    scope: 'page',
    fieldType: 'email_mailto',
    allowEmpty: true,
    dynamicOrigin: true,
    labelAr: 'رابط البريد الإلكتروني في قسم التواصل',
    labelEn: 'Contact Email Link',
    defaultHrefAr: null,
    defaultHrefEn: null,
    locationAr: 'رابط البريد الإلكتروني',
    locationEn: 'Email link',
  },

  // Social links (shared in Footer & Contact across all pages)
  {
    linkId: 'social.facebook',
    area: 'social',
    scope: 'shared',
    fieldType: 'external_https',
    allowEmpty: true,
    dynamicOrigin: true,
    labelAr: 'رابط فيسبوك',
    labelEn: 'Facebook Link',
    defaultHrefAr: null,
    defaultHrefEn: null,
    layoutPath: ['social', 'facebookUrl'],
    locationAr: 'رابط فيسبوك في الفوتر',
    locationEn: 'Facebook link in Footer',
  },
  {
    linkId: 'social.youtube',
    area: 'social',
    scope: 'shared',
    fieldType: 'external_https',
    allowEmpty: true,
    dynamicOrigin: true,
    labelAr: 'رابط يوتيوب',
    labelEn: 'YouTube Link',
    defaultHrefAr: null,
    defaultHrefEn: null,
    layoutPath: ['social', 'youtubeUrl'],
    locationAr: 'رابط يوتيوب في الفوتر',
    locationEn: 'YouTube link in Footer',
  },
  {
    linkId: 'social.linkedin',
    area: 'social',
    scope: 'shared',
    fieldType: 'external_https',
    allowEmpty: true,
    dynamicOrigin: true,
    labelAr: 'رابط لينكدإن',
    labelEn: 'LinkedIn Link',
    defaultHrefAr: null,
    defaultHrefEn: null,
    layoutPath: ['social', 'linkedinUrl'],
    locationAr: 'رابط لينكدإن في الفوتر',
    locationEn: 'LinkedIn link in Footer',
  },
  {
    linkId: 'social.instagram',
    area: 'social',
    scope: 'shared',
    fieldType: 'external_https',
    allowEmpty: true,
    dynamicOrigin: true,
    labelAr: 'رابط إنستجرام',
    labelEn: 'Instagram Link',
    defaultHrefAr: null,
    defaultHrefEn: null,
    layoutPath: ['social', 'instagramUrl'],
    locationAr: 'رابط إنستجرام في الفوتر',
    locationEn: 'Instagram link in Footer',
  },
  {
    linkId: 'social.x',
    area: 'social',
    scope: 'shared',
    fieldType: 'external_https',
    allowEmpty: true,
    dynamicOrigin: true,
    labelAr: 'رابط منصة X',
    labelEn: 'X Link',
    defaultHrefAr: null,
    defaultHrefEn: null,
    layoutPath: ['social', 'xUrl'],
    locationAr: 'رابط X في الفوتر',
    locationEn: 'X link in Footer',
  },

  // Footer links (shared across pages)
  {
    linkId: 'footer.partnerApply',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط طلب الشراكة في الفوتر',
    labelEn: 'Footer Partner Apply Link',
    defaultHrefAr: '/partner-apply',
    defaultHrefEn: '/partner-apply',
    locationAr: 'رابط طلب الشراكة في الفوتر',
    locationEn: 'Partner Apply link in Footer',
  },
  {
    linkId: 'footer.allCourses',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط جميع الكورسات في الفوتر',
    labelEn: 'Footer All Courses Link',
    defaultHrefAr: '/courses',
    defaultHrefEn: '/courses',
    locationAr: 'رابط جميع الكورسات في الفوتر',
    locationEn: 'All Courses link in Footer',
  },
  {
    linkId: 'footer.careers',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الوظائف في الفوتر',
    labelEn: 'Footer Careers Link',
    defaultHrefAr: '/careers',
    defaultHrefEn: '/careers',
    layoutPath: ['footer', 'careersHref'],
    locationAr: 'رابط الوظائف في الفوتر',
    locationEn: 'Careers link in Footer',
  },
  {
    linkId: 'footer.verify',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط التحقق من الشهادات في الفوتر',
    labelEn: 'Footer Verify Certificate Link',
    defaultHrefAr: '/certificates/verify',
    defaultHrefEn: '/certificates/verify',
    layoutPath: ['footer', 'verifyHref'],
    locationAr: 'رابط التحقق من الشهادات في الفوتر',
    locationEn: 'Certificate Verify link in Footer',
  },
  {
    linkId: 'footer.login',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الدخول في الفوتر',
    labelEn: 'Footer Sign In Link',
    defaultHrefAr: '/login',
    defaultHrefEn: '/login',
    locationAr: 'رابط الدخول في الفوتر',
    locationEn: 'Sign In link in Footer',
  },
  {
    linkId: 'footer.register',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط إنشاء حساب في الفوتر',
    labelEn: 'Footer Register Link',
    defaultHrefAr: '/register',
    defaultHrefEn: '/register',
    locationAr: 'رابط التسجيل في الفوتر',
    locationEn: 'Register link in Footer',
  },
  {
    linkId: 'footer.terms',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الشروط والأحكام في الفوتر',
    labelEn: 'Footer Terms Link',
    defaultHrefAr: '/terms',
    defaultHrefEn: '/terms',
    locationAr: 'رابط الشروط والأحكام في الفوتر',
    locationEn: 'Terms link in Footer',
  },
  {
    linkId: 'footer.privacy',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط سياسة الخصوصية في الفوتر',
    labelEn: 'Footer Privacy Link',
    defaultHrefAr: '/privacy',
    defaultHrefEn: '/privacy',
    locationAr: 'رابط سياسة الخصوصية في الفوتر',
    locationEn: 'Privacy link in Footer',
  },
  {
    linkId: 'footer.returnRefund',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط سياسة الاستبدال والاسترجاع في الفوتر',
    labelEn: 'Footer Return & Refund Policy Link',
    defaultHrefAr: '/return-refund',
    defaultHrefEn: '/return-refund',
    locationAr: 'رابط سياسة الاستبدال والاسترجاع في الفوتر',
    locationEn: 'Return & Refund Policy link in Footer',
  },
  {
    linkId: 'footer.support',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الدعم الفني في الفوتر',
    labelEn: 'Footer Support Link',
    defaultHrefAr: '/support',
    defaultHrefEn: '/support',
    locationAr: 'رابط الدعم الفني في الفوتر',
    locationEn: 'Support link in Footer',
  },
  {
    linkId: 'footer.about',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط عن الأكاديمية في الفوتر',
    labelEn: 'Footer About Link',
    defaultHrefAr: '/about',
    defaultHrefEn: '/about',
    locationAr: 'رابط عن الأكاديمية في الفوتر',
    locationEn: 'About link in Footer',
  },
  {
    linkId: 'footer.contact',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط تواصل معنا في الفوتر',
    labelEn: 'Footer Contact Link',
    defaultHrefAr: '/contact',
    defaultHrefEn: '/contact',
    locationAr: 'رابط تواصل معنا في الفوتر',
    locationEn: 'Contact link in Footer',
  },
  {
    linkId: 'footer.learningPaths',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط المسارات التعليمية في الفوتر',
    labelEn: 'Footer Learning Paths Link',
    defaultHrefAr: '/learning-paths',
    defaultHrefEn: '/learning-paths',
    locationAr: 'رابط المسارات التعليمية في الفوتر',
    locationEn: 'Learning Paths link in Footer',
  },
  {
    linkId: 'footer.diplomas',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الدبلومات في الفوتر',
    labelEn: 'Footer Diplomas Link',
    defaultHrefAr: '/diplomas',
    defaultHrefEn: '/diplomas',
    locationAr: 'رابط الدبلومات في الفوتر',
    locationEn: 'Diplomas link in Footer',
  },
  {
    linkId: 'footer.events',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الفعاليات في الفوتر',
    labelEn: 'Footer Events Link',
    defaultHrefAr: '/events',
    defaultHrefEn: '/events',
    locationAr: 'رابط الفعاليات في الفوتر',
    locationEn: 'Events link in Footer',
  },
  {
    linkId: 'footer.pricing',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط الباقات في الفوتر',
    labelEn: 'Footer Pricing Link',
    defaultHrefAr: '/pricing',
    defaultHrefEn: '/pricing',
    locationAr: 'رابط الباقات في الفوتر',
    locationEn: 'Pricing link in Footer',
  },
  {
    linkId: 'footer.instructors',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط المدربين في الفوتر',
    labelEn: 'Footer Instructors Link',
    defaultHrefAr: '/instructors',
    defaultHrefEn: '/instructors',
    locationAr: 'رابط المدربين في الفوتر',
    locationEn: 'Instructors link in Footer',
  },
  {
    linkId: 'footer.teaching',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط درّب مع بوصلة في الفوتر',
    labelEn: 'Footer Teach with BOSLA Link',
    defaultHrefAr: '/teaching',
    defaultHrefEn: '/teaching',
    locationAr: 'رابط درّب مع بوصلة في الفوتر',
    locationEn: 'Teach with BOSLA link in Footer',
  },
  {
    linkId: 'footer.whatsapp',
    area: 'footer',
    scope: 'shared',
    fieldType: 'whatsapp_tel',
    allowEmpty: true,
    dynamicOrigin: true,
    labelAr: 'رابط واتساب في الفوتر',
    labelEn: 'Footer WhatsApp Link',
    defaultHrefAr: null,
    defaultHrefEn: null,
    locationAr: 'رابط واتساب في الفوتر',
    locationEn: 'WhatsApp link in Footer',
  },
  {
    linkId: 'footer.email',
    area: 'footer',
    scope: 'shared',
    fieldType: 'email_mailto',
    allowEmpty: true,
    dynamicOrigin: true,
    labelAr: 'رابط البريد في الفوتر',
    labelEn: 'Footer Email Link',
    defaultHrefAr: null,
    defaultHrefEn: null,
    locationAr: 'رابط البريد في الفوتر',
    locationEn: 'Email link in Footer',
  },
  {
    linkId: 'footer.coursesAnchor',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط قسم الكورسات في الفوتر',
    labelEn: 'Footer Courses Section Link',
    defaultHrefAr: '#courses-showcase',
    defaultHrefEn: '#courses-showcase',
    locationAr: 'رابط قسم الكورسات في الفوتر',
    locationEn: 'Courses section link in Footer',
  },
  {
    linkId: 'footer.pricingAnchor',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط قسم الباقات في الفوتر',
    labelEn: 'Footer Pricing Section Link',
    defaultHrefAr: '#pricing',
    defaultHrefEn: '#pricing',
    locationAr: 'رابط قسم الباقات في الفوتر',
    locationEn: 'Pricing section link in Footer',
  },
  {
    linkId: 'footer.trainersAnchor',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط قسم المدربين في الفوتر',
    labelEn: 'Footer Instructors Section Link',
    defaultHrefAr: '#trainers',
    defaultHrefEn: '#trainers',
    locationAr: 'رابط قسم المدربين في الفوتر',
    locationEn: 'Trainers section link in Footer',
  },
  {
    linkId: 'footer.partnersAnchor',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط قسم الشركاء في الفوتر',
    labelEn: 'Footer Partners Section Link',
    defaultHrefAr: '#partners',
    defaultHrefEn: '#partners',
    locationAr: 'رابط قسم الشركاء في الفوتر',
    locationEn: 'Partners section link in Footer',
  },
  {
    linkId: 'footer.contactAnchor',
    area: 'footer',
    scope: 'shared',
    fieldType: 'editorial_any',
    labelAr: 'رابط قسم التواصل في الفوتر',
    labelEn: 'Footer Contact Section Link',
    defaultHrefAr: '#contact',
    defaultHrefEn: '#contact',
    locationAr: 'رابط قسم التواصل في الفوتر',
    locationEn: 'Contact section link in Footer',
  },
];

export const BOSLA_EDITORIAL_LINK_REGISTRY: Readonly<Record<string, EditorialLinkSpec>> =
  Object.fromEntries(BUILTIN_SPECS_LIST.map((spec) => [spec.linkId, spec]));

export const SHARED_EDITORIAL_LINK_IDS: readonly string[] = BUILTIN_SPECS_LIST.filter(
  (s) => s.scope === 'shared',
).map((s) => s.linkId);

export function getEditorialLinkSpec(linkId: string): EditorialLinkSpec | null {
  if (!linkId) return null;
  if (BOSLA_EDITORIAL_LINK_REGISTRY[linkId]) {
    return BOSLA_EDITORIAL_LINK_REGISTRY[linkId];
  }
  if (/^partners\.item\.[a-zA-Z0-9_-]+\.(website|logo)$/.test(linkId)) {
    const isLogo = linkId.endsWith('.logo');
    return {
      linkId,
      area: 'partners',
      scope: 'page',
      fieldType: isLogo ? 'editorial_any' : 'external_https',
      allowEmpty: true,
      dynamicOrigin: true,
      labelAr: isLogo ? 'رابط صورة الشريك' : 'رابط الموقع الرسمي للشريك',
      labelEn: isLogo ? 'Partner Image Link' : 'Partner Website Link',
      defaultHrefAr: null,
      defaultHrefEn: null,
      locationAr: isLogo ? 'صورة الشريك' : 'رابط الشريك',
      locationEn: isLogo ? 'Partner logo image' : 'Partner link',
    };
  }
  const secMatch = /^sections\.([a-zA-Z0-9_-]+)\.(cta|primaryCta|secondaryCta|imageLink|items\.(\d+)\.link)$/.exec(
    linkId,
  );
  if (secMatch) {
    const kind = secMatch[2];
    const isImageLink = kind === 'imageLink' || kind.startsWith('items.');
    return {
      linkId,
      area: 'custom_section',
      scope: 'page',
      fieldType: 'editorial_any',
      allowEmpty: isImageLink,
      dynamicOrigin: true,
      labelAr: isImageLink ? 'رابط الصورة في القسم المخصص' : 'رابط الزر في القسم المخصص',
      labelEn: isImageLink ? 'Custom Section Image Link' : 'Custom Section Button Link',
      defaultHrefAr: null,
      defaultHrefEn: null,
      locationAr: isImageLink ? 'صورة القسم المخصص' : 'زر القسم المخصص',
      locationEn: isImageLink ? 'Custom section image' : 'Custom section button',
    };
  }
  return null;
}

export interface EditorialLinkValidationResult {
  valid: boolean;
  normalizedHref?: string;
  kind?: 'internal' | 'anchor' | 'external_https' | 'mailto' | 'tel' | 'empty';
  errorAr?: string;
  errorEn?: string;
}

const SAFE_INTERNAL_PATH_RE = /^\/(?:[a-zA-Z0-9\-._~/%]*(?:\?[a-zA-Z0-9\-._~%!$&'()*+,;=:@/?]*)?(?:#[a-zA-Z0-9\-._~]+)?)?$/;
const SAFE_ANCHOR_RE = /^#[a-zA-Z][a-zA-Z0-9_-]{0,80}$/;
const SAFE_EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;
const SAFE_TEL_RE = /^\+?[0-9][0-9\-\s]{5,20}$/;

export function validateEditorialLinkDestination(
  rawHref: string | null | undefined,
  fieldType: EditorialLinkFieldType = 'editorial_any',
  options?: { allowEmpty?: boolean },
): EditorialLinkValidationResult {
  const allowEmpty = Boolean(options?.allowEmpty);
  const raw = typeof rawHref === 'string' ? rawHref : '';
  const trimmed = raw.trim();

  if (!trimmed) {
    if (allowEmpty) {
      return { valid: true, normalizedHref: '', kind: 'empty' };
    }
    return {
      valid: false,
      errorAr: 'وجهة الرابط مطلوبة ولا يمكن تركها فارغة.',
      errorEn: 'Destination URL is required.',
    };
  }

  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1F\x7F<>`"\\]/.test(trimmed)) {
    return {
      valid: false,
      errorAr: 'تم رفض الرابط لاحتوائه على رموز أو أحرف غير آمنة.',
      errorEn: 'Link rejected due to unsafe characters.',
    };
  }

  const collapsedLower = trimmed.toLowerCase().replace(/\s+/g, '');
  if (
    collapsedLower.startsWith('javascript:') ||
    collapsedLower.startsWith('data:') ||
    collapsedLower.startsWith('vbscript:') ||
    collapsedLower.startsWith('file:') ||
    collapsedLower.startsWith('blob:') ||
    collapsedLower.startsWith('about:') ||
    collapsedLower.startsWith('ftp:')
  ) {
    return {
      valid: false,
      errorAr: 'تم رفض هذا البروتوكول لأسباب أمنية (javascript/data غير مسموح بها).',
      errorEn: 'Unsafe protocol blocked (javascript/data schemes are prohibited).',
    };
  }

  if (trimmed.startsWith('//')) {
    return {
      valid: false,
      errorAr: 'الروابط المبدوءة بـ // غير مسموحة لأسباب أمنية.',
      errorEn: 'Protocol-relative // links are not permitted.',
    };
  }

  // Section anchor (#...)
  if (trimmed.startsWith('#')) {
    if (fieldType !== 'editorial_any') {
      return {
        valid: false,
        errorAr: 'هذا الحقل مخصص لنوع رابط آخر ولا يقبل مسار قسم #.',
        errorEn: 'This field does not accept #section anchors.',
      };
    }
    if (!SAFE_ANCHOR_RE.test(trimmed)) {
      return {
        valid: false,
        errorAr: 'صيغة معرف القسم غير صالحة (مثال: #courses-showcase).',
        errorEn: 'Invalid section anchor format (e.g. #courses-showcase).',
      };
    }
    return { valid: true, normalizedHref: trimmed, kind: 'anchor' };
  }

  // Internal route (/...)
  if (trimmed.startsWith('/')) {
    if (fieldType !== 'editorial_any') {
      return {
        valid: false,
        errorAr: 'هذا الحقل يتطلب رابطاً خارجياً أو بريد/هاتف حسب نوعه ولا يقبل مساراً داخلياً.',
        errorEn: 'This link type requires an external URL or contact scheme.',
      };
    }
    if (/\s/.test(trimmed) || !SAFE_INTERNAL_PATH_RE.test(trimmed)) {
      return {
        valid: false,
        errorAr: 'صيغة المسار الداخلي غير صالحة (تجنب المسافات والأحرف غير القياسية).',
        errorEn: 'Invalid internal path format (no spaces allowed).',
      };
    }
    try {
      const checkUrl = new URL(trimmed, 'https://bosla.internal');
      if (checkUrl.origin !== 'https://bosla.internal') {
        return {
          valid: false,
          errorAr: 'المسار الداخلي غير صالح.',
          errorEn: 'Invalid internal route.',
        };
      }
    } catch {
      return {
        valid: false,
        errorAr: 'المسار الداخلي غير صالح.',
        errorEn: 'Invalid internal route.',
      };
    }
    return { valid: true, normalizedHref: trimmed, kind: 'internal' };
  }

  // mailto:
  if (collapsedLower.startsWith('mailto:')) {
    if (fieldType !== 'editorial_any' && fieldType !== 'email_mailto') {
      return {
        valid: false,
        errorAr: 'هذا الحقل لا يقبل روابط البريد mailto:.',
        errorEn: 'This field does not accept mailto: links.',
      };
    }
    const afterPrefix = trimmed.slice(trimmed.toLowerCase().indexOf('mailto:') + 7);
    const emailPart = (afterPrefix.split('?')[0] || '').trim();
    if (!SAFE_EMAIL_RE.test(emailPart)) {
      return {
        valid: false,
        errorAr: 'صيغة البريد في mailto: غير صالحة (مثال: mailto:info@bosla.com).',
        errorEn: 'Invalid mailto: email address.',
      };
    }
    return { valid: true, normalizedHref: `mailto:${afterPrefix}`, kind: 'mailto' };
  }

  // tel:
  if (collapsedLower.startsWith('tel:')) {
    if (fieldType !== 'editorial_any' && fieldType !== 'whatsapp_tel') {
      return {
        valid: false,
        errorAr: 'هذا الحقل لا يقبل روابط الهاتف tel:.',
        errorEn: 'This field does not accept tel: links.',
      };
    }
    const phonePart = trimmed.slice(trimmed.toLowerCase().indexOf('tel:') + 4).trim();
    if (!SAFE_TEL_RE.test(phonePart)) {
      return {
        valid: false,
        errorAr: 'صيغة رقم الهاتف في tel: غير صالحة (مثال: tel:+201001226683).',
        errorEn: 'Invalid tel: phone number.',
      };
    }
    return {
      valid: true,
      normalizedHref: `tel:${phonePart.replace(/\s+/g, '')}`,
      kind: 'tel',
    };
  }

  // External HTTP vs HTTPS
  if (collapsedLower.startsWith('http://')) {
    return {
      valid: false,
      errorAr: 'يجب استخدام بروتوكول https:// الآمن بدلاً من http://.',
      errorEn: 'External links must use secure https:// instead of http://.',
    };
  }

  if (collapsedLower.startsWith('https://')) {
    if (fieldType === 'email_mailto') {
      return {
        valid: false,
        errorAr: 'هذا الحقل مخصص لروابط البريد mailto: فقط.',
        errorEn: 'This field accepts mailto: links only.',
      };
    }
    if (/\s/.test(trimmed)) {
      return {
        valid: false,
        errorAr: 'الرابط الخارجي لا يجب أن يحتوي على مسافات.',
        errorEn: 'External URL must not contain spaces.',
      };
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
        return {
          valid: false,
          errorAr: 'رابط HTTPS غير صالح أو يحتوي على بيانات اعتماد غير مسموحة.',
          errorEn: 'Invalid HTTPS URL.',
        };
      }
      const host = parsed.hostname.toLowerCase();
      if (!host || (!host.includes('.') && host !== 'localhost')) {
        return {
          valid: false,
          errorAr: 'اسم النطاق في رابط HTTPS غير مكتمل.',
          errorEn: 'Incomplete domain name in HTTPS URL.',
        };
      }
      if (fieldType === 'whatsapp_tel') {
        const isWaHost =
          host === 'wa.me' || host === 'api.whatsapp.com' || host === 'chat.whatsapp.com';
        if (!isWaHost) {
          return {
            valid: false,
            errorAr: 'رابط واتساب يجب أن يستخدم wa.me أو api.whatsapp.com عبر HTTPS أو tel:.',
            errorEn: 'WhatsApp links must use https://wa.me/... or tel:.',
          };
        }
      }
      return { valid: true, normalizedHref: parsed.toString(), kind: 'external_https' };
    } catch {
      return {
        valid: false,
        errorAr: 'صيغة رابط HTTPS غير صالحة.',
        errorEn: 'Invalid HTTPS URL syntax.',
      };
    }
  }

  const hintAr =
    fieldType === 'external_https'
      ? 'أدخل رابط HTTPS يبدأ بـ https:// (مثال: https://www.facebook.com/...).'
      : fieldType === 'email_mailto'
        ? 'أدخل رابط بريد يبدأ بـ mailto: (مثال: mailto:support@bosla.com).'
        : fieldType === 'whatsapp_tel'
          ? 'أدخل رابط https://wa.me/... أو رقم يبدأ بـ tel:.'
          : 'صيغة الرابط غير صالحة. استخدم مساراً يبدأ بـ / أو قسماً يبدأ بـ # أو https:// أو mailto: أو tel:.';
  const hintEn =
    fieldType === 'external_https'
      ? 'Enter a valid https:// URL.'
      : fieldType === 'email_mailto'
        ? 'Enter a valid mailto: address.'
        : fieldType === 'whatsapp_tel'
          ? 'Enter https://wa.me/... or tel:...'
          : 'Invalid URL. Use /path, #section, https://, mailto:, or tel:.';

  return { valid: false, errorAr: hintAr, errorEn: hintEn };
}

export function normalizeStoredLinkHref(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const clean = sanitizeLiveEditorHref(trimmed);
  return clean === '/' && trimmed !== '/' && !trimmed.startsWith('/') ? '' : clean;
}

export interface ResolvedEditorialLinkState {
  linkId: string;
  spec: EditorialLinkSpec | null;
  currentHref: string;
  originStatus: EditorialLinkOriginStatus;
  defaultHref: string | null;
  isCustomized: boolean;
  canRestoreDefault: boolean;
  scope: EditorialLinkScope;
  fieldType: EditorialLinkFieldType;
  allowEmpty: boolean;
}

function readSectionLinkValue(layout: any, linkId: string): { found: boolean; value: string } {
  const secMatch =
    /^sections\.([a-zA-Z0-9_-]+)\.(cta|primaryCta|secondaryCta|imageLink|items\.(\d+)\.link)$/.exec(
      linkId,
    );
  if (!secMatch || !Array.isArray(layout?.sections)) {
    return { found: false, value: '' };
  }
  const secId = secMatch[1];
  const kind = secMatch[2];
  const itemIdx = secMatch[3] ? Number(secMatch[3]) : null;
  const sec = layout.sections.find((s: any) => s && s.id === secId);
  if (!sec || !sec.data || typeof sec.data !== 'object') {
    return { found: false, value: '' };
  }
  if (kind === 'cta') return { found: true, value: String(sec.data.ctaHref ?? '').trim() };
  if (kind === 'primaryCta') return { found: true, value: String(sec.data.primaryHref ?? '').trim() };
  if (kind === 'secondaryCta') {
    return { found: true, value: String(sec.data.secondaryHref ?? '').trim() };
  }
  if (kind === 'imageLink') return { found: true, value: String(sec.data.linkHref ?? '').trim() };
  if (itemIdx !== null && Array.isArray(sec.data.items) && sec.data.items[itemIdx]) {
    return { found: true, value: String(sec.data.items[itemIdx].linkHref ?? '').trim() };
  }
  return { found: true, value: '' };
}

export function resolveEditorialLinkState(
  layout: any,
  linkId: string,
  locale: 'ar' | 'en' = 'ar',
  runtimeDynamicDefaults?: Record<string, string>,
): ResolvedEditorialLinkState {
  const spec = getEditorialLinkSpec(linkId);
  const linksMap = (layout?.links && typeof layout.links === 'object' ? layout.links : {}) as Record<
    string,
    string
  >;
  const originsMap = (
    layout?.linkOrigins && typeof layout.linkOrigins === 'object' ? layout.linkOrigins : {}
  ) as Record<string, string>;
  const legacyMissingSet = new Set<string>(
    Array.isArray(layout?.legacyMissingOriginIds) ? layout.legacyMissingOriginIds : [],
  );

  // 1. Determine current destination value
  let currentHref = '';
  const hasExplicitLinkMapKey = Object.prototype.hasOwnProperty.call(linksMap, linkId);
  if (hasExplicitLinkMapKey && typeof linksMap[linkId] === 'string') {
    currentHref = linksMap[linkId].trim();
  } else if (spec?.layoutPath) {
    const [secKey, propKey] = spec.layoutPath;
    const rawVal = layout?.[secKey]?.[propKey];
    if (typeof rawVal === 'string') {
      currentHref = rawVal.trim();
    }
  } else if (spec?.area === 'custom_section') {
    currentHref = readSectionLinkValue(layout, linkId).value;
  } else if (runtimeDynamicDefaults?.[linkId] !== undefined) {
    currentHref = String(runtimeDynamicDefaults[linkId]).trim();
  }

  // Contact dynamic fallbacks when layout.links hasn't overridden them
  if (!currentHref && (linkId === 'contact.whatsapp' || linkId === 'footer.whatsapp')) {
    const waDigits = String(layout?.contact?.whatsapp ?? '').replace(/[^0-9]/g, '');
    if (waDigits) currentHref = `https://wa.me/${waDigits}`;
  } else if (!currentHref && (linkId === 'contact.email' || linkId === 'footer.email')) {
    const emailStr = String(layout?.contact?.email ?? '').trim();
    if (emailStr) currentHref = `mailto:${emailStr}`;
  }

  // 2. Determine documented origin (never guess if missing on dynamic/custom items!)
  let originStatus: EditorialLinkOriginStatus = 'undocumented';
  let defaultHref: string | null = null;

  const explicitlyMissing = legacyMissingSet.has(linkId);
  const recordedOrigin = Object.prototype.hasOwnProperty.call(originsMap, linkId)
    ? String(originsMap[linkId] ?? '').trim()
    : undefined;

  if (!explicitlyMissing) {
    if (spec && !spec.dynamicOrigin && spec.area !== 'custom_section') {
      defaultHref = locale === 'en' ? spec.defaultHrefEn : spec.defaultHrefAr;
      originStatus = 'system';
    } else if (recordedOrigin !== undefined) {
      defaultHref = recordedOrigin;
      originStatus = spec?.area === 'custom_section' ? 'admin_created' : 'system';
    } else if (
      runtimeDynamicDefaults &&
      Object.prototype.hasOwnProperty.call(runtimeDynamicDefaults, linkId)
    ) {
      defaultHref = String(runtimeDynamicDefaults[linkId] ?? '').trim();
      originStatus = 'system';
    } else if (
      (linkId === 'contact.whatsapp' || linkId === 'footer.whatsapp') &&
      String(layout?.contact?.whatsapp ?? '').replace(/[^0-9]/g, '')
    ) {
      defaultHref = `https://wa.me/${String(layout.contact.whatsapp).replace(/[^0-9]/g, '')}`;
      originStatus = 'system';
    } else if (
      (linkId === 'contact.email' || linkId === 'footer.email') &&
      String(layout?.contact?.email ?? '').trim()
    ) {
      defaultHref = `mailto:${String(layout.contact.email).trim()}`;
      originStatus = 'system';
    } else if (
      spec?.dynamicOrigin &&
      spec?.area !== 'custom_section' &&
      !currentHref &&
      !hasExplicitLinkMapKey
    ) {
      // Unconfigured optional dynamic link (social handle or partner without DB websiteUrl)
      defaultHref = '';
      originStatus = 'system';
    }
  }

  // If currentHref was still empty for non-empty system links (e.g. legacy partial config missing header.loginHref)
  if (!currentHref && !hasExplicitLinkMapKey && originStatus !== 'undocumented' && defaultHref) {
    currentHref = defaultHref;
  }

  const isCustomized =
    originStatus === 'undocumented'
      ? Boolean(currentHref || hasExplicitLinkMapKey)
      : currentHref !== (defaultHref ?? '');

  return {
    linkId,
    spec,
    currentHref,
    originStatus,
    defaultHref,
    isCustomized,
    canRestoreDefault: originStatus !== 'undocumented' && defaultHref !== null && isCustomized,
    scope: spec?.scope ?? 'page',
    fieldType: spec?.fieldType ?? 'editorial_any',
    allowEmpty: Boolean(spec?.allowEmpty),
  };
}

export function resolveEditorialHref(
  layout: any,
  linkId: string,
  locale: 'ar' | 'en' = 'ar',
  fallbackHref = '',
  runtimeDynamicDefaults?: Record<string, string>,
): string {
  const st = resolveEditorialLinkState(layout, linkId, locale, runtimeDynamicDefaults);
  if (st.currentHref) return st.currentHref;
  if (st.originStatus !== 'undocumented' && st.defaultHref) return st.defaultHref;
  return fallbackHref;
}

export function applyEditorialLinkDestination<T extends Record<string, any>>(
  layoutInput: T,
  linkId: string,
  nextHref: string,
  locale: 'ar' | 'en' = 'ar',
  runtimeDynamicDefaults?: Record<string, string>,
): T {
  const next = { ...(layoutInput || {}) } as Record<string, any>;
  const spec = getEditorialLinkSpec(linkId);
  const cleanHref = nextHref.trim();

  // Preserve/seed origin only when newly recording for a known origin or dynamic social baseline (never overwrite existing!)
  const prevState = resolveEditorialLinkState(next, linkId, locale, runtimeDynamicDefaults);
  const nextOrigins = { ...(next.linkOrigins || {}) } as Record<string, string>;
  if (
    !Object.prototype.hasOwnProperty.call(nextOrigins, linkId) &&
    !(Array.isArray(next.legacyMissingOriginIds) && next.legacyMissingOriginIds.includes(linkId)) &&
    prevState.originStatus !== 'undocumented' &&
    prevState.defaultHref !== null
  ) {
    nextOrigins[linkId] = prevState.defaultHref;
  }
  next.linkOrigins = nextOrigins;

  // Store normalized override keyed by stable linkId
  const nextLinks = { ...(next.links || {}) } as Record<string, string>;
  nextLinks[linkId] = cleanHref;
  next.links = nextLinks;

  // Sync mapped top-level typed property if defined (backward-compatible serialization)
  if (spec?.layoutPath) {
    const [secKey, propKey] = spec.layoutPath;
    next[secKey] = {
      ...(next[secKey] && !Array.isArray(next[secKey]) ? next[secKey] : {}),
      [propKey]: cleanHref,
    };
  }

  // Sync custom section `.data` property if link belongs to sections.<id>.*
  const secMatch =
    /^sections\.([a-zA-Z0-9_-]+)\.(cta|primaryCta|secondaryCta|imageLink|items\.(\d+)\.link)$/.exec(
      linkId,
    );
  if (secMatch && Array.isArray(next.sections)) {
    const secId = secMatch[1];
    const kind = secMatch[2];
    const itemIdx = secMatch[3] ? Number(secMatch[3]) : null;
    next.sections = next.sections.map((sec: any) => {
      if (!sec || sec.id !== secId) return sec;
      const d = { ...(sec.data || {}) };
      if (kind === 'cta') d.ctaHref = cleanHref;
      else if (kind === 'primaryCta') d.primaryHref = cleanHref;
      else if (kind === 'secondaryCta') d.secondaryHref = cleanHref;
      else if (kind === 'imageLink') d.linkHref = cleanHref;
      else if (itemIdx !== null && Array.isArray(d.items)) {
        d.items = d.items.map((it: any, idx: number) =>
          idx === itemIdx ? { ...(it || {}), linkHref: cleanHref } : it,
        );
      }
      return { ...sec, data: d };
    });
  }

  return next as T;
}

export function restoreEditorialLinkDefault<T extends Record<string, any>>(
  layoutInput: T,
  linkId: string,
  locale: 'ar' | 'en' = 'ar',
  runtimeDynamicDefaults?: Record<string, string>,
): { ok: boolean; reason?: 'undocumented'; restoredHref?: string; layout: T } {
  const st = resolveEditorialLinkState(layoutInput, linkId, locale, runtimeDynamicDefaults);
  if (st.originStatus === 'undocumented' || st.defaultHref === null) {
    return { ok: false, reason: 'undocumented', layout: layoutInput };
  }

  const defaultHref = st.defaultHref;
  const next = applyEditorialLinkDestination(
    layoutInput,
    linkId,
    defaultHref,
    locale,
    runtimeDynamicDefaults,
  ) as Record<string, any>;

  // Remove custom override key from layout.links cleanly so state reads cleanly from origin
  if (next.links && typeof next.links === 'object') {
    const copyLinks = { ...next.links };
    delete copyLinks[linkId];
    next.links = copyLinks;
  }

  return { ok: true, restoredHref: defaultHref, layout: next as T };
}

export function seedCustomSectionLinkOrigins<T extends Record<string, any>>(
  layoutInput: T,
  existingSectionIds: ReadonlySet<string>,
): T {
  const next = { ...(layoutInput || {}) } as Record<string, any>;
  if (!Array.isArray(next.sections)) return layoutInput;

  const origins = { ...(next.linkOrigins || {}) } as Record<string, string>;
  for (const sec of next.sections) {
    if (!sec || typeof sec.id !== 'string') continue;
    // Record initial origins ONLY for newly created sections not already present before
    if (existingSectionIds.has(sec.id)) continue;
    const d = (sec.data && typeof sec.data === 'object' ? sec.data : {}) as Record<string, any>;
    if (typeof d.ctaHref === 'string' && origins[`sections.${sec.id}.cta`] === undefined) {
      origins[`sections.${sec.id}.cta`] = d.ctaHref.trim();
    }
    if (
      typeof d.primaryHref === 'string' &&
      origins[`sections.${sec.id}.primaryCta`] === undefined
    ) {
      origins[`sections.${sec.id}.primaryCta`] = d.primaryHref.trim();
    }
    if (
      typeof d.secondaryHref === 'string' &&
      origins[`sections.${sec.id}.secondaryCta`] === undefined
    ) {
      origins[`sections.${sec.id}.secondaryCta`] = d.secondaryHref.trim();
    }
    if (d.linkHref !== undefined && origins[`sections.${sec.id}.imageLink`] === undefined) {
      origins[`sections.${sec.id}.imageLink`] = String(d.linkHref ?? '').trim();
    }
    if (Array.isArray(d.items)) {
      d.items.forEach((it: any, idx: number) => {
        const key = `sections.${sec.id}.items.${idx}.link`;
        if (origins[key] === undefined && it && typeof it === 'object') {
          origins[key] = String(it.linkHref ?? '').trim();
        }
      });
    }
  }
  next.linkOrigins = origins;
  return next as T;
}

export interface SharedLinkChangeWarning {
  linkId: string;
  locationAr: string;
  locationEn: string;
  fromHref: string;
  toHref: string;
  warningAr: string;
  warningEn: string;
}

export function buildSharedLinkScopeWarningText(
  linkId: string,
  contentLocale: 'ar' | 'en',
  uiIsEn = false,
): string {
  const spec = getEditorialLinkSpec(linkId);
  const locAr = spec?.locationAr ?? 'هذا الرابط المشترك';
  const locEn = spec?.locationEn ?? 'this shared link';
  if (uiIsEn) {
    return contentLocale === 'en'
      ? `Changing ${locEn} will apply across all English pages.`
      : `Changing ${locEn} will apply across all Arabic pages.`;
  }
  return contentLocale === 'en'
    ? `تغيير ${locAr} سيظهر في كل الصفحات الإنجليزية`
    : `تغيير ${locAr} سيظهر في كل الصفحات العربية`;
}

export function getChangedSharedLinksReport(
  draftLayout: any,
  publishedLayout: any,
  contentLocale: 'ar' | 'en',
  runtimeDynamicDefaults?: Record<string, string>,
): SharedLinkChangeWarning[] {
  if (!draftLayout || !publishedLayout) return [];
  const changes: SharedLinkChangeWarning[] = [];

  for (const linkId of SHARED_EDITORIAL_LINK_IDS) {
    const spec = getEditorialLinkSpec(linkId);
    if (!spec) continue;
    const pubState = resolveEditorialLinkState(
      publishedLayout,
      linkId,
      contentLocale,
      runtimeDynamicDefaults,
    );
    const draftState = resolveEditorialLinkState(
      draftLayout,
      linkId,
      contentLocale,
      runtimeDynamicDefaults,
    );
    if (pubState.currentHref !== draftState.currentHref) {
      changes.push({
        linkId,
        locationAr: spec.locationAr,
        locationEn: spec.locationEn,
        fromHref: pubState.currentHref,
        toHref: draftState.currentHref,
        warningAr: buildSharedLinkScopeWarningText(linkId, contentLocale, false),
        warningEn: buildSharedLinkScopeWarningText(linkId, contentLocale, true),
      });
    }
  }

  return changes;
}

export function validateLayoutEditorialLinks(
  layout: any,
  locale: 'ar' | 'en' = 'ar',
): {
  valid: boolean;
  errors: Array<{ linkId: string; errorAr: string; errorEn: string }>;
} {
  const errors: Array<{ linkId: string; errorAr: string; errorEn: string }> = [];
  if (!layout || typeof layout !== 'object') return { valid: true, errors };

  const seenIds = new Set<string>();
  const checkOne = (linkId: string, href: unknown, fallbackAllowEmpty = false) => {
    if (typeof href !== 'string') return;
    if (seenIds.has(linkId)) return;
    seenIds.add(linkId);
    const spec = getEditorialLinkSpec(linkId);
    const trimmed = href.trim();
    if (!trimmed && (spec?.allowEmpty || fallbackAllowEmpty)) return;
    if (!trimmed && !spec) return;
    const res = validateEditorialLinkDestination(
      href,
      spec?.fieldType ?? 'editorial_any',
      { allowEmpty: Boolean(spec?.allowEmpty || fallbackAllowEmpty) },
    );
    if (!res.valid) {
      errors.push({
        linkId,
        errorAr: `${spec?.labelAr || linkId}: ${res.errorAr || 'رابط غير صالح'}`,
        errorEn: `${spec?.labelEn || linkId}: ${res.errorEn || 'Invalid link'}`,
      });
    }
  };

  const explicitLinkMap =
    layout.links && typeof layout.links === 'object' ? (layout.links as Record<string, unknown>) : {};

  if (layout.links && typeof layout.links === 'object') {
    for (const [linkId, val] of Object.entries(explicitLinkMap)) {
      const spec = getEditorialLinkSpec(linkId);
      checkOne(linkId, val, Boolean(spec?.allowEmpty));
    }
  }

  for (const spec of BUILTIN_SPECS_LIST) {
    if (!spec.layoutPath) continue;
    const [secKey, propKey] = spec.layoutPath;
    const val = layout?.[secKey]?.[propKey];
    if (typeof val === 'string' && val.trim()) {
      // Preserve backward compatibility with legacy direct XSS-sanitization callers
      // that mutate e.g. hero.primaryCtaHref without layout.links entries:
      // sanitizeLiveEditorConfig() neutralizes javascript:/data:/vbscript: to '/'.
      const hasExplicitOverride = Object.prototype.hasOwnProperty.call(explicitLinkMap, spec.linkId);
      const lowerCompact = val.trim().toLowerCase().replace(/\s+/g, '');
      const isLegacyXssScheme =
        lowerCompact.startsWith('javascript:') ||
        lowerCompact.startsWith('data:') ||
        lowerCompact.startsWith('vbscript:');
      if (!hasExplicitOverride && isLegacyXssScheme) {
        continue;
      }
      checkOne(spec.linkId, val, Boolean(spec.allowEmpty));
    }
  }

  if (Array.isArray(layout.sections)) {
    for (const sec of layout.sections) {
      if (!sec || typeof sec.id !== 'string' || !sec.data || typeof sec.data !== 'object') {
        continue;
      }
      const d = sec.data;
      if (typeof d.ctaHref === 'string' && d.ctaHref.trim()) {
        checkOne(`sections.${sec.id}.cta`, d.ctaHref, true);
      }
      if (typeof d.primaryHref === 'string' && d.primaryHref.trim()) {
        checkOne(`sections.${sec.id}.primaryCta`, d.primaryHref, false);
      }
      if (typeof d.secondaryHref === 'string' && d.secondaryHref.trim()) {
        checkOne(`sections.${sec.id}.secondaryCta`, d.secondaryHref, true);
      }
      if (typeof d.linkHref === 'string' && d.linkHref.trim()) {
        checkOne(`sections.${sec.id}.imageLink`, d.linkHref, true);
      }
      if (Array.isArray(d.items)) {
        d.items.forEach((it: any, idx: number) => {
          if (it && typeof it.linkHref === 'string' && it.linkHref.trim()) {
            checkOne(`sections.${sec.id}.items.${idx}.link`, it.linkHref, true);
          }
        });
      }
    }
  }

  // Also keep locale usage clean for future locale-specific rules
  void locale;
  void sanitizeLiveEditorString;

  return { valid: errors.length === 0, errors };
}
