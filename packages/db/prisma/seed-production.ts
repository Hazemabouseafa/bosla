import { Prisma, PrismaClient, type UserRole } from '@prisma/client';
import * as argon2 from 'argon2';

/**
 * Clean, idempotent Production Seed for BOSLA Academy.
 *
 * Strictly guarantees:
 * - Zero demo courses, categories, trainers, partners, testimonials, careers,
 *   leads, coupons, wallets, or demo/test accounts.
 * - RBAC roles & permissions catalog initialized cleanly.
 * - Single initial SUPER_ADMIN owner account created from required env vars
 *   (`BOSLA_OWNER_FULL_NAME`, `BOSLA_OWNER_PHONE`, `BOSLA_OWNER_EMAIL`, `BOSLA_OWNER_PASSWORD`).
 * - Idempotent on re-run: NEVER overwrites owner password or custom admin CMS edits.
 * - Zero dependency on `seed.ts` or `seed-enterprise.ts`.
 */

const KNOWN_DEMO_PHONES = new Set([
  '+201000000001',
  '+201000000002',
  '+201000000003',
  '+201000000101',
  '+201000000102',
  '+201000000201',
  '+201000000301',
  '+201000000302',
  '+201000000303',
  '+201000000304',
  '+201000000305',
  '+201000000306',
  '+201001226683',
]);

const FORBIDDEN_DEMO_EMAIL_PATTERNS = [
  /@boslaagri\.com$/i,
  /@bosla-academy\.com$/i,
  /@example\.(com|org|net)$/i,
  /changeme|placeholder|your-?domain|demo/i,
];

const FORBIDDEN_WEAK_PASSWORDS = [
  'boslaadmin',
  'boslaenterprise',
  'bosla123',
  'password',
  'changeme',
  'admin123',
  '123456',
  'qwerty',
];

const ROLE_DEFS: Array<{ code: UserRole; nameAr: string; descriptionAr: string }> = [
  { code: 'SUPER_ADMIN', nameAr: 'مدير النظام الأعلى (Super Admin)', descriptionAr: 'تحكم كامل بالمنصة والأدوار والصلاحيات والإعدادات الحساسة.' },
  { code: 'ADMIN', nameAr: 'إدارة المنصة (Admin)', descriptionAr: 'صلاحيات إدارية شاملة متوافقة مع الحسابات الأساسية.' },
  { code: 'ACADEMY_MANAGER', nameAr: 'مدير الأكاديمية (Academy Manager)', descriptionAr: 'إدارة العمليات الأكاديمية والمحتوى والمدربين واعتماد البائعين.' },
  { code: 'TRAINING_COORDINATOR', nameAr: 'منسق التدريب (Training Coordinator)', descriptionAr: 'إدارة الجدولة التدريبية والحضور والتسجيلات والفعاليات.' },
  { code: 'INSTRUCTOR', nameAr: 'مدرب / محاضر (Trainer)', descriptionAr: 'إدارة الكورسات المسندة والتقييمات والواجبات وكشف الحساب المستقل.' },
  { code: 'FINANCE_OFFICER', nameAr: 'مسؤول مالي (Finance Officer)', descriptionAr: 'إدارة المدفوعات والعمولات والتسويات والمصروفات والمطابقة المالية فقط.' },
  { code: 'STUDENT', nameAr: 'متدرب (Student)', descriptionAr: 'الوصول للمحتوى المصرح به والشهادات والتذاكر وطلبات الدعم.' },
  { code: 'AFFILIATE_SELLER', nameAr: 'بائع / مسوّق بالعمولة (Affiliate / Seller)', descriptionAr: 'الوصول لبوابة البائع والأكواد وروابط الإحالة والمبيعات والعمولات الخاصة به فقط.' },
  { code: 'SUPPORT', nameAr: 'خدمة العملاء والدعم (Support)', descriptionAr: 'إدارة التذاكر وطلبات الاسترداد والمساعدة دون صلاحية اعتماد أو صرف مالي.' },
];

