import type { BoslaLocale } from '@bosla/shared';

export type BadgeTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger' | 'purple';

export interface StatusMeta {
  label: string;
  labelEn?: string;
  tone: BadgeTone;
}

const localizeMeta = (
  entry: StatusMeta | undefined,
  fallback: { label: string; labelEn?: string; tone: BadgeTone },
  locale: BoslaLocale = 'ar',
): StatusMeta => {
  const target = entry ?? fallback;
  return {
    ...target,
    label: locale === 'en' ? target.labelEn || target.label : target.label,
  };
};

const COURSE_STATUS_MAP: Record<string, StatusMeta> = {
  DRAFT: { label: 'مسودة قيد التجهيز', labelEn: 'Draft', tone: 'neutral' },
  SUBMITTED_FOR_REVIEW: { label: 'قيد المراجعة الإدارية', labelEn: 'Under Admin Review', tone: 'warning' },
  CHANGES_REQUESTED: { label: 'يتطلب تعديلات', labelEn: 'Changes Requested', tone: 'danger' },
  APPROVED: { label: 'معتمد وجاهز للنشر', labelEn: 'Approved for Publish', tone: 'info' },
  PUBLISHED: { label: 'منشور للطلاب', labelEn: 'Published', tone: 'success' },
  SCHEDULED: { label: 'مجدول للنشر', labelEn: 'Scheduled', tone: 'purple' },
  UNPUBLISHED: { label: 'موقوف عن العرض', labelEn: 'Unpublished', tone: 'neutral' },
  ARCHIVED: { label: 'مؤرشف', labelEn: 'Archived', tone: 'neutral' },
};

const USER_STATUS_MAP: Record<string, StatusMeta> = {
  ACTIVE: { label: 'حساب مفعّل', labelEn: 'Active', tone: 'success' },
  ENROLLMENT_PENDING: { label: 'بانتظار استكمال التفعيل', labelEn: 'Pending Activation', tone: 'warning' },
  LOCKED: { label: 'مقفل مؤقتاً', labelEn: 'Locked', tone: 'danger' },
  SUSPENDED: { label: 'موقوف إدارياً', labelEn: 'Suspended', tone: 'danger' },
};

const PAYMENT_STATUS_MAP: Record<string, StatusMeta> = {
  PAID: { label: 'مدفوعة ومؤكدة', labelEn: 'Paid & Confirmed', tone: 'success' },
  PENDING: { label: 'قيد الانتظار', labelEn: 'Pending', tone: 'warning' },
  INITIATED: { label: 'تم بدء الدفع', labelEn: 'Initiated', tone: 'info' },
  FAILED: { label: 'عملية غير مكتملة', labelEn: 'Failed', tone: 'danger' },
  CANCELLED: { label: 'ملغاة', labelEn: 'Cancelled', tone: 'neutral' },
  REFUNDED: { label: 'مبلغ مسترد', labelEn: 'Refunded', tone: 'purple' },
};

const LEAD_STATUS_MAP: Record<string, StatusMeta> = {
  NEW: { label: 'طلب جديد', labelEn: 'New', tone: 'info' },
  CONTACTED: { label: 'تم التواصل', labelEn: 'Contacted', tone: 'warning' },
  QUALIFIED: { label: 'فرصة مؤهلة', labelEn: 'Qualified', tone: 'purple' },
  CONVERTED: { label: 'تم التعاقد', labelEn: 'Converted', tone: 'success' },
  CLOSED: { label: 'مغلق', labelEn: 'Closed', tone: 'neutral' },
};

const RECOVERY_STATUS_MAP: Record<string, StatusMeta> = {
  PENDING: { label: 'طلب معلق', labelEn: 'Pending', tone: 'warning' },
  APPROVED: { label: 'تمت الموافقة', labelEn: 'Approved', tone: 'success' },
  REJECTED: { label: 'مرفوض', labelEn: 'Rejected', tone: 'danger' },
  COMPLETED: { label: 'تم الاسترداد', labelEn: 'Completed', tone: 'success' },
};

