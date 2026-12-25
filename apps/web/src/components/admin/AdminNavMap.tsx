import type { DashboardNavItem } from '@/components/layout/DashboardShell';
import type { SessionUser } from '@/lib/auth-context';
import React from 'react';
import {
  Award,
  BarChart3,
  BookCheck,
  Building2,
  Briefcase,
  CreditCard,
  Eye,
  FileSearch,
  FileText,
  Film,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  MessageCircle,
  MessageSquare,
  Settings,
  Ticket,
  TrendingUp,
  UserCheck,
  Users,
  Wallet,
} from 'lucide-react';

export type AdminSectionKey =
  | 'overview'
  | 'analytics'
  | 'audit'
  | 'editorial'
  | 'paths_diplomas'
  | 'media'
  | 'lms'
  | 'events'
  | 'communities'
  | 'users'
  | 'instructor_collab'
  | 'instructor_applications'
  | 'support'
  | 'memberships'
  | 'finance'
  | 'sellers'
  | 'coupons'
  | 'crm'
  | 'consultations'
  | 'b2b'
  | 'certificates'
  | 'live_editor'
  | 'cms_leads'
  | 'careers'
  | 'settings'
  | 'settings_whatsapp';

export interface AdminNavDescriptor {
  section: AdminSectionKey;
  href: string;
  label: string;
  labelEn: string;
  group: string;
  groupEn: string;
  breadcrumbGroup: string;
  breadcrumbGroupEn: string;
  requiredPerms?: string[];
  adminOnly?: boolean;
  superAdminOnly?: boolean;
  icon: (opts: { queueCount: number; eventsCount: number; usersCount: number; instructorAppsCount: number }) => React.ReactNode;
  badge?: (opts: { queueCount: number; eventsCount: number; usersCount: number; instructorAppsCount: number }) => number | undefined;
}