const PERMISSION_DEFS: Array<{ code: string; module: string; nameAr: string; descriptionAr: string }> = [
  { code: 'rbac.manage', module: 'RBAC', nameAr: 'إدارة الأدوار والصلاحيات', descriptionAr: 'تعيين الأدوار وتعديل مصفوفة الصلاحيات' },
  { code: 'audit.read', module: 'RBAC', nameAr: 'عرض سجل التدقيق', descriptionAr: 'الاطلاع على سجل العمليات الحساسة' },
  { code: 'settings.manage', module: 'Platform', nameAr: 'إعدادات المنصة', descriptionAr: 'إدارة إعدادات المنصة والأقسام' },
  { code: 'courses.manage', module: 'Academic', nameAr: 'إدارة الكورسات', descriptionAr: 'إنشاء وتعديل الكورسات والمسارات والدبلومات' },
  { code: 'courses.publish', module: 'Academic', nameAr: 'نشر الكورسات', descriptionAr: 'اعتماد ونشر الكورسات في المتجر' },
  { code: 'courses.teach_assigned', module: 'Academic', nameAr: 'التدريس بالكورسات المسندة', descriptionAr: 'إدارة الدروس والطلاب بالكورسات المسندة' },
  { code: 'training.coordinate', module: 'Academic', nameAr: 'تنسيق التدريب', descriptionAr: 'جدولة الجلسات وإدارة الدفعات وقوائم الانتظار' },
  { code: 'attendance.manage', module: 'Academic', nameAr: 'إدارة الحضور', descriptionAr: 'رصد حضور وغياب المتدربين' },
  { code: 'lms.grade', module: 'Academic', nameAr: 'تصحيح الاختبارات والواجبات', descriptionAr: 'تصحيح الأسئلة المقالية والواجبات والمشاريع' },
  { code: 'certificates.issue', module: 'Certificates', nameAr: 'إصدار الشهادات', descriptionAr: 'إصدار وإعادة إصدار شهادات الحضور والكفاءة' },
  { code: 'certificates.revoke', module: 'Certificates', nameAr: 'إلغاء الشهادات', descriptionAr: 'سحب وإلغاء الشهادات الصادرة' },
  { code: 'events.manage', module: 'Academic', nameAr: 'إدارة الفعاليات الحضورية', descriptionAr: 'إدارة الورش والفعاليات الاوفلاين' },
  { code: 'community.moderate', module: 'Community', nameAr: 'إدارة المجتمعات', descriptionAr: 'إشراف ومراجعة أسئلة ونقاشات المجتمعات' },
  { code: 'orders.read', module: 'Commerce', nameAr: 'عرض الطلبات', descriptionAr: 'الاطلاع على الطلبات والفواتير' },
  { code: 'orders.manual_payment', module: 'Finance', nameAr: 'تسجيل المدفوعات اليدوية', descriptionAr: 'توثيق التحويل البنكي والدفع النقدي والجزئي' },
  { code: 'orders.refund', module: 'Finance', nameAr: 'تنفيذ الاستردادات', descriptionAr: 'معالجة الاسترداد الكامل والجزئي وعكس العمولات' },
  { code: 'payments.allocate_manual', module: 'Finance', nameAr: 'إعادة توزيع المدفوعات', descriptionAr: 'تعديل توزيع الدفعات الجزئية على بنود الطلب' },
  { code: 'finance.dashboard.read', module: 'Finance', nameAr: 'لوحة المالية والتقارير', descriptionAr: 'الاطلاع على الإيرادات والأرباح والتدفق النقدي' },
  { code: 'finance.expenses.manage', module: 'Finance', nameAr: 'إدارة المصروفات', descriptionAr: 'تسجيل ومراجعة مصروفات الأكاديمية' },
  { code: 'finance.period.close', module: 'Finance', nameAr: 'إغلاق الفترات المحاسبية', descriptionAr: 'إغلاق الفترات الشهرية ومنع التعديل الرجعي' },
  { code: 'finance.reconcile', module: 'Finance', nameAr: 'المطابقة المالية', descriptionAr: 'تشغيل ومراجعة تقارير المطابقة المالية' },
  { code: 'instructor.finance.manage', module: 'Finance', nameAr: 'عقود ومستحقات المدربين', descriptionAr: 'إدارة عقود ونسب وصرفيات المدربين' },
  { code: 'sellers.manage', module: 'Sellers', nameAr: 'إدارة البائعين والأكواد', descriptionAr: 'مراجعة طلبات البائعين واعتمادهم وإيقافهم' },
  { code: 'sellers.portal', module: 'Sellers', nameAr: 'بوابة البائع', descriptionAr: 'عرض الأكواد والمبيعات والعمولات الشخصية فقط' },
  { code: 'commissions.rules.manage', module: 'Sellers', nameAr: 'قواعد عمولات البائعين', descriptionAr: 'إدارة قواعد العمولة الثابتة وسقف العمولة' },
  { code: 'commissions.approve', module: 'Finance', nameAr: 'اعتماد العمولات', descriptionAr: 'مراجعة واعتماد أو تعليق عمولات البائعين' },
  { code: 'settlements.create', module: 'Finance', nameAr: 'إنشاء التسويات الشهرية', descriptionAr: 'تجهيز كشوف التسوية الشهرية للبائعين (Maker)' },
  { code: 'settlements.approve', module: 'Finance', nameAr: 'اعتماد التسويات الشهرية', descriptionAr: 'اعتماد التسويات وفق مبدأ Maker-Checker' },
  { code: 'settlements.payout', module: 'Finance', nameAr: 'تنفيذ الصرف للبائعين', descriptionAr: 'توثيق التحويلات البنكية وإغلاق الصرف' },
  { code: 'crm.manage', module: 'CRM', nameAr: 'إدارة العملاء المحتملين والحملات', descriptionAr: 'إدارة المسار البيعي والحملات التسويقية' },
  { code: 'b2b.manage', module: 'B2B', nameAr: 'إدارة المؤسسات والشركات', descriptionAr: 'إدارة الجهات والعقود والمقاعد المؤسسية' },
  { code: 'b2b.org_admin', module: 'B2B', nameAr: 'بوابة مسؤول المؤسسة', descriptionAr: 'إدارة متدربي ومقاعد المؤسسة الخاصة به فقط' },
  { code: 'support.manage', module: 'Support', nameAr: 'إدارة تذاكر الدعم', descriptionAr: 'الرد على تذاكر الدعم وإدارة SLA' },
  { code: 'careers.manage', module: 'Careers', nameAr: 'إدارة الوظائف الشاغرة', descriptionAr: 'إنشاء ونشر وإغلاق وأرشفة الوظائف الشاغرة' },
  { code: 'careers.applications.manage', module: 'Careers', nameAr: 'إدارة طلبات التوظيف والسير الذاتية', descriptionAr: 'مراجعة طلبات المتقدمين وتنزيل السير الذاتية الخاصة وتحديث حالات التوظيف' },
  { code: 'learning.access', module: 'Learning', nameAr: 'الوصول التعليمي', descriptionAr: 'مشاهدة الكورسات وحل الاختبارات والواجبات' },
];