const VIDEO_STATUS_MAP: Record<string, StatusMeta> = {
  READY: { label: 'جاهز للعرض', labelEn: 'Ready', tone: 'success' },
  PROCESSING: { label: 'جاري تجهيز الفيديو', labelEn: 'Processing', tone: 'warning' },
  UPLOADED: { label: 'في قائمة المعالجة', labelEn: 'Queued', tone: 'info' },
  FAILED: { label: 'تعذرت المعالجة', labelEn: 'Failed', tone: 'danger' },
};

export const USER_ROLE_LABELS: Record<string, string> = {
  STUDENT: 'طالب / متدرب',
  INSTRUCTOR: 'مدرب معتمد',
  ADMIN: 'مدير المنصة',
  SUPER_ADMIN: 'مدير النظام الأعلى',
  ACADEMY_MANAGER: 'مدير الأكاديمية',
  TRAINING_COORDINATOR: 'منسق التدريب',
  FINANCE_OFFICER: 'مسؤول مالي',
  AFFILIATE_SELLER: 'بائع / مسوّق بالعمولة',
  SUPPORT: 'خدمة العملاء والدعم',
};

export const USER_ROLE_LABELS_EN: Record<string, string> = {
  STUDENT: 'Student / Trainee',
  INSTRUCTOR: 'Certified Instructor',
  ADMIN: 'Platform Admin',
  SUPER_ADMIN: 'Super Admin',
  ACADEMY_MANAGER: 'Academy Manager',
  TRAINING_COORDINATOR: 'Training Coordinator',
  FINANCE_OFFICER: 'Finance Officer',
  AFFILIATE_SELLER: 'Affiliate Seller',
  SUPPORT: 'Customer Support',
};

export const COMMISSION_STATUS_MAP: Record<string, StatusMeta> = {
  ON_HOLD: { label: 'قيد الانتظار (14 يوماً)', labelEn: 'On Hold (14 days)', tone: 'warning' },
  ELIGIBLE: { label: 'مؤهلة للاعتماد', labelEn: 'Eligible for Approval', tone: 'info' },
  APPROVED: { label: 'معتمدة للصرف', labelEn: 'Approved for Payout', tone: 'purple' },
  PAID: { label: 'تم الصرف', labelEn: 'Paid Out', tone: 'success' },
  DISPUTED: { label: 'معلّقة / قيد المراجعة', labelEn: 'Disputed / Review', tone: 'danger' },
  REVERSED: { label: 'معكوسة (مستردة)', labelEn: 'Reversed (Refunded)', tone: 'neutral' },
};

export const SELLER_STATUS_MAP: Record<string, StatusMeta> = {
  PENDING: { label: 'قيد المراجعة', labelEn: 'Under Review', tone: 'warning' },
  CHANGES_REQUESTED: { label: 'مطلوب تعديلات', labelEn: 'Changes Requested', tone: 'info' },
  APPROVED: { label: 'بائع معتمد', labelEn: 'Approved Seller', tone: 'success' },
  REJECTED: { label: 'مرفوض', labelEn: 'Rejected', tone: 'danger' },
  SUSPENDED: { label: 'موقوف مؤقتاً', labelEn: 'Suspended', tone: 'danger' },
};

export const ORDER_STATUS_MAP: Record<string, StatusMeta> = {
  DRAFT: { label: 'مسودة', labelEn: 'Draft', tone: 'neutral' },
  PENDING_PAYMENT: { label: 'بانتظار السداد', labelEn: 'Pending Payment', tone: 'warning' },
  PARTIALLY_PAID: { label: 'مدفوع جزئياً', labelEn: 'Partially Paid', tone: 'info' },
  PAID: { label: 'مدفوع بالكامل', labelEn: 'Paid in Full', tone: 'success' },
  CANCELLED: { label: 'ملغى', labelEn: 'Cancelled', tone: 'neutral' },
  REFUNDED: { label: 'مسترد', labelEn: 'Refunded', tone: 'purple' },
};

