export type SiteSectionKey =
  | 'hero'
  | 'metrics'
  | 'courses'
  | 'learningPaths'
  | 'offlineEvents'
  | 'diplomas'
  | 'journey'
  | 'specializationQuiz'
  | 'instructors'
  | 'memberships'
  | 'testimonials'
  | 'partners'
  | 'b2bLead'
  | 'faqs'
  | 'footerCta';

export interface SiteSectionMeta {
  key: SiteSectionKey;
  titleAr: string;
  titleEn: string;
  descriptionAr: string;
  descriptionEn: string;
  areaAr: 'الصفحة الرئيسية' | 'التذييل العام';
  areaEn: 'Homepage' | 'Global Footer';
}

export const SITE_SECTIONS_CATALOG: SiteSectionMeta[] = [
  {
    key: 'hero',
    titleAr: 'البانر التعريفي الرئيسي (Hero)',
    titleEn: 'Primary Hero Stage',
    descriptionAr: 'القسم الافتتاحي الأول بالصورة والعنوان التعريفي وأزرار الانطلاق.',
    descriptionEn: 'Above-the-fold threshold entrance with primary visual, headline, and CTAs.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'metrics',
    titleAr: 'شريط المؤشرات والإحصائيات الرقمية',
    titleEn: 'Platform Metrics Bar',
    descriptionAr: 'شريط أرقام الدورات والمدربين وساعات التدريب والأمان الميداني.',
    descriptionEn: 'Key platform counters for courses, instructors, and training metrics.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'courses',
    titleAr: 'قسم الكورسات التدريبية المختارة',
    titleEn: 'Featured Courses Showcase',
    descriptionAr: 'شبكة الدورات المعتمدة مع أزرار التصفية حسب التخصص والمجانية.',
    descriptionEn: 'Accredited training course ribbon and category filters.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'learningPaths',
    titleAr: 'قسم المسارات التعليمية المهنية',
    titleEn: 'Career Learning Paths',
    descriptionAr: 'عرض المسارات المجمعة المتدرجة لتأهيل الطالب إلى مدير.',
    descriptionEn: 'Structured multi-course career tracks from foundations to leadership.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'offlineEvents',
    titleAr: 'قسم الفعاليات والكورسات الأوفلاين',
    titleEn: 'Workshops & Offline Events',
    descriptionAr: 'بطاقات المعسكرات الحضورية وورش العمل الميدانية وحجز التذاكر.',
    descriptionEn: 'Field bootcamps, seminars, and standalone event ticketing.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'diplomas',
    titleAr: 'قسم الدبلومات التطبيقية المعتمدة',
    titleEn: 'Accredited Applied Diplomas',
    descriptionAr: 'بطاقات الدبلومات الشاملة ومشاريع التخرج الميدانية.',
    descriptionEn: 'Applied professional diplomas and capstone programs.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'journey',
    titleAr: 'قسم خطوات رحلة التعلم (5 خطوات)',
    titleEn: '5-Step Learning Journey',
    descriptionAr: 'المخطط الحركي للتدرج التعليمي من اكتشاف التخصص حتى القيادة.',
    descriptionEn: 'Interactive curriculum progression timeline.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'specializationQuiz',
    titleAr: 'قسم بوصلة التخصص التفاعلية',
    titleEn: 'Specialization Compass Quiz',
    descriptionAr: 'الأداة التفاعلية التي ترشح المسار الأنسب بناءً على إجابات الزائر.',
    descriptionEn: 'Interactive recommendation compass guiding trainees to tracks.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'instructors',
    titleAr: 'قسم نخبة المدربين والخبراء',
    titleEn: 'Field Instructors Showcase',
    descriptionAr: 'تعريف بأساتذة المنصة والاستشاريين الميدانيين وعدد دوراتهم.',
    descriptionEn: 'Showcase of faculty specialists and course counts.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'memberships',
    titleAr: 'قسم باقات العضوية والاشتراكات',
    titleEn: 'Membership & Pricing Plans',
    descriptionAr: 'جدول ومميزات خطط الاشتراك الشهرية والسنوية للطلاب.',
    descriptionEn: 'Monthly and annual subscription tiers synced with billing.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'testimonials',
    titleAr: 'قسم آراء وتجارب المتدربين',
    titleEn: 'Trainee Testimonials',
    descriptionAr: 'بطاقات التقييمات والتوصيات المنشورة لطلاب وخريجي بوصلة.',
    descriptionEn: 'Verified trainee and graduate feedback cards.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'partners',
    titleAr: 'قسم شركاء النجاح والتدريب الصناعي',
    titleEn: 'Industry Success Partners',
    descriptionAr: 'شريط شعارات الشركات والمزارع الشريكة وزر طلب الرعاية.',
    descriptionEn: 'Partner organization logos and partnership CTA.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'b2bLead',
    titleAr: 'قسم نموذج تدريب الشركات والأفراد',
    titleEn: 'B2B Corporate Training Form',
    descriptionAr: 'نموذج استقبال طلبات التدريب المؤسسي (B2B) والاستشارات الفردية.',
    descriptionEn: 'Lead capture section for institutional and corporate cohorts.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'faqs',
    titleAr: 'قسم الأسئلة الشائعة',
    titleEn: 'Frequently Asked Questions',
    descriptionAr: 'قائمة الأسئلة والأجوبة التفاعلية حول المنصة والشهادات والدفع.',
    descriptionEn: 'Accordion Q&A on learning, verification, and payments.',
    areaAr: 'الصفحة الرئيسية',
    areaEn: 'Homepage',
  },
  {
    key: 'footerCta',
    titleAr: 'شريط الدعوة للتسجيل أعلى التذييل',
    titleEn: 'Footer Registration CTA Banner',
    descriptionAr: 'البانر التشجيعي الثابت أعلى الفوتر في جميع الصفحات العامة.',
    descriptionEn: 'Call-to-action strip above the site footer on public pages.',
    areaAr: 'التذييل العام',
    areaEn: 'Global Footer',
  },
];

export type SectionVisibilityMap = Record<SiteSectionKey, boolean>;

export function resolveSectionVisibility(
  raw?: Record<string, unknown> | null,
): SectionVisibilityMap {
  const result = {} as SectionVisibilityMap;
  for (const item of SITE_SECTIONS_CATALOG) {
    const val = raw?.[item.key];
    result[item.key] = val === false ? false : true;
  }
  return result;
}