export const ADMIN_NAV_DESCRIPTORS: AdminNavDescriptor[] = [
  {
    section: 'overview',
    href: '/admin',
    label: 'نظرة عامة',
    labelEn: 'Overview',
    group: 'الرئيسية والتقارير',
    groupEn: 'Core & Executive Reports',
    breadcrumbGroup: 'الرئيسية والتقارير',
    breadcrumbGroupEn: 'Core & Reports',
    icon: () => <LayoutDashboard className="h-4 w-4" />,
  },
  {
    section: 'analytics',
    href: '/admin/analytics',
    label: 'التقارير والتحليلات',
    labelEn: 'Reports & analytics',
    group: 'الرئيسية والتقارير',
    groupEn: 'Core & Executive Reports',
    breadcrumbGroup: 'الرئيسية والتقارير',
    breadcrumbGroupEn: 'Core & Reports',
    requiredPerms: ['audit.read'],
    icon: () => <BarChart3 className="h-4 w-4" />,
  },
  {
    section: 'audit',
    href: '/admin/audit',
    label: 'سجل التدقيق',
    labelEn: 'Audit log',
    group: 'الرئيسية والتقارير',
    groupEn: 'Core & Executive Reports',
    breadcrumbGroup: 'الرئيسية والتقارير',
    breadcrumbGroupEn: 'Core & Reports',
    requiredPerms: ['audit.read'],
    icon: () => <FileSearch className="h-4 w-4" />,
  },
  {
    section: 'editorial',
    href: '/admin/courses',
    label: 'الكورسات والمراجعة',
    labelEn: 'Courses & review',
    group: 'المحتوى الأكاديمي والبرامج',
    groupEn: 'Academic Content & Programs',
    breadcrumbGroup: 'المحتوى الأكاديمي والبرامج',
    breadcrumbGroupEn: 'Academic Content',
    requiredPerms: ['courses.manage', 'courses.publish'],
    icon: () => <BookCheck className="h-4 w-4" />,
    badge: ({ queueCount }) => (queueCount > 0 ? queueCount : undefined),
  },
  {
    section: 'paths_diplomas',
    href: '/admin/programs',
    label: 'المسارات والدبلومات',
    labelEn: 'Learning Paths & Diplomas',
    group: 'المحتوى الأكاديمي والبرامج',
    groupEn: 'Academic Content & Programs',
    breadcrumbGroup: 'المحتوى الأكاديمي والبرامج',
    breadcrumbGroupEn: 'Academic Content',
    requiredPerms: ['courses.manage'],
    icon: () => <Layers className="h-4 w-4" />,
  },
  {
    section: 'media',
    href: '/admin/media',
    label: 'مكتبة الوسائط',
    labelEn: 'Media library',
    group: 'المحتوى الأكاديمي والبرامج',
    groupEn: 'Academic Content & Programs',
    breadcrumbGroup: 'المحتوى الأكاديمي والبرامج',
    breadcrumbGroupEn: 'Academic Content',
    requiredPerms: ['courses.manage'],
    icon: () => <Film className="h-4 w-4" />,
  },
  {
    section: 'lms',
    href: '/admin/lms',
    label: 'الجلسات وبنك الأسئلة والواجبات',
    labelEn: 'Live Sessions, Question Bank & Grading',
    group: 'التدريب والفعاليات والمجتمعات',
    groupEn: 'Training, Events & Communities',
    breadcrumbGroup: 'التدريب والفعاليات والمجتمعات',
    breadcrumbGroupEn: 'Training & Events',
    requiredPerms: ['training.coordinate', 'lms.grade'],
    icon: () => <FileText className="h-4 w-4" />,
  },
  {
    section: 'events',
    href: '/admin/events',
    label: 'الفعاليات الأوفلاين والحضور',
    labelEn: 'Offline Events & Attendance',
    group: 'التدريب والفعاليات والمجتمعات',
    groupEn: 'Training, Events & Communities',
    breadcrumbGroup: 'التدريب والفعاليات والمجتمعات',
    breadcrumbGroupEn: 'Training & Events',
    requiredPerms: ['events.manage', 'training.coordinate'],
    icon: () => <Ticket className="h-4 w-4" />,
    badge: ({ eventsCount }) => (eventsCount > 0 ? eventsCount : undefined),
  },
  {
    section: 'communities',
    href: '/admin/communities',
    label: 'إدارة المجتمعات والبلاغات',
    labelEn: 'Communities & Moderation',
    group: 'التدريب والفعاليات والمجتمعات',
    groupEn: 'Training, Events & Communities',
    breadcrumbGroup: 'التدريب والفعاليات والمجتمعات',
    breadcrumbGroupEn: 'Training & Events',
    requiredPerms: ['community.moderate'],
    icon: () => <MessageSquare className="h-4 w-4" />,
  },
  {
    section: 'users',
    href: '/admin/users',
    label: 'المستخدمون والصلاحيات',
    labelEn: 'Users & permissions',
    group: 'المستخدمون والمدربون والدعم',
    groupEn: 'Users, Instructors & Support',
    breadcrumbGroup: 'المستخدمون والمدربون والدعم',
    breadcrumbGroupEn: 'Users & Support',
    requiredPerms: ['rbac.manage', 'users.manage'],
    adminOnly: false,
    icon: () => <Users className="h-4 w-4" />,
    badge: ({ usersCount }) => (usersCount > 0 ? usersCount : undefined),
  },
  {
    section: 'instructor_collab',
    href: '/admin/instructors/tasks',
    label: 'التواصل ومهام المدربين',
    labelEn: 'Instructor Tasks & Chat',
    group: 'المستخدمون والمدربون والدعم',
    groupEn: 'Users, Instructors & Support',
    breadcrumbGroup: 'المستخدمون والمدربون والدعم',
    breadcrumbGroupEn: 'Users & Support',
    requiredPerms: ['courses.manage', 'training.coordinate'],
    icon: () => <MessageSquare className="h-4 w-4" />,
  },
  {
    section: 'instructor_applications',
    href: '/admin/instructors/applications',
    label: 'طلبات المدربين',
    labelEn: 'Instructor Applications',
    group: 'المستخدمون والمدربون والدعم',
    groupEn: 'Users, Instructors & Support',
    breadcrumbGroup: 'المستخدمون والمدربون والدعم',
    breadcrumbGroupEn: 'Users & Support',
    superAdminOnly: true,
    icon: ({ instructorAppsCount }) => (
      <span className="relative inline-flex">
        <UserCheck className="h-4 w-4" />
        {instructorAppsCount > 0 && (
          <span className="absolute -top-1 -right-1 h-2 w-2 rounded-full bg-[var(--bosla-accent)]" />
        )}
      </span>
    ),
    badge: ({ instructorAppsCount }) =>
      instructorAppsCount > 0 ? instructorAppsCount : undefined,
  },
  {
    section: 'support',
    href: '/admin/support',
    label: 'مكتب الدعم ومنح العضوية',
    labelEn: 'Support Desk & Membership Grants',
    group: 'المستخدمون والمدربون والدعم',
    groupEn: 'Users, Instructors & Support',
    breadcrumbGroup: 'المستخدمون والمدربون والدعم',
    breadcrumbGroupEn: 'Users & Support',
    requiredPerms: ['support.manage', 'membership.grant'],
    icon: () => <LifeBuoy className="h-4 w-4" />,
  },
  {
    section: 'memberships',
    href: '/admin/memberships',
    label: 'العضويات والاشتراكات',
    labelEn: 'Memberships & Subscriptions',
    group: 'العضويات والمبيعات',
    groupEn: 'Memberships and sales',
    breadcrumbGroup: 'العضويات والمبيعات',
    breadcrumbGroupEn: 'Memberships and sales',
    requiredPerms: ['settings.manage', 'finance.dashboard.read'],
    icon: () => <CreditCard className="h-4 w-4" />,
  },
  {
    section: 'finance',
    href: '/admin/finance',
    label: 'المالية والطلبات والتسويات',
    labelEn: 'Finance, Orders & Settlements',
    group: 'الحسابات والتسويات',
    groupEn: 'Finance and settlements',
    breadcrumbGroup: 'الحسابات والتسويات',
    breadcrumbGroupEn: 'Finance and settlements',
    requiredPerms: ['finance.dashboard.read', 'instructor.finance.manage', 'orders.manual_payment', 'orders.refund'],
    icon: () => <Wallet className="h-4 w-4" />,
  },
  {
    section: 'sellers',
    href: '/admin/sellers',
    label: 'البائعون وقواعد العمولات',
    labelEn: 'Sellers & Commission Rules',
    group: 'الحسابات والتسويات',
    groupEn: 'Finance and settlements',
    breadcrumbGroup: 'الحسابات والتسويات',
    breadcrumbGroupEn: 'Finance and settlements',
    requiredPerms: ['sellers.manage', 'commissions.rules.manage', 'commissions.approve'],
    icon: () => <UserCheck className="h-4 w-4" />,
  },
  {
    section: 'coupons',
    href: '/admin/coupons',
    label: 'كوبونات الخصم والعروض',
    labelEn: 'Coupons & Promotions',
    group: 'العضويات والمبيعات',
    groupEn: 'Memberships and sales',
    breadcrumbGroup: 'العضويات والمبيعات',
    breadcrumbGroupEn: 'Memberships and sales',
    requiredPerms: ['courses.manage', 'commissions.rules.manage', 'finance.dashboard.read', 'settings.manage'],
    icon: () => <Ticket className="h-4 w-4" />,
  },
  {
    section: 'crm',
    href: '/admin/crm',
    label: 'إدارة علاقات العملاء (CRM)',
    labelEn: 'Customer Relations (CRM)',
    group: 'المؤسسات وعلاقات العملاء',
    groupEn: 'Enterprise & CRM',
    breadcrumbGroup: 'المؤسسات وعلاقات العملاء',
    breadcrumbGroupEn: 'Enterprise & CRM',
    requiredPerms: ['crm.manage'],
    icon: () => <TrendingUp className="h-4 w-4" />,
  },
  {
    section: 'consultations',
    href: '/admin/company-consultations',
    label: 'طلبات استشارة الشركات',
    labelEn: 'Company consultations',
    group: 'المؤسسات وعلاقات العملاء',
    groupEn: 'Enterprise & CRM',
    breadcrumbGroup: 'المؤسسات وعلاقات العملاء',
    breadcrumbGroupEn: 'Enterprise & CRM',
    requiredPerms: ['crm.manage'],
    icon: () => <Building2 className="h-4 w-4" />,
  },
  {
    section: 'b2b',
    href: '/admin/b2b',
    label: 'المؤسسات والدفعات (B2B)',
    labelEn: 'Organizations & Cohorts (B2B)',
    group: 'المؤسسات وعلاقات العملاء',
    groupEn: 'Enterprise & CRM',
    breadcrumbGroup: 'المؤسسات وعلاقات العملاء',
    breadcrumbGroupEn: 'Enterprise & CRM',
    requiredPerms: ['b2b.manage', 'b2b.org_admin'],
    icon: () => <Building2 className="h-4 w-4" />,
  },
  {
    section: 'certificates',
    href: '/admin/certificates',
    label: 'الشهادات والقوالب والتوصيات',
    labelEn: 'Certificates, Templates & Letters',
    group: 'الشهادات والاعتماد والتوصيات',
    groupEn: 'Certificates & Credentials',
    breadcrumbGroup: 'الشهادات والاعتماد والتوصيات',
    breadcrumbGroupEn: 'Credentials',
    requiredPerms: ['certificates.issue', 'certificates.revoke', 'recommendations.manage'],
    icon: () => <Award className="h-4 w-4" />,
  },
  {
    section: 'live_editor',
    href: '/admin/live-editor',
    label: 'تخصيص الموقع (Live Editor)',
    labelEn: 'Live Visual Site Editor',
    group: 'الموقع والمحتوى والتسويق',
    groupEn: 'Website, CMS & Marketing',
    breadcrumbGroup: 'الموقع والمحتوى والتسويق',
    breadcrumbGroupEn: 'Website & Marketing',
    requiredPerms: ['settings.manage'],
    icon: () => <Eye className="h-4 w-4" />,
  },
  {
    section: 'cms_leads',
    href: '/admin/cms',
    label: 'الشركاء والآراء والمدربون',
    labelEn: 'Partners, Testimonials & Team',
    group: 'الموقع والمحتوى والتسويق',
    groupEn: 'Website, CMS & Marketing',
    breadcrumbGroup: 'الموقع والمحتوى والتسويق',
    breadcrumbGroupEn: 'Website & Marketing',
    requiredPerms: ['settings.manage'],
    icon: () => <FileText className="h-4 w-4" />,
  },
  {
    section: 'careers',
    href: '/admin/careers',
    label: 'الوظائف وطلبات التوظيف',
    labelEn: 'Careers & Job Applications',
    group: 'الموقع والمحتوى والتسويق',
    groupEn: 'Website, CMS & Marketing',
    breadcrumbGroup: 'الموقع والمحتوى والتسويق',
    breadcrumbGroupEn: 'Website & Marketing',
    requiredPerms: ['careers.manage', 'careers.applications.manage'],
    icon: () => <Briefcase className="h-4 w-4" />,
  },
  {
    section: 'settings',
    href: '/admin/settings',
    label: 'إعدادات المنصة والدفع',
    labelEn: 'Settings & Payment Gateways',
    group: 'الإعدادات والتكاملات',
    groupEn: 'Settings & Integrations',
    breadcrumbGroup: 'الإعدادات والتكاملات',
    breadcrumbGroupEn: 'Settings',
    requiredPerms: ['settings.manage'],
    icon: () => <Settings className="h-4 w-4" />,
  },
  {
    section: 'settings_whatsapp',
    href: '/admin/settings/integrations/whatsapp',
    label: 'التحقق عبر واتساب',
    labelEn: 'External Integrations: WhatsApp OTP',
    group: 'الإعدادات والتكاملات',
    groupEn: 'Settings & Integrations',
    breadcrumbGroup: 'الإعدادات ← التكاملات الخارجية',
    breadcrumbGroupEn: 'Settings -> External Integrations',
    requiredPerms: ['settings.manage'],
    icon: () => <MessageCircle className="h-4 w-4" />,
  },
];