export const PAYOUT_STATUS_MAP: Record<string, StatusMeta> = {
  DRAFT: { label: 'مسودة تسوية (Maker)', labelEn: 'Draft Settlement (Maker)', tone: 'warning' },
  APPROVED: { label: 'معتمدة للصرف (Checker)', labelEn: 'Approved (Checker)', tone: 'info' },
  PAID: { label: 'تم التحويل', labelEn: 'Transferred', tone: 'success' },
  FAILED: { label: 'فشل التحويل', labelEn: 'Transfer Failed', tone: 'danger' },
  CANCELLED: { label: 'ملغاة', labelEn: 'Cancelled', tone: 'neutral' },
  CARRIED_FORWARD: { label: 'مرحّلة للدورة القادمة', labelEn: 'Carried Forward', tone: 'purple' },
};

export function getCommissionStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    COMMISSION_STATUS_MAP[status || 'ON_HOLD'],
    { label: status || 'قيد الانتظار', labelEn: status || 'On Hold', tone: 'neutral' },
    locale,
  );
}

export function getSellerStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    SELLER_STATUS_MAP[status || 'PENDING'],
    { label: status || 'قيد المراجعة', labelEn: status || 'Pending', tone: 'neutral' },
    locale,
  );
}

export function getOrderStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    ORDER_STATUS_MAP[status || 'PENDING_PAYMENT'],
    { label: status || 'بانتظار السداد', labelEn: status || 'Pending Payment', tone: 'neutral' },
    locale,
  );
}

export function getPayoutStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    PAYOUT_STATUS_MAP[status || 'DRAFT'],
    { label: status || 'مسودة', labelEn: status || 'Draft', tone: 'neutral' },
    locale,
  );
}

export const DIFFICULTY_LABELS: Record<string, string> = {
  BEGINNER: 'مبتدئ',
  INTERMEDIATE: 'متوسط',
  ADVANCED: 'متقدم',
};

export const DIFFICULTY_LABELS_EN: Record<string, string> = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
};

export const BILLING_INTERVAL_LABELS: Record<string, string> = {
  MONTHLY: 'باقة شهرية',
  QUARTERLY: 'باقة ربع سنوية',
  ANNUAL: 'باقة سنوية',
};

export const BILLING_INTERVAL_LABELS_EN: Record<string, string> = {
  MONTHLY: 'Monthly Plan',
  QUARTERLY: 'Quarterly Plan',
  ANNUAL: 'Annual Plan',
};

export function getCourseStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    COURSE_STATUS_MAP[status || 'DRAFT'],
    { label: status || 'مسودة', labelEn: status || 'Draft', tone: 'neutral' },
    locale,
  );
}

export function getUserStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    USER_STATUS_MAP[status || 'ACTIVE'],
    { label: status || 'نشط', labelEn: status || 'Active', tone: 'neutral' },
    locale,
  );
}

export function getPaymentStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    PAYMENT_STATUS_MAP[status || 'PENDING'],
    { label: status || 'غير معروف', labelEn: status || 'Unknown', tone: 'neutral' },
    locale,
  );
}

export function getLeadStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    LEAD_STATUS_MAP[status || 'NEW'],
    { label: status || 'جديد', labelEn: status || 'New', tone: 'neutral' },
    locale,
  );
}

export function getRecoveryStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    RECOVERY_STATUS_MAP[status || 'PENDING'],
    { label: status || 'معلق', labelEn: status || 'Pending', tone: 'neutral' },
    locale,
  );
}

export function getVideoStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    VIDEO_STATUS_MAP[status || 'UPLOADED'],
    { label: status || 'قيد الرفع', labelEn: status || 'Uploaded', tone: 'neutral' },
    locale,
  );
}

export function getDifficultyLabel(level?: string | null, locale: BoslaLocale = 'ar'): string {
  const key = level || 'BEGINNER';
  return locale === 'en'
    ? DIFFICULTY_LABELS_EN[key] || 'Beginner'
    : DIFFICULTY_LABELS[key] || 'مبتدئ';
}

