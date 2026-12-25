import type { BoslaLocale } from './i18n';

export const BOSLA_POLICY_SLUGS = ['privacy', 'terms', 'return-refund'] as const;
export type BoslaPolicySlug = (typeof BOSLA_POLICY_SLUGS)[number];

export const BOSLA_POLICY_IMPORT_VERSION = 'bosla-policies-2026-12';

export type BoslaPolicyEnReviewStatus = 'PENDING_REVIEW' | 'PUBLISHED';

export interface BoslaPolicyBusinessMeta {
  heading: string;
  taxLabel: string;
  locationLabel: string;
}

export interface BoslaCanonicalPolicySpec {
  slug: BoslaPolicySlug;
  route: `/${BoslaPolicySlug}`;
  linkId: 'footer.privacy' | 'footer.terms' | 'footer.returnRefund';
  footerLabelAr: string;
  footerLabelEn: string;
  heroBadgeAr: string;
  heroBadgeEn: string;
  titleAr: string;
  titleEn: string;
  seoTitleAr: string;
  seoTitleEn: string;
  seoDescriptionAr: string;
  seoDescriptionEn: string;
  clausesAr: readonly string[];
  clausesEn: readonly string[];
  businessMetaAr: BoslaPolicyBusinessMeta;
  businessMetaEn: BoslaPolicyBusinessMeta;
}

const SHARED_BUSINESS_META_AR: BoslaPolicyBusinessMeta = {
  heading: 'بيانات النشاط:',
  taxLabel: 'رقم التسجيل الضريبي: 508726530',
  locationLabel: 'الموقع: Cairo, Egypt',
};

const SHARED_BUSINESS_META_EN: BoslaPolicyBusinessMeta = {
  heading: 'Business Information:',
  taxLabel: 'Tax Registration Number: 508726530',
  locationLabel: 'Location: Cairo, Egypt',
};

export const BOSLA_CANONICAL_POLICIES: Readonly<Record<BoslaPolicySlug, BoslaCanonicalPolicySpec>> = {
  privacy: {
    slug: 'privacy',
    route: '/privacy',
    linkId: 'footer.privacy',
    footerLabelAr: 'سياسة الخصوصية',
    footerLabelEn: 'Privacy Policy',
    heroBadgeAr: 'السياسات والخصوصية',
    heroBadgeEn: 'Policies & Privacy',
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
    businessMetaAr: SHARED_BUSINESS_META_AR,
    businessMetaEn: SHARED_BUSINESS_META_EN,
  },
  terms: {
    slug: 'terms',
    route: '/terms',
    linkId: 'footer.terms',
    footerLabelAr: 'الشروط والأحكام',
    footerLabelEn: 'Terms & Conditions',
    heroBadgeAr: 'الاتفاقية القانونية',
    heroBadgeEn: 'Legal Terms',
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
    businessMetaAr: SHARED_BUSINESS_META_AR,
    businessMetaEn: SHARED_BUSINESS_META_EN,
  },
  'return-refund': {
    slug: 'return-refund',
    route: '/return-refund',
    linkId: 'footer.returnRefund',
    footerLabelAr: 'سياسة الاستبدال والاسترجاع',
    footerLabelEn: 'Return & Refund Policy',
    heroBadgeAr: 'الاستبدال والاسترجاع',
    heroBadgeEn: 'Return & Refund Policy',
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
    businessMetaAr: SHARED_BUSINESS_META_AR,
    businessMetaEn: SHARED_BUSINESS_META_EN,
  },
};

export function isBoslaPolicySlug(key?: string | null): key is BoslaPolicySlug {
  return key === 'privacy' || key === 'terms' || key === 'return-refund';
}

export function getBoslaPolicySpec(slug: BoslaPolicySlug): BoslaCanonicalPolicySpec {
  return BOSLA_CANONICAL_POLICIES[slug];
}

export function formatBoslaPolicyBody(slug: BoslaPolicySlug, locale: BoslaLocale = 'ar'): string {
  const spec = BOSLA_CANONICAL_POLICIES[slug];
  const clauses = locale === 'en' ? spec.clausesEn : spec.clausesAr;
  const meta = locale === 'en' ? spec.businessMetaEn : spec.businessMetaAr;
  return [
    clauses.join('\n'),
    '',
    meta.heading,
    meta.taxLabel,
    meta.locationLabel,
  ].join('\n');
}

export interface ParsedBoslaPolicyBody {
  clauses: string[];
  metaHeading: string | null;
  metaLines: string[];
  paragraphs: string[];
}

const META_HEADING_PREFIXES = ['بيانات النشاط', 'Business Information', 'Business Details'];

