'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Bookmark, Compass, House, UserRound } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';

export function StudentDock() {
  const path = usePathname();
  const { user } = useAuth();
  const { isEn } = useI18n();
  if (user?.role !== 'STUDENT' || user.roles?.includes('INSTRUCTOR') || !path ||
    !/^\/(?:$|(?:student|courses|cart|paths|learning-paths|diplomas|pricing|events|notifications|community)(?:\/|$))/.test(path)) return null;

  const links = [
    { href: '/', Icon: House, label: isEn ? 'Home' : 'الرئيسية' },
    { href: '/courses', Icon: Compass, label: isEn ? 'Explore' : 'استكشف' },
    { href: '/student', Icon: BookOpen, label: isEn ? 'Learning' : 'تعلّمي' },
    { href: '/cart#wishlist', Icon: Bookmark, label: isEn ? 'Saved' : 'المفضلة' },
    { href: '/student/settings', Icon: UserRound, label: isEn ? 'Account' : 'حسابي' },
  ];
  return (
    <div className="student-dock h-[calc(4rem+env(safe-area-inset-bottom))] lg:hidden">
      <nav aria-label={isEn ? 'Student shortcuts' : 'اختصارات المتدرب'}
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-bosla-line bg-bosla-surface pb-[env(safe-area-inset-bottom)]">
        {links.map(({ href, Icon, label }) => {
          const selected = path === href || (href === '/courses' && path.startsWith('/courses/'));
          return (
            <Link key={href} href={href} aria-current={selected ? 'page' : undefined}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 border-t-2 text-xs font-bold ${selected ? 'border-bosla-tealText text-bosla-tealText' : 'border-transparent text-bosla-muted hover:text-bosla-ink'}`}>
              <Icon size={20} aria-hidden />
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