export function getRoleLabel(role?: string | null, locale: BoslaLocale = 'ar'): string {
  const key = role || 'STUDENT';
  return locale === 'en'
    ? USER_ROLE_LABELS_EN[key] || 'Student'
    : USER_ROLE_LABELS[key] || 'طالب';
}

export function getIntervalLabel(interval?: string | null, locale: BoslaLocale = 'ar'): string {
  const key = interval || 'MONTHLY';
  return locale === 'en'
    ? BILLING_INTERVAL_LABELS_EN[key] || interval || ''
    : BILLING_INTERVAL_LABELS[key] || interval || '';
}

const OFFLINE_EVENT_STATUS_MAP: Record<string, StatusMeta> = {
  DRAFT: { label: 'مسودة إدارية', labelEn: 'Admin Draft', tone: 'neutral' },
  PUBLISHED: { label: 'متاح للحجز الآن', labelEn: 'Open for Registration', tone: 'success' },
  COMPLETED: { label: 'فعالية منتهية', labelEn: 'Completed Event', tone: 'info' },
  CANCELLED: { label: 'ملغاة', labelEn: 'Cancelled', tone: 'danger' },
};

const EVENT_REG_STATUS_MAP: Record<string, StatusMeta> = {
  PENDING_PAYMENT: { label: 'بانتظار إتمام الدفع', labelEn: 'Pending Payment', tone: 'warning' },
  CONFIRMED: { label: 'حجز مؤكد ومدفوع', labelEn: 'Confirmed & Paid', tone: 'success' },
  ATTENDED: { label: 'تم الحضور', labelEn: 'Attended', tone: 'info' },
  CANCELLED: { label: 'ملغى', labelEn: 'Cancelled', tone: 'neutral' },
  REFUNDED: { label: 'مبلغ مسترد', labelEn: 'Refunded', tone: 'purple' },
};

export function getOfflineEventStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    OFFLINE_EVENT_STATUS_MAP[status || 'DRAFT'],
    { label: status || 'مسودة', labelEn: status || 'Draft', tone: 'neutral' },
    locale,
  );
}

export function getEventRegistrationStatusMeta(status?: string | null, locale: BoslaLocale = 'ar'): StatusMeta {
  return localizeMeta(
    EVENT_REG_STATUS_MAP[status || 'PENDING_PAYMENT'],
    { label: status || 'قيد المعالجة', labelEn: status || 'Processing', tone: 'neutral' },
    locale,
  );
}

export const COVER_IMAGE_PRESETS: Array<{ label: string; labelEn: string; url: string }> = [
  { label: 'إدارة المزارع والعنابر', labelEn: 'Farm & House Management', url: '/images/brand/course-farm-management.webp' },
  { label: 'الأمن الحيوي والوقاية', labelEn: 'Biosecurity & Prevention', url: '/images/brand/course-biosecurity.webp' },
  { label: 'تركيب الأعلاف والتغذية', labelEn: 'Feed Formulation & Nutrition', url: '/images/brand/course-feed-formulation.webp' },
  { label: 'التسويق والمبيعات البيطرية', labelEn: 'Veterinary Sales & Marketing', url: '/images/brand/course-vet-marketing.webp' },
  { label: 'مسار إنتاج الدواجن', labelEn: 'Poultry Production Track', url: '/images/brand/track-poultry.webp' },
  { label: 'العيادات والطب البيطري', labelEn: 'Veterinary Clinics Track', url: '/images/brand/track-vet.webp' },
  { label: 'إنتاج الألبان والماشية', labelEn: 'Dairy & Cattle Production', url: '/images/brand/track-cattle.webp' },
  { label: 'الاستزراع السمكي', labelEn: 'Aquaculture Production', url: '/images/brand/track-fish.webp' },
  { label: 'سلامة الغذاء والمصانع', labelEn: 'Food Safety & Processing', url: '/images/brand/track-food.webp' },
  { label: 'التحليلات المعملية والتشخيص', labelEn: 'Lab Diagnostics & Analysis', url: '/images/brand/track-lab.webp' },
  { label: 'الذكاء الاصطناعي في الزراعة', labelEn: 'AgriTech & AI Operations', url: '/images/brand/track-ai.webp' },
];