export function parseBoslaPolicyBody(rawBody: string): ParsedBoslaPolicyBody {
  const normalized = (rawBody || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) {
    return { clauses: [], metaHeading: null, metaLines: [], paragraphs: [] };
  }

  const allLines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const metaIdx = allLines.findIndex((line) =>
    META_HEADING_PREFIXES.some((prefix) => line.startsWith(prefix)),
  );

  if (metaIdx !== -1) {
    const clauseLines = allLines
      .slice(0, metaIdx)
      .map((l) => l.replace(/^[•\-*]\s+/, '').trim())
      .filter(Boolean);
    const metaHeading = allLines[metaIdx] ?? null;
    const metaLines = allLines.slice(metaIdx + 1).filter(Boolean);
    return {
      clauses: clauseLines,
      metaHeading,
      metaLines,
      paragraphs: [],
    };
  }

  const strippedLines = allLines.map((l) => l.replace(/^[•\-*]\s+/, '').trim()).filter(Boolean);
  if (strippedLines.length >= 3) {
    return {
      clauses: strippedLines,
      metaHeading: null,
      metaLines: [],
      paragraphs: [],
    };
  }

  return {
    clauses: [],
    metaHeading: null,
    metaLines: [],
    paragraphs: normalized
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean),
  };
}

/**
 * Legacy pre-2026 seed placeholders so repeatable imports upgrade stale boilerplate once
 * while preserving any custom edits made by an Admin in CMS or Live Editor.
 */
const LEGACY_SEED_BODIES_AR: Record<BoslaPolicySlug, readonly string[]> = {
  privacy: [
    'تلتزم أكاديمية بوصلة بحماية خصوصية بياناتك الشخصية والتعليمية. نستخدم أعلى معايير التشفير والحماية لبيانات الحساب ولا نشارك بياناتك مع أطراف خارجية غير مصرح لها.',
    'تلتزم أكاديمية بوصلة بحماية خصوصية بيانات المتدربين والمدربين وفق أعلى معايير الأمان. يتم حفظ كلمات المرور وبيانات الدخول بأحدث أساليب التشفير والحماية دون تخزين أي مفاتيح خاصة على الخادم.',
  ],
  terms: [
    'العضوية شخصية وتمنحك حق الوصول إلى المحتوى التعليمي المشمول طوال فترة الاشتراك الساري. يُحظر إعادة توزيع أو مشاركة الفيديوهات أو المواد التدريبية خارج المنصة.',
    'الحساب الشخصي في أكاديمية بوصلة مخصص للاستخدام الفردي من قبل صاحب العضوية ولا يجوز مشاركة بيانات الدخول أو إعادة نشر الدروس المرئية أو المرفقات خارج المنصة.',
  ],
  'return-refund': [],
};

export interface ExistingCmsPolicyRowLike {
  slug: string;
  titleAr?: string | null;
  titleEn?: string | null;
  seoTitleAr?: string | null;
  seoTitleEn?: string | null;
  seoDescriptionAr?: string | null;
  seoDescriptionEn?: string | null;
  sections?: unknown;
  isPublished?: boolean;
}

export function isLegacySeedPolicyRow(
  slug: BoslaPolicySlug,
  row: ExistingCmsPolicyRowLike | null | undefined,
): boolean {
  if (!row) return false;
  const sec =
    row.sections && typeof row.sections === 'object' && !Array.isArray(row.sections)
      ? (row.sections as Record<string, unknown>)
      : {};
  if (sec.adminEditedAr === true || sec.policyImportVersion === BOSLA_POLICY_IMPORT_VERSION) {
    return false;
  }
  const currentBodyAr = typeof sec.bodyAr === 'string' ? sec.bodyAr.trim() : '';
  if (!currentBodyAr) return true;
  return LEGACY_SEED_BODIES_AR[slug].includes(currentBodyAr);
}

export interface PolicyImportPlan {
  action: 'create' | 'upgrade_legacy' | 'fill_missing_en' | 'skip';
  createData?: {
    slug: BoslaPolicySlug;
    titleAr: string;
    titleEn: string;
    seoTitleAr: string;
    seoTitleEn: string;
    seoDescriptionAr: string;
    seoDescriptionEn: string;
    sections: Record<string, unknown>;
    isPublished: boolean;
  };
  updateData?: {
    titleAr?: string;
    titleEn?: string | null;
    seoTitleAr?: string | null;
    seoTitleEn?: string | null;
    seoDescriptionAr?: string | null;
    seoDescriptionEn?: string | null;
    sections?: Record<string, unknown>;
    isPublished?: boolean;
  };
}