const ALL_CODES = PERMISSION_DEFS.map((p) => p.code);

const DEFAULT_ROLE_PERMS: Record<UserRole, string[]> = {
  SUPER_ADMIN: ALL_CODES,
  ADMIN: ALL_CODES,
  ACADEMY_MANAGER: [
    'audit.read', 'courses.manage', 'courses.publish', 'training.coordinate',
    'attendance.manage', 'lms.grade', 'certificates.issue', 'certificates.revoke',
    'events.manage', 'community.moderate', 'orders.read', 'sellers.manage',
    'commissions.rules.manage', 'crm.manage', 'b2b.manage', 'instructor.finance.manage',
    'support.manage', 'careers.manage', 'careers.applications.manage', 'learning.access',
  ],
  TRAINING_COORDINATOR: [
    'courses.manage', 'training.coordinate', 'attendance.manage', 'lms.grade',
    'certificates.issue', 'events.manage', 'b2b.manage', 'learning.access',
  ],
  INSTRUCTOR: ['courses.teach_assigned', 'attendance.manage', 'lms.grade', 'learning.access'],
  FINANCE_OFFICER: [
    'audit.read', 'orders.read', 'orders.manual_payment', 'orders.refund',
    'payments.allocate_manual', 'finance.dashboard.read', 'finance.expenses.manage',
    'finance.period.close', 'finance.reconcile', 'instructor.finance.manage',
    'commissions.rules.manage', 'commissions.approve', 'settlements.create',
    'settlements.approve', 'settlements.payout', 'learning.access',
  ],
  AFFILIATE_SELLER: ['sellers.portal', 'learning.access'],
  SUPPORT: ['orders.read', 'support.manage', 'crm.manage', 'community.moderate', 'learning.access'],
  STUDENT: ['learning.access'],
};

export interface ValidatedOwnerConfig {
  fullName: string;
  phoneE164: string;
  email: string;
  password: string;
}

export function normalizeOwnerPhoneE164(raw: string): string {
  const cleaned = raw.trim().replace(/[\s()-]/g, '');
  if (/^01[0125]\d{8}$/.test(cleaned)) {
    return `+20${cleaned.slice(1)}`;
  }
  return cleaned;
}

export function validateOwnerEnv(
  env: Record<string, string | undefined> = process.env,
): ValidatedOwnerConfig {
  const missing: string[] = [];
  const fullName = (env.BOSLA_OWNER_FULL_NAME || '').trim();
  const rawPhone = (env.BOSLA_OWNER_PHONE || '').trim();
  const email = (env.BOSLA_OWNER_EMAIL || '').trim().toLowerCase();
  const password = env.BOSLA_OWNER_PASSWORD || '';

  if (!fullName) missing.push('BOSLA_OWNER_FULL_NAME');
  if (!rawPhone) missing.push('BOSLA_OWNER_PHONE');
  if (!email) missing.push('BOSLA_OWNER_EMAIL');
  if (!password) missing.push('BOSLA_OWNER_PASSWORD');

  if (missing.length > 0) {
    throw new Error(
      `[BOSLA seed:prod] Missing required owner environment variable(s): ${missing.join(', ')}. ` +
        'Production bootstrap never uses hardcoded default credentials. Provide all BOSLA_OWNER_* env vars and re-run.',
    );
  }

  if (fullName.length < 3 || /^(changeme|placeholder|admin user|demo|test owner)$/i.test(fullName)) {
    throw new Error(
      '[BOSLA seed:prod] BOSLA_OWNER_FULL_NAME is too short or appears to be a placeholder.',
    );
  }

  const phoneE164 = normalizeOwnerPhoneE164(rawPhone);
  if (!/^\+[1-9]\d{7,14}$/.test(phoneE164)) {
    throw new Error(
      '[BOSLA seed:prod] BOSLA_OWNER_PHONE must be valid E.164 (e.g. +201XXXXXXXXX or local Egyptian 01XXXXXXXXX).',
    );
  }
  if (KNOWN_DEMO_PHONES.has(phoneE164) || /^\+201000000/.test(phoneE164)) {
    throw new Error(
      `[BOSLA seed:prod] Refusing demo/reserved phone number (${phoneE164}) as production SUPER_ADMIN.`,
    );
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('[BOSLA seed:prod] BOSLA_OWNER_EMAIL is not a valid email address.');
  }
  if (FORBIDDEN_DEMO_EMAIL_PATTERNS.some((re) => re.test(email))) {
    throw new Error(
      `[BOSLA seed:prod] Refusing placeholder or demo domain in BOSLA_OWNER_EMAIL (${email}).`,
    );
  }

  if (password.length < 12) {
    throw new Error(
      '[BOSLA seed:prod] BOSLA_OWNER_PASSWORD must be at least 12 characters long.',
    );
  }
  const hasLower = /[a-z]/.test(password);
  const hasUpper = /[A-Z]/.test(password);
  const hasDigit = /\d/.test(password);
  const hasSymbol = /[^A-Za-z0-9]/.test(password);
  const classCount = [hasLower, hasUpper, hasDigit, hasSymbol].filter(Boolean).length;
  if (classCount < 3) {
    throw new Error(
      '[BOSLA seed:prod] BOSLA_OWNER_PASSWORD must combine at least 3 character classes (uppercase, lowercase, digits, symbols).',
    );
  }
  const loweredPw = password.toLowerCase();
  if (FORBIDDEN_WEAK_PASSWORDS.some((w) => loweredPw.includes(w))) {
    throw new Error(
      '[BOSLA seed:prod] BOSLA_OWNER_PASSWORD contains a forbidden demo or weak password pattern.',
    );
  }

  return { fullName, phoneE164, email, password };
}