export interface AssignableRoleMeta {
  code: string;
  label: string;
  labelEn: string;
  portalLabel: string;
  portalLabelEn: string;
  portalHref: string;
  badgeTone: BadgeTone;
  descriptionAr: string;
  descriptionEn: string;
}

export const ALL_ASSIGNABLE_ROLES: AssignableRoleMeta[] = [
  {
    code: 'STUDENT',
    label: 'طالب / متدرب',
    labelEn: 'Student / Trainee',
    portalLabel: 'بوابة المتدرب',
    portalLabelEn: 'Student Portal',
    portalHref: '/student',
    badgeTone: 'neutral',
    descriptionAr: 'متابعة الكورسات المسجلة والشهادات والتذاكر الشخصية',
    descriptionEn: 'Access enrolled courses, certificates, and support tickets',
  },
  {
    code: 'INSTRUCTOR',
    label: 'مدرب معتمد',
    labelEn: 'Certified Instructor',
    portalLabel: 'لوحة المدرب',
    portalLabelEn: 'Instructor Portal',
    portalHref: '/instructor',
    badgeTone: 'info',
    descriptionAr: 'إدارة الكورسات المسندة والفيديوهات والواجبات وكشف الحساب المستقل',
    descriptionEn: 'Manage assigned courses, HLS videos, assignments, and statements',
  },
  {
    code: 'AFFILIATE_SELLER',
    label: 'بائع معتمد / مسوّق بالعمولة',
    labelEn: 'Affiliate Seller',
    portalLabel: 'لوحة البائع والعمولات',
    portalLabelEn: 'Seller Portal',
    portalHref: '/seller',
    badgeTone: 'success',
    descriptionAr: 'بوابة البائع المخصصة: الأكواد ورموز QR والطلبات والعمولات والتسويات الشخصية فقط',
    descriptionEn: 'Manage referral codes, QR links, attributed orders, and commission statements',
  },
  {
    code: 'SUPPORT',
    label: 'خدمة العملاء والدعم الفني',
    labelEn: 'Customer Support',
    portalLabel: 'لوحة خدمة العملاء',
    portalLabelEn: 'Support Console',
    portalHref: '/admin',
    badgeTone: 'warning',
    descriptionAr: 'لوحة تذاكر الدعم الفني: عرض التذاكر والرد عليها وإغلاقها ومتابعة الـ CRM بدون صلاحيات مالية',
    descriptionEn: 'Handle support tickets, replies, closures, and CRM without financial permissions',
  },
  {
    code: 'FINANCE_OFFICER',
    label: 'مسؤول / مراجع مالي',
    labelEn: 'Finance Officer',
    portalLabel: 'لوحة الإدارة المالية',
    portalLabelEn: 'Finance Console',
    portalHref: '/admin',
    badgeTone: 'purple',
    descriptionAr: 'لوحة العمليات المالية فقط: الدفعات والاسترداد واعتماد العمولات والتسويات (Maker-Checker) والمطابقة',
    descriptionEn: 'Manage payments, refunds, commission approvals, settlements, and reconciliation',
  },
  {
    code: 'TRAINING_COORDINATOR',
    label: 'منسق التدريب',
    labelEn: 'Training Coordinator',
    portalLabel: 'لوحة منسق التدريب',
    portalLabelEn: 'Coordinator Console',
    portalHref: '/admin',
    badgeTone: 'info',
    descriptionAr: 'لوحة التنسيق التدريبي: الجلسات والحضور والغياب وبنك الأسئلة والواجبات وقوائم الانتظار',
    descriptionEn: 'Coordinate live sessions, attendance, question banks, and assignments',
  },
  {
    code: 'ACADEMY_MANAGER',
    label: 'مدير الأكاديمية',
    labelEn: 'Academy Manager',
    portalLabel: 'لوحة مدير الأكاديمية',
    portalLabelEn: 'Manager Console',
    portalHref: '/admin',
    badgeTone: 'purple',
    descriptionAr: 'إدارة البائعين وقواعد العمولات والـ CRM والمؤسسات B2B والتدريب والدعم والتحليلات',
    descriptionEn: 'Oversee sellers, commission rules, CRM, corporate accounts, and analytics',
  },
  {
    code: 'ADMIN',
    label: 'مدير المنصة',
    labelEn: 'Platform Admin',
    portalLabel: 'لوحة الإدارة الشاملة',
    portalLabelEn: 'Admin Control Center',
    portalHref: '/admin',
    badgeTone: 'purple',
    descriptionAr: 'صلاحيات إدارية شاملة على كافة أقسام المنصة',
    descriptionEn: 'Comprehensive administrative permissions across platform modules',
  },
  {
    code: 'SUPER_ADMIN',
    label: 'مدير النظام الأعلى',
    labelEn: 'Super Admin',
    portalLabel: 'لوحة المدير الأعلى',
    portalLabelEn: 'Super Admin Center',
    portalHref: '/admin',
    badgeTone: 'purple',
    descriptionAr: 'تحكم كامل بالمنصة ومصفوفة الأدوار والصلاحيات والتدقيق والمالية',
    descriptionEn: 'Full system control over RBAC matrix, audit logs, security, and finances',
  },
];