export function buildNonDestructivePolicyUpsertPlan(
  slug: BoslaPolicySlug,
  existingRow: ExistingCmsPolicyRowLike | null | undefined,
): PolicyImportPlan {
  const spec = BOSLA_CANONICAL_POLICIES[slug];
  const canonicalBodyAr = formatBoslaPolicyBody(slug, 'ar');
  const canonicalBodyEn = formatBoslaPolicyBody(slug, 'en');

  if (!existingRow) {
    return {
      action: 'create',
      createData: {
        slug,
        titleAr: spec.titleAr,
        titleEn: spec.titleEn,
        seoTitleAr: spec.seoTitleAr,
        seoTitleEn: spec.seoTitleEn,
        seoDescriptionAr: spec.seoDescriptionAr,
        seoDescriptionEn: spec.seoDescriptionEn,
        isPublished: true,
        sections: {
          bodyAr: canonicalBodyAr,
          bodyEn: canonicalBodyEn,
          clausesAr: [...spec.clausesAr],
          clausesEn: [...spec.clausesEn],
          businessMetaAr: spec.businessMetaAr,
          businessMetaEn: spec.businessMetaEn,
          policyImportVersion: BOSLA_POLICY_IMPORT_VERSION,
          enReviewStatus: 'PENDING_REVIEW' as BoslaPolicyEnReviewStatus,
          adminEditedAr: false,
          adminEditedEn: false,
        },
      },
    };
  }

  const sec =
    existingRow.sections && typeof existingRow.sections === 'object' && !Array.isArray(existingRow.sections)
      ? ({ ...(existingRow.sections as Record<string, unknown>) } as Record<string, unknown>)
      : {};

  if (isLegacySeedPolicyRow(slug, existingRow)) {
    const keepCustomEn = sec.adminEditedEn === true && typeof sec.bodyEn === 'string' && sec.bodyEn.trim().length > 0;
    return {
      action: 'upgrade_legacy',
      updateData: {
        titleAr: spec.titleAr,
        titleEn: keepCustomEn && existingRow.titleEn ? existingRow.titleEn : spec.titleEn,
        seoTitleAr: spec.seoTitleAr,
        seoTitleEn: keepCustomEn && existingRow.seoTitleEn ? existingRow.seoTitleEn : spec.seoTitleEn,
        seoDescriptionAr: spec.seoDescriptionAr,
        seoDescriptionEn:
          keepCustomEn && existingRow.seoDescriptionEn
            ? existingRow.seoDescriptionEn
            : spec.seoDescriptionEn,
        isPublished: true,
        sections: {
          ...sec,
          bodyAr: canonicalBodyAr,
          bodyEn: keepCustomEn ? sec.bodyEn : canonicalBodyEn,
          clausesAr: [...spec.clausesAr],
          clausesEn: [...spec.clausesEn],
          businessMetaAr: spec.businessMetaAr,
          businessMetaEn: spec.businessMetaEn,
          policyImportVersion: BOSLA_POLICY_IMPORT_VERSION,
          enReviewStatus: keepCustomEn
            ? (sec.enReviewStatus || 'PUBLISHED')
            : ('PENDING_REVIEW' as BoslaPolicyEnReviewStatus),
          adminEditedAr: false,
        },
      },
    };
  }

  // Never overwrite existing Admin edits; only populate missing EN fields once if Admin never touched EN
  const hasEnBody = typeof sec.bodyEn === 'string' && sec.bodyEn.trim().length > 0;
  const hasEnTitle = typeof existingRow.titleEn === 'string' && existingRow.titleEn.trim().length > 0;
  if (!sec.adminEditedEn && (!hasEnBody || !hasEnTitle)) {
    return {
      action: 'fill_missing_en',
      updateData: {
        ...(!hasEnTitle ? { titleEn: spec.titleEn } : {}),
        ...(!existingRow.seoTitleEn ? { seoTitleEn: spec.seoTitleEn } : {}),
        ...(!existingRow.seoDescriptionEn ? { seoDescriptionEn: spec.seoDescriptionEn } : {}),
        sections: {
          ...sec,
          ...(hasEnBody ? {} : { bodyEn: canonicalBodyEn }),
          clausesEn: [...spec.clausesEn],
          businessMetaEn: spec.businessMetaEn,
          policyImportVersion: sec.policyImportVersion || BOSLA_POLICY_IMPORT_VERSION,
          enReviewStatus: sec.enReviewStatus || ('PENDING_REVIEW' as BoslaPolicyEnReviewStatus),
        },
      },
    };
  }

  return { action: 'skip' };
}