function buildCleanHomeLiveConfig(
  locale: 'ar' | 'en',
  contact: {
    whatsapp: string;
    email: string;
    phone: string;
    addressAr: string;
    addressEn: string;
  },
) {
  const isEn = locale === 'en';
  const sectionOrder = [
    'hero',
    'courses',
    'pricing',
    'trainers',
    'testimonials',
    'partners',
    'faq',
    'contact',
  ];

  const config = {
    schemaVersion: 2,
    sectionOrder,
    deletedSectionIds: [] as string[],
    sections: [
      { id: 'hero', kind: 'hero', order: 0, visible: true, titleAr: 'بوابة الدخول والواجهة الرئيسية', titleEn: 'Hero & Main Banner' },
      { id: 'courses', kind: 'courses', order: 1, visible: true, titleAr: 'الكورسات والبرامج المعتمدة', titleEn: 'Accredited Programs & Courses' },
      { id: 'pricing', kind: 'pricing', order: 2, visible: true, titleAr: 'العضوية الشاملة والباقات', titleEn: 'Memberships & Pricing' },
      { id: 'trainers', kind: 'trainers', order: 3, visible: true, titleAr: 'نخبة المدربين وخبراء الميدان', titleEn: 'Instructors & Field Experts' },
      { id: 'testimonials', kind: 'testimonials', order: 4, visible: true, titleAr: 'آراء الخريجين', titleEn: 'Alumni Stories' },
      { id: 'partners', kind: 'partners', order: 5, visible: true, titleAr: 'شركاء النجاح', titleEn: 'Success Partners' },
      { id: 'faq', kind: 'faq', order: 6, visible: true, titleAr: 'الأسئلة الشائعة', titleEn: 'FAQ' },
      { id: 'contact', kind: 'contact', order: 7, visible: true, titleAr: 'التواصل وبوابة الدخول', titleEn: 'Contact & Portal CTA' },
    ],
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
      sloganAr: 'حيث تتقاطع الممارسة الميدانية مع قيادة الأعمال',
      sloganEn: 'Where Field Practice Meets Agribusiness Leadership',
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
      visible: true,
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
      selectedCourseIds: [] as string[],
    },
    pricing: {
      visible: true,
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
      featuredPlanId: '',
      orderedPlanIds: [] as string[],
    },
    trainers: {
      visible: true,
      badgeAr: 'الهيئة التدريبية',
      badgeEn: 'Expert Faculty',
      titleAr: 'نخبة المدربين وخبراء الميدان',
      titleEn: 'Field Instructors & Advisors',
      subtitleAr:
        'تعلّم مباشرة من استشاريين وقيادات تشغيلية يقودون مواقع الإنتاج والطب البيطري والأجريبيزنس.',
      subtitleEn:
        'Learn directly from senior consultants and operational leaders across production farms and animal health firms.',
      selectedInstructorIds: [] as string[],
      autoSpeedSeconds: 32,
    },
    testimonials: {
      visible: true,
      badgeAr: 'أثر حقيقي',
      badgeEn: 'Alumni Impact',
      titleAr: 'تجارب المتدربين وخريجي بوصلة',
      titleEn: 'Trainee & Alumni Stories',
      subtitleAr: 'آراء حقيقية لخريجين طبقوا مناهج الأكاديمية في مواقع عملهم.',
      subtitleEn: 'Real perspectives from graduates applying BOSLA methods at their workplaces.',
    },
    partners: {
      visible: true,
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
      visible: true,
      badgeAr: 'استفسارات متكررة',
      badgeEn: 'FAQ',
      titleAr: 'الأسئلة الشائعة',
      titleEn: 'Frequently Asked Questions',
      subtitleAr: 'إجابات واضحة حول نظام الدراسة والشهادات والاشتراكات.',
      subtitleEn: 'Clear answers on learning paths, certificates, and memberships.',
    },
    social: {
      facebookUrl: '',
      youtubeUrl: '',
      linkedinUrl: '',
      instagramUrl: '',
      xUrl: '',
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
      whatsapp: contact.whatsapp,
      email: contact.email,
      phone: contact.phone,
      addressAr: contact.addressAr,
      addressEn: contact.addressEn,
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
    theme: {
      palettePreset: 'bosla-indigo',
    },
    typography: {
      headingScale: 1,
      bodyScale: 1,
    },
    textOverrides: {},
    sharedTextOverrides: {},
    pageOverrides: {},
    locale,
    heroImageAlt: isEn ? 'BOSLA Academy practical training portal' : 'بوابة أكاديمية بوصلة للتأهيل التطبيقي',
  };

  return config;
}