export function hasExactSuperAdminAuthority(user: SessionUser | null): boolean {
  if (!user) return false;
  const roles = new Set([user.role, ...(user.roles || [])]);
  return roles.has('SUPER_ADMIN');
}

export function hasFullAdminAuthority(user: SessionUser | null): boolean {
  if (!user) return false;
  const roles = new Set([user.role, ...(user.roles || [])]);
  return roles.has('SUPER_ADMIN');
}

export function canAccessAdminSection(section: AdminSectionKey, user: SessionUser | null): boolean {
  if (!user) return false;
  const desc = ADMIN_NAV_DESCRIPTORS.find((d) => d.section === section);
  if (desc?.superAdminOnly) {
    return hasExactSuperAdminAuthority(user);
  }
  if (hasFullAdminAuthority(user)) return true;
  if (section === 'overview') {
    const allowedPortalRoles = [
      'ADMIN',
      'ACADEMY_MANAGER',
      'TRAINING_COORDINATOR',
      'FINANCE_OFFICER',
      'SUPPORT',
    ];
    const roles = [user.role, ...(user.roles || [])];
    return roles.some((r) => allowedPortalRoles.includes(r));
  }
  if (!desc) return false;
  if (!desc.requiredPerms || desc.requiredPerms.length === 0) return true;
  const permSet = new Set(user.permissions || []);
  return desc.requiredPerms.some((p) => permSet.has(p));
}

