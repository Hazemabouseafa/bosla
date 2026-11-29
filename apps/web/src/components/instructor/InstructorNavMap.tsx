import type { DashboardNavItem } from '@/components/layout/DashboardShell';
import React from 'react';
import { Award, BookOpen, FileVideo, MessageSquare, ShieldCheck, Users, Wallet } from 'lucide-react';

export type InstructorSectionKey =
  | 'courses'
  | 'videos'
  | 'communities'
  | 'collab'
  | 'recommendations'
  | 'finance';

export function buildInstructorAccordionNavItems({
  activeSection,
  onSelectSection,
  coursesCount,
  unreadCollabCount,
  recommendationsCount,
  locale = 'ar',
}: {
  activeSection: InstructorSectionKey;
  onSelectSection?: (
    section: 'courses' | 'communities' | 'collab' | 'recommendations' | 'finance',
  ) => void;
  coursesCount?: number;
  unreadCollabCount?: number;
  recommendationsCount?: number;
  locale?: 'ar' | 'en';
}): DashboardNavItem[] {
  const isEn = locale === 'en';
  const groupTeaching = isEn ? 'Teaching & Content' : 'التدريس والمحتوى';
  const groupCollab = isEn ? 'Comms & Credentials' : 'التواصل والاعتمادات';
  const groupAccount = isEn ? 'Account & Profile' : 'الحساب والملف الشخصي';

  return [
    {
      id: 'courses',
      label: isEn ? 'My Courses & Builder' : 'كورساتي ومعالج الإنشاء',
      group: groupTeaching,
      icon: <BookOpen className="h-4 w-4" />,
      href: onSelectSection ? undefined : '/instructor',
      onClick: onSelectSection ? () => onSelectSection('courses') : undefined,
      active: activeSection === 'courses',
      badge: coursesCount ? coursesCount : undefined,
    },
    {
      id: 'videos',
      label: isEn ? 'Video & Captions Library' : 'مكتبة الفيديوهات والترجمات',
      group: groupTeaching,
      icon: <FileVideo className="h-4 w-4" />,
      href: '/instructor/videos',
      active: activeSection === 'videos',
    },
    {
      id: 'communities',
      label: isEn ? 'Course Communities' : 'مجتمعات كورساتي',
      group: groupTeaching,
      icon: <Users className="h-4 w-4" />,
      href: onSelectSection ? undefined : '/instructor?section=communities',
      onClick: onSelectSection ? () => onSelectSection('communities') : undefined,
      active: activeSection === 'communities',
    },
    {
      id: 'collab',
      label: isEn ? 'Admin Tasks & Chat' : 'المهام والتواصل مع الإدارة',
      group: groupCollab,
      icon: <MessageSquare className="h-4 w-4" />,
      href: onSelectSection ? undefined : '/instructor?section=collab',
      onClick: onSelectSection ? () => onSelectSection('collab') : undefined,
      active: activeSection === 'collab',
      badge: unreadCollabCount && unreadCollabCount > 0 ? unreadCollabCount : undefined,
    },
    {
      id: 'recommendations',
      label: isEn ? 'Recommendation Requests' : 'طلبات خطابات التوصية',
      group: groupCollab,
      icon: <Award className="h-4 w-4" />,
      href: onSelectSection ? undefined : '/instructor?section=recommendations',
      onClick: onSelectSection ? () => onSelectSection('recommendations') : undefined,
      active: activeSection === 'recommendations',
      badge: recommendationsCount && recommendationsCount > 0 ? recommendationsCount : undefined,
    },
    {
      id: 'finance',
      label: isEn ? 'Statements & Competency' : 'كشف الحساب وشهادات الكفاءة',
      group: groupCollab,
      icon: <Wallet className="h-4 w-4" />,
      href: onSelectSection ? undefined : '/instructor?section=finance',
      onClick: onSelectSection ? () => onSelectSection('finance') : undefined,
      active: activeSection === 'finance',
    },
    {
      id: 'settings',
      label: isEn ? 'Settings & Security' : 'الإعدادات والأمان',
      group: groupAccount,
      icon: <ShieldCheck className="h-4 w-4" />,
      href: '/student/settings',
    },
  ];
}