export interface ProductionSeedResult {
  ownerId: string;
  ownerCreated: boolean;
  ownerPhoneE164: string;
  ownerEmail: string;
  rolesSeeded: number;
  permissionsSeeded: number;
  revisionsCreated: number;
}

export async function seedProductionDatabase(options: {
  prisma: PrismaClient;
  env?: Record<string, string | undefined>;
}): Promise<ProductionSeedResult> {
  const prisma = options.prisma;
  const env = options.env ?? process.env;

  const ownerCfg = validateOwnerEnv(env);

  // Refuse to bootstrap onto a database still containing demo seed users.
  const demoUsers = await prisma.user.findMany({
    where: {
      OR: [
        { phoneE164: { in: Array.from(KNOWN_DEMO_PHONES) } },
        { email: { in: ['admin@boslaagri.com', 'student@boslaagri.com'] } },
      ],
    },
    select: { id: true, phoneE164: true, email: true },
  });
  if (demoUsers.length > 0) {
    throw new Error(
      `[BOSLA seed:prod] Detected ${demoUsers.length} demo account(s) in database (${demoUsers.map((u) => u.email || u.phoneE164).join(', ')}). Clean demo records with prod-cleanup before running production seed.`,
    );
  }

  // Ensure owner account is created once cleanly and never collides with a different SUPER_ADMIN.
  const existingSuperAdmins = await prisma.user.findMany({
    where: { role: 'SUPER_ADMIN' },
    select: { id: true, phoneE164: true, email: true, fullName: true },
  });

  type OwnerRow = { id: string; phoneE164: string | null; email: string | null; fullName: string };
  let owner: OwnerRow;
  let ownerCreated = false;

  if (existingSuperAdmins.length > 0) {
    const matched = existingSuperAdmins.find(
      (u) =>
        u.phoneE164 === ownerCfg.phoneE164 &&
        (u.email || '').toLowerCase() === ownerCfg.email,
    );
    if (!matched) {
      throw new Error(
        '[BOSLA seed:prod] Existing SUPER_ADMIN account(s) do not match BOSLA_OWNER_PHONE / BOSLA_OWNER_EMAIL. Refusing to overwrite or duplicate SUPER_ADMIN.',
      );
    }
    owner = matched;
  } else {
    const conflicting = await prisma.user.findFirst({
      where: {
        OR: [{ phoneE164: ownerCfg.phoneE164 }, { email: ownerCfg.email }],
      },
      select: { id: true, role: true },
    });
    if (conflicting) {
      throw new Error(
        `[BOSLA seed:prod] Phone or email already belongs to a non-SUPER_ADMIN account (${conflicting.role}). Aborting cleanly.`,
      );
    }

    const passwordHash = await argon2.hash(ownerCfg.password, {
      type: argon2.argon2id,
    });
    owner = await prisma.user.create({
      data: {
        fullName: ownerCfg.fullName,
        phoneE164: ownerCfg.phoneE164,
        email: ownerCfg.email,
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        authProvider: 'PHONE_PASSWORD',
        passwordHash,
      },
      select: { id: true, phoneE164: true, email: true, fullName: true },
    });
    ownerCreated = true;
  }

  // 1. RBAC RoleDefinitions, PermissionDefinitions, and RolePermissions (always idempotent)
  // Preserve administrator changes, including an intentionally empty permission set.
  const existingRoles = new Set((await prisma.roleDefinition.findMany({ select: { code: true } })).map(r => r.code));
  const roleMap = new Map<UserRole, string>();
  for (const r of ROLE_DEFS) {
    const saved = await prisma.roleDefinition.upsert({
      where: { code: r.code },
      update: { nameAr: r.nameAr, descriptionAr: r.descriptionAr, isSystem: true },
      create: { code: r.code, nameAr: r.nameAr, descriptionAr: r.descriptionAr, isSystem: true },
    });
    roleMap.set(r.code, saved.id);
  }

  const permMap = new Map<string, string>();
  for (const p of PERMISSION_DEFS) {
    const saved = await prisma.permissionDefinition.upsert({
      where: { code: p.code },
      update: { module: p.module, nameAr: p.nameAr, descriptionAr: p.descriptionAr },
      create: p,
    });
    permMap.set(p.code, saved.id);
  }

  for (const [roleCode, permCodes] of Object.entries(DEFAULT_ROLE_PERMS) as Array<[UserRole, string[]]>) {
    if (existingRoles.has(roleCode)) continue;
    const roleId = roleMap.get(roleCode);
    if (!roleId) continue;
    for (const permCode of permCodes) {
      const permissionId = permMap.get(permCode);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: { roleId_permissionId: { roleId, permissionId } },
        update: {},
        create: { roleId, permissionId },
      });
    }
  }

  for (const ownerRole of ['SUPER_ADMIN', 'ADMIN'] as UserRole[]) {
    const roleId = roleMap.get(ownerRole);
    if (!roleId) continue;
    await prisma.userRoleAssignment.upsert({
      where: { userId_roleId: { userId: owner.id, roleId } },
      update: {},
      create: { userId: owner.id, roleId, assignedById: owner.id },
    });
  }

  // 2. Clean Platform & Visibility Settings (update: {} preserves owner runtime edits)
  const contactCfg = {
    whatsapp: (env.BOSLA_CONTACT_WHATSAPP || '').trim(),
    email: (env.BOSLA_CONTACT_EMAIL || '').trim(),
    phone: (env.BOSLA_CONTACT_PHONE || '').trim(),
    addressAr: (env.BOSLA_CONTACT_ADDRESS_AR || 'القاهرة، جمهورية مصر العربية').trim(),
    addressEn: (env.BOSLA_CONTACT_ADDRESS_EN || 'Cairo, Egypt').trim(),
  };

  await prisma.siteSetting.upsert({
    where: { key: 'platform' },
    update: {},
    create: {
      key: 'platform',
      updatedById: owner.id,
      value: {
        siteNameAr: 'أكاديمية بوصلة',
        siteNameEn: 'BOSLA Academy',
        sloganAr: 'من الطالب إلى المدير',
        sloganEn: 'From Student to Director',
        whatsappNumber: contactCfg.whatsapp,
        supportEmail: contactCfg.email,
        supportPhone: contactCfg.phone,
        socialLinks: {},
        videoPolicy: {
          maxUploadBytes: Number(env.MAX_VIDEO_UPLOAD_BYTES || 2147483648),
          instructorQuotaBytes: Number(env.INSTRUCTOR_STORAGE_QUOTA_BYTES || 21474836480),
          allowedQualities: ['480p', '720p', '1080p'],
          diskAlertThresholdPercent: Number(env.DISK_ALERT_THRESHOLD_PERCENT || 85),
        },
      } as Prisma.InputJsonValue,
    },
  });

  const defaultVisibility = {
    hero: true,
    tracks: true,
    courses: true,
    learningPaths: true,
    diplomas: true,
    specialization: true,
    instructors: true,
    community: true,
    partners: true,
    events: true,
    testimonials: true,
    faqs: true,
    memberships: true,
    jobs: true,
    partnerApply: true,
    contact: true,
  };

  for (const visKey of ['section_visibility', 'section_visibility_en']) {
    await prisma.siteSetting.upsert({
      where: { key: visKey },
      update: {},
      create: {
        key: visKey,
        updatedById: owner.id,
        value: defaultVisibility as Prisma.InputJsonValue,
      },
    });
  }

  await prisma.siteSetting.upsert({
    where: { key: 'careers_policy' },
    update: {},
    create: {
      key: 'careers_policy',
      updatedById: owner.id,
      value: {
        notifyAdminOnApplication: false,
        notifyAdminEmail: '',
        notifyApplicantOnStatusChange: false,
        retentionDays: 365,
        requireCoverLetter: false,
      } as Prisma.InputJsonValue,
    },
  });

  // 3. Clean Default BOSLA Certificate Template (required for course completion certificate issuance)
  await prisma.certificateTemplate.upsert({
    where: { key: 'bosla-official-completion' },
    update: {},
    create: {
      key: 'bosla-official-completion',
      nameAr: 'الشهادة الرسمية لأكاديمية بوصلة',
      kind: 'ATTENDANCE_COMPLETION',
      headlineAr: 'شهادة إتمام البرنامج التدريبي التطبيقي',
      bodyTemplateAr:
        'تشهد أكاديمية بوصلة للإنتاج الحيواني والداجني بأن المتدرب {{studentName}} قد أتم بنجاح متطلبات البرنامج التدريبي {{courseTitle}} بتاريخ {{issuedAt}}.',
      primaryColor: '#0B1440',
      accentColor: '#6C4DF6',
      logoUrl: '/images/brand/bosla-logo.webp',
      accreditationEnabled: false,
      issuerNameAr: 'أكاديمية بوصلة — BOSLA Academy',
      isDefault: true,
    },
  });

  // 3b. Clean Canonical Policies (non-destructive import: never overwrites owner edits)
  const canonicalProdPolicies = [
    {
      slug: 'privacy',
      titleAr: 'سياسة الخصوصية — أكاديمية بوصلة (Bosla Academy)',
      titleEn: 'Privacy Policy — BOSLA Academy',
      seoTitleAr: 'سياسة الخصوصية — أكاديمية بوصلة (Bosla Academy)',
      seoTitleEn: 'Privacy Policy — BOSLA Academy',
      seoDescriptionAr:
        'سياسة الخصوصية — أكاديمية بوصلة (Bosla Academy): كيفية جمع البيانات واستخدامها وحمايتها وتعديلها أو حذفها.',
      seoDescriptionEn:
        'Privacy Policy — BOSLA Academy: how personal data is collected, used, safeguarded, and updated or deleted.',
      clausesAr: [
        'تجمع أكاديمية بوصلة البيانات اللازمة لتقديم خدماتها فقط: الاسم، ورقم الهاتف، والبريد الإلكتروني عند التسجيل في الدورات أو طلب الكتاب أو الخدمات.',
        'تُستخدم هذه البيانات لتسجيلك في الدورات، ومتابعة تقدمك، وتوصيل الطلبات، والتواصل معك بخصوص طلبك أو دورتك فقط.',
        'لا نبيع بياناتك أو نشاركها مع أي طرف ثالث، إلا إذا كان ذلك ضروريًا لتقديم الخدمة (مثل مزودي الخدمات التقنية اللازمة لتشغيل المنصة) أو إذا طلب القانون ذلك.',
        'يمكنك طلب تعديل بياناتك أو حذفها بالتواصل معنا عبر واتساب 01001226683 أو عبر موقع bosla.academy.',
        'الموقع قد يستخدم ملفات تعريف الارتباط (Cookies) لتحسين تجربة الاستخدام وقياس الأداء.',
      ],
      clausesEn: [
        'BOSLA Academy collects only the data necessary to provide its services: name, phone number, and email address when enrolling in courses or ordering the book or services.',
        'This data is used solely to enroll you in courses, track your progress, deliver orders, and contact you regarding your order or course.',
        'We do not sell your data or share it with any third party, except when necessary to deliver the service (such as technical providers required to operate the platform) or when required by law.',
        'You may request to update or delete your data by contacting us via WhatsApp on 01001226683 or through bosla.academy.',
        'The website may use cookies to improve user experience and measure performance.',
      ],
    },
    {
      slug: 'terms',
      titleAr: 'الشروط والأحكام — أكاديمية بوصلة (Bosla Academy)',
      titleEn: 'Terms & Conditions — BOSLA Academy',
      seoTitleAr: 'الشروط والأحكام — أكاديمية بوصلة (Bosla Academy)',
      seoTitleEn: 'Terms & Conditions — BOSLA Academy',
      seoDescriptionAr:
        'الشروط والأحكام — أكاديمية بوصلة (Bosla Academy): شروط التسجيل والمحتوى التعليمي والشهادات والدفع.',
      seoDescriptionEn:
        'Terms & Conditions — BOSLA Academy: platform usage rules, pricing, course content licensing, certificates, and payments.',
      clausesAr: [
        'باستخدامك موقع bosla.academy أو التسجيل في دورات أكاديمية بوصلة، فأنت توافق على هذه الشروط.',
        'تظهر الأسعار بالجنيه المصري داخل مصر، وقد يظهر سعر دولي بالدولار الأمريكي خارج مصر. يظهر المبلغ والعملة قبل تأكيد الشراء.',
        'المحتوى التعليمي (فيديوهات، ملفات، اختبارات) مخصص للاستخدام الشخصي للمشترك فقط، ولا يجوز نسخه أو إعادة نشره أو بيعه.',
        'تحتفظ الأكاديمية بحق تحديث محتوى الدورات أو مواعيدها، مع إبلاغ المشتركين بأي تغيير جوهري.',
        'شهادات إتمام الدورات تُمنح للمشتركين الذين يستوفون متطلبات الدورة كما هو معلن في وصفها.',
        'الدفع يتم عبر وسائل الدفع المتاحة على الموقع وقت الشراء.',
        'لأي استفسار أو شكوى: واتساب 01001226683 أو عبر موقع bosla.academy.',
      ],
      clausesEn: [
        'By using bosla.academy or enrolling in BOSLA Academy courses, you agree to these terms.',
        'Prices are displayed in Egyptian pounds in Egypt. An international price in US dollars may be shown outside Egypt. The amount and currency are displayed before purchase confirmation.',
        'Educational content (videos, files, quizzes) is intended for the subscriber’s personal use only, and may not be copied, republished, or sold.',
        'The Academy reserves the right to update course content or schedules, while notifying subscribers of any material change.',
        'Course completion certificates are granted to subscribers who satisfy the course requirements as announced in its description.',
        'Payment is made through the payment methods available on the website at the time of purchase.',
        'For any inquiry or complaint: WhatsApp 01001226683 or via bosla.academy.',
      ],
    },
    {
      slug: 'return-refund',
      titleAr: 'سياسة الاستبدال والاسترجاع — أكاديمية بوصلة (Bosla Academy)',
      titleEn: 'Return & Refund Policy — BOSLA Academy',
      seoTitleAr: 'سياسة الاستبدال والاسترجاع — أكاديمية بوصلة (Bosla Academy)',
      seoTitleEn: 'Return & Refund Policy — BOSLA Academy',
      seoDescriptionAr:
        'سياسة الاستبدال والاسترجاع — أكاديمية بوصلة (Bosla Academy): ضوابط المحتوى الرقمي والرد خلال 5 أيام عمل.',
      seoDescriptionEn:
        'Return & Refund Policy — BOSLA Academy: digital course refund rules, free first module, and 5 business days processing.',
      clausesAr: [
        'أكاديمية بوصلة منصة تعليمية إلكترونية تقدم دورات تدريبية في مجال الطب البيطري والإنتاج الحيواني والدواجن والأعلاف وإدارة المزارع والتسويق البيطري.',
        'الدورة الأولى (الوحدة الأولى) مجانية في العروض المعلنة على الموقع.',
        'بعد بدء الوصول إلى المحتوى المدفوع للدورة، لا يمكن استرجاع المبلغ، لأن المحتوى رقمي ويُتاح بالكامل للمشترك فور الدفع.',
        'إذا لم يتمكن المشترك من الوصول إلى الدورة بسبب مشكلة تقنية من جانب الأكاديمية، يتم حل المشكلة أو تحويله إلى دورة بديلة بنفس القيمة، أو استرداد المبلغ خلال 5 أيام عمل من تاريخ الطلب.',
        'طلبات الاسترجاع تُرسل عبر واتساب على الرقم 01001226683 أو عبر موقع bosla.academy، مع ذكر اسم المشترك ورقم الطلب.',
      ],
      clausesEn: [
        'BOSLA Academy is an online educational platform offering training courses in veterinary medicine, livestock and poultry production, animal feed, farm management, and veterinary marketing.',
        'The first course (first unit) is free in offers announced on the website.',
        'After access to paid course content begins, refunds are not available because the content is digital and made available in full to the subscriber immediately upon payment.',
        'If a subscriber is unable to access the course due to a technical issue on the Academy’s part, the issue will be resolved, the subscriber will be transferred to an alternative course of the same value, or the amount will be refunded within 5 business days from the request date.',
        'Refund requests are sent via WhatsApp to 01001226683 or via bosla.academy, stating the subscriber’s name and order number.',
      ],
    },
  ];
  for (const pol of canonicalProdPolicies) {
    const existingPol = await prisma.cmsPage.findUnique({ where: { slug: pol.slug } });
    if (!existingPol) {
      const bodyAr = [pol.clausesAr.join('\n'), '', 'بيانات النشاط:', 'رقم التسجيل الضريبي: 508726530', 'الموقع: Cairo, Egypt'].join('\n');
      const bodyEn = [pol.clausesEn.join('\n'), '', 'Business Information:', 'Tax Registration Number: 508726530', 'Location: Cairo, Egypt'].join('\n');
      await prisma.cmsPage.create({
        data: {
          slug: pol.slug,
          titleAr: pol.titleAr,
          titleEn: pol.titleEn,
          seoTitleAr: pol.seoTitleAr,
          seoTitleEn: pol.seoTitleEn,
          seoDescriptionAr: pol.seoDescriptionAr,
          seoDescriptionEn: pol.seoDescriptionEn,
          isPublished: true,
          updatedById: owner.id,
          sections: {
            bodyAr,
            bodyEn,
            clausesAr: pol.clausesAr,
            clausesEn: pol.clausesEn,
            businessMetaAr: {
              heading: 'بيانات النشاط:',
              taxLabel: 'رقم التسجيل الضريبي: 508726530',
              locationLabel: 'الموقع: Cairo, Egypt',
            },
            businessMetaEn: {
              heading: 'Business Information:',
              taxLabel: 'Tax Registration Number: 508726530',
              locationLabel: 'Location: Cairo, Egypt',
            },
            policyImportVersion: 'bosla-policies-2026-12',
            enReviewStatus: 'PENDING_REVIEW',
            adminEditedAr: false,
            adminEditedEn: false,
          } as Prisma.InputJsonValue,
        },
      });
    }
  }

  // 4. Clean Initial AR & EN Live Editor Published Revisions for 'home' (only if none published yet)
  let revisionsCreated = 0;
  for (const locale of ['ar', 'en'] as const) {
    const existingPublished = await prisma.siteLayoutRevision.findFirst({
      where: { pageKey: 'home', locale, status: 'PUBLISHED' },
      select: { id: true },
    });
    if (existingPublished) continue;

    const latest = await prisma.siteLayoutRevision.findFirst({
      where: { pageKey: 'home', locale },
      orderBy: { versionNumber: 'desc' },
      select: { versionNumber: true },
    });
    const nextVersion = (latest?.versionNumber ?? 0) + 1;

    await prisma.siteLayoutRevision.create({
      data: {
        pageKey: 'home',
        locale,
        versionNumber: nextVersion,
        status: 'PUBLISHED',
        config: buildCleanHomeLiveConfig(locale, contactCfg) as Prisma.InputJsonValue,
        summaryAr:
          locale === 'ar'
            ? 'النسخة التأسيسية النظيفة للواجهة العربية (بدون بيانات تجريبية)'
            : 'Clean English production homepage baseline (no demo data)',
        editedById: owner.id,
        editedByName: owner.fullName,
        publishedById: owner.id,
        publishedByName: owner.fullName,
        publishedAt: new Date(),
      },
    });
    revisionsCreated += 1;
  }

  return {
    ownerId: owner.id,
    ownerCreated,
    ownerPhoneE164: owner.phoneE164 ?? ownerCfg.phoneE164,
    ownerEmail: owner.email ?? ownerCfg.email,
    rolesSeeded: ROLE_DEFS.length,
    permissionsSeeded: PERMISSION_DEFS.length,
    revisionsCreated,
  };
}

async function runCli() {
  const prisma = new PrismaClient();
  try {
    const result = await seedProductionDatabase({ prisma, env: process.env });
    console.log(
      `[BOSLA seed:prod] Completed cleanly: ownerId=${result.ownerId} (${result.ownerCreated ? 'created' : 'verified existing'}), ` +
        `roles=${result.rolesSeeded}, permissions=${result.permissionsSeeded}, revisionsCreated=${result.revisionsCreated}`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

if (typeof require !== 'undefined' && require.main === module) {
  runCli().catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