export function buildAdminAccordionNavItems(params: {
  activeSection: AdminSectionKey;
  user: SessionUser | null;
  locale?: 'ar' | 'en';
  queueCount?: number;
  eventsCount?: number;
  usersCount?: number;
  instructorAppsCount?: number;
  onItemNavigate?: () => void;
}): DashboardNavItem[] {
  const isEn = params.locale === 'en';
  const counts = {
    queueCount: params.queueCount ?? 0,
    eventsCount: params.eventsCount ?? 0,
    usersCount: params.usersCount ?? 0,
    instructorAppsCount: params.instructorAppsCount ?? 0,
  };

  return ADMIN_NAV_DESCRIPTORS.filter((d) => canAccessAdminSection(d.section, params.user)).map(
    (d) => ({
      id: d.section,
      label: isEn ? d.labelEn : d.label,
      group: isEn ? d.groupEn : d.group,
      href: d.href,
      active: params.activeSection === d.section,
      badge: d.badge?.(counts),
      icon: d.icon(counts),
      onClick: params.onItemNavigate,
    }),
  );
}

/**
 * Maps legacy /admin?tab=...&section=... links cleanly to dedicated /admin/... routes
 * while preserving unrelated query params (e.g., instructorId, section).
 */
export function resolveLegacyAdminRedirectUrl(searchParams: URLSearchParams): string | null {
  const legacyTab = searchParams.get('tab');
  if (!legacyTab || legacyTab === 'overview') return null;

  const extraParams = new URLSearchParams(searchParams.toString());
  extraParams.delete('tab');

  let targetPath = '/admin';
  switch (legacyTab) {
    case 'live_editor':
    case 'sections':
      targetPath = '/admin/live-editor';
      if (legacyTab === 'sections') extraParams.set('area', 'sections');
      break;
    case 'paymob_settings':
      targetPath = '/admin/settings';
      extraParams.set('section', 'paymob');
      break;
    case 'coupons_templates':
      targetPath = '/admin/coupons';
      break;
    case 'instructor_collab':
      targetPath = '/admin/instructors/tasks';
      break;
    case 'instructor_applications':
      targetPath = '/admin/instructors/applications';
      break;
    case 'editorial':
      targetPath = '/admin/courses';
      break;
    case 'finance':
      targetPath = '/admin/finance';
      break;
    case 'media':
      targetPath = '/admin/media';
      break;
    case 'events':
      targetPath = '/admin/events';
      break;
    case 'communities':
      targetPath = '/admin/communities';
      break;
    case 'users':
      targetPath = '/admin/users';
      break;
    case 'paths_diplomas':
      targetPath = '/admin/programs';
      break;
    case 'memberships':
      targetPath = '/admin/memberships';
      break;
    case 'security_certs':
      targetPath = '/admin/certificates';
      break;
    case 'cms_leads':
      targetPath = '/admin/cms';
      break;
    case 'careers':
      targetPath = '/admin/careers';
      break;
    case 'enterprise': {
      const sub = extraParams.get('section') || 'analytics';
      extraParams.delete('section');
      if (sub === 'rbac') targetPath = '/admin/users';
      else if (sub === 'sellers') targetPath = '/admin/sellers';
      else if (sub === 'finance') targetPath = '/admin/finance';
      else if (sub === 'crm') targetPath = '/admin/crm';
      else if (sub === 'b2b') targetPath = '/admin/b2b';
      else if (sub === 'lms') targetPath = '/admin/lms';
      else if (sub === 'support') targetPath = '/admin/support';
      else if (sub === 'audit') targetPath = '/admin/audit';
      else targetPath = '/admin/analytics';
      break;
    }
    default:
      return null;
  }

  const qs = extraParams.toString();
  return qs ? `${targetPath}?${qs}` : targetPath;
}