export function getRoleBadgeTone(role?: string | null): BadgeTone {
  return ALL_ASSIGNABLE_ROLES.find((r) => r.code === role)?.badgeTone || 'neutral';
}

export function getDefaultDashboardForUser(
  user?: {
    role?: string | null;
    roles?: string[];
    organizationIds?: string[];
  } | null,
  locale: BoslaLocale = 'ar',
): {
  href: string;
  label: string;
  portalBadgeAr: string;
  portalTitleAr: string;
  portalSubtitleAr: string;
} {
  const isEn = locale === 'en';
  const primary = user?.role || 'STUDENT';
  const allRoles = new Set<string>([primary, ...(user?.roles || [])]);

  if (allRoles.has('SUPER_ADMIN') || allRoles.has('ADMIN')) {
    return {
      href: '/admin',
      label: isEn ? 'Admin Control Center' : 'لوحة الإدارة الشاملة',
      portalBadgeAr: isEn ? 'Executive Control • 360° Operations' : 'القيادة العليا • التحكم الشامل 360°',
      portalTitleAr: isEn ? 'BOSLA Super Admin Control Center' : 'لوحة المدير الأعلى لمنصة بوصلة',
      portalSubtitleAr: isEn
        ? 'Manage RBAC roles, courses, sellers, finance, CRM, institutions, and support'
        : 'إدارة الأدوار والصلاحيات، الكورسات، البائعين، المالية، الـ CRM، المؤسسات، والدعم الفني',
    };
  }
  if (primary === 'SUPPORT') {
    return {
      href: '/admin',
      label: isEn ? 'Support Dashboard' : 'لوحة خدمة العملاء',
      portalBadgeAr: isEn ? 'Customer Support Portal' : 'بوابة خدمة العملاء والدعم الفني',
      portalTitleAr: isEn ? 'Support Tickets & Recovery Center' : 'لوحة تحكم خدمة العملاء وتذاكر الدعم',
      portalSubtitleAr: isEn
        ? 'Manage support tickets, student replies, internal notes, and ticket resolution'
        : 'عرض تذاكر الدعم الفني، الرد على المتدربين، إضافة ملاحظات داخلية، وإغلاق التذاكر المحلولة',
    };
  }
  if (primary === 'FINANCE_OFFICER') {
    return {
      href: '/admin',
      label: isEn ? 'Finance Console' : 'لوحة الإدارة المالية',
      portalBadgeAr: isEn ? 'Finance & Maker-Checker Console' : 'بوابة الإدارة المالية والمراجعة (Maker-Checker)',
      portalTitleAr: isEn ? 'Finance & Reconciliation Dashboard' : 'لوحة تحكم المسؤول المالي والمراجع المالي',
      portalSubtitleAr: isEn
        ? 'Manage payments, refunds, commission approvals, monthly payouts, and reconciliation'
        : 'إدارة المدفوعات، الاستردادات، اعتماد عمولات البائعين، التسويات الشهرية، والمطابقة المالية',
    };
  }
  if (primary === 'ACADEMY_MANAGER') {
    return {
      href: '/admin',
      label: isEn ? 'Academy Manager Console' : 'لوحة مدير الأكاديمية',
      portalBadgeAr: isEn ? 'Academy Operations Portal' : 'بوابة إدارة الأكاديمية والعمليات',
      portalTitleAr: isEn ? 'Academy Manager Dashboard' : 'لوحة تحكم مدير الأكاديمية',
      portalSubtitleAr: isEn
        ? 'Approve sellers, commission rules, CRM leads, B2B organizations, and executive reports'
        : 'اعتماد البائعين وقواعد العمولات، منظومة الـ CRM، المؤسسات B2B، التدريب، والتقارير التنفيذية',
    };
  }
  if (primary === 'TRAINING_COORDINATOR') {
    return {
      href: '/admin',
      label: isEn ? 'Training Coordinator' : 'لوحة منسق التدريب',
      portalBadgeAr: isEn ? 'Academic & Training Coordination' : 'بوابة التنسيق التدريبي والأكاديمي',
      portalTitleAr: isEn ? 'Training Coordinator Dashboard' : 'لوحة تحكم منسق التدريب',
      portalSubtitleAr: isEn
        ? 'Schedule training sessions, record attendance, waitlists, quizzes, and assignments'
        : 'جدولة الجلسات التدريبية، رصد الحضور والغياب، قوائم الانتظار، بنك الأسئلة، وتصحيح الواجبات',
    };
  }
  if (primary === 'AFFILIATE_SELLER') {
    return {
      href: '/seller',
      label: isEn ? 'Seller & Commissions' : 'لوحة البائع والعمولات',
      portalBadgeAr: isEn ? 'Approved Seller Portal' : 'بوابة البائع المعتمد',
      portalTitleAr: isEn ? 'Seller & Commissions Portal' : 'لوحة البائع والعمولات',
      portalSubtitleAr: isEn
        ? 'Track referral codes, links, QR banners, attributed orders, and monthly settlements'
        : 'متابعة حصرية لأكوادك، روابط الإحالة، رموز QR، الطلبات المنسوبة، والعمولات الشهرية',
    };
  }
  if (allRoles.has('INSTRUCTOR')) {
    return {
      href: '/instructor',
      label: isEn ? 'Instructor Portal' : 'بوابة المدرب',
      portalBadgeAr: isEn ? 'Certified Instructor Studio' : 'بوابة المدرب المعتمد',
      portalTitleAr: isEn ? 'Instructor Studio & Content' : 'لوحة المدرب وإدارة المحتوى',
      portalSubtitleAr: isEn
        ? 'Manage assigned courses, HLS video lessons, assignments, and financial statements'
        : 'إدارة الكورسات المسندة والفيديوهات والواجبات وكشف الحساب المالي المستقل',
    };
  }
  return {
    href: '/student',
    label: isEn ? 'My Learning' : 'بوابتي التعليمية',
    portalBadgeAr: isEn ? 'Student Portal' : 'بوابة المتدرب',
    portalTitleAr: isEn ? 'My Learning Space' : 'مساحتي التعليمية',
    portalSubtitleAr: isEn
      ? 'Track your enrolled courses, certificates, and study progress'
      : 'متابعة الكورسات المسجلة والشهادات والتقدم الدراسي',
  };
}
