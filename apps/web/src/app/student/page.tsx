'use client';

import { normalizeSearch } from '@/lib/learning-navigation';
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Bell,
  Bookmark,
  BookOpen,
  Calendar,
  Clock,
  CreditCard,
  GraduationCap,
  Layers,
  LayoutDashboard,
  MapPin,
  MessageSquare,
  PlayCircle,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Ticket,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import {
  getDifficultyLabel,
  getEventRegistrationStatusMeta,
  getPaymentStatusMeta,
} from '@/lib/labels';
import {InterestChooser,useInterest} from '@/components/catalog/CourseDiscovery';
import { StudyHub, Today } from '@/components/student/StudyHub';
import { WeeklyPlan } from '@/components/learning/WeeklyPlan';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { DashboardTour } from '@/components/layout/DashboardTour';
import { DashboardShell, type DashboardNavItem } from '@/components/layout/DashboardShell';
import {
  ActivityGaugeCard,
  BentoCourseSpotlightCard,
  BentoKpiCard,
  BentoProgressRingCard,
  EventDatesCalendarCard,
  TopPerformersCard,
} from '@/components/dashboard/DashboardWidgets';
import { BoslaBrandLogo } from '@/components/layout/BoslaBrand';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { StudentCredentialsPanel } from '@/components/student/StudentCredentialsPanel';
import { AlertBanner, Badge, Button, Card, EmptyNotice, EmptyState, SkeletonDashboardGrid } from '@/components/ui/primitives';

type StudentWorkspaceTab = 'study' | 'overview' | 'library' | 'tracks' | 'credentials';

export default function StudentDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, requiresPasskeyEnrollment, pushToast } = useAuth();
  useI18nScopes(['learning', 'public']);
  const { locale, isEn, isRtl, t, pick, formatDate, formatEgp, formatNumber, formatApiError } =
    useI18n();
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  const [data, setData] = useState<any | null>(null);
  const [catalogCourses, setCatalogCourses] = useState<any[]>([]);
  const [catalogPaths, setCatalogPaths] = useState<any[]>([]);
  const [catalogDiplomas, setCatalogDiplomas] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<StudentWorkspaceTab>('overview');
  const [libraryQuery, setLibraryQuery] = useState('');
  const [libraryCategory, setLibraryCategory] = useState('ALL');
  const [loading, setLoading] = useState(true);
  const [canceling, setCanceling] = useState(false);
  const [catalogErrors, setCatalogErrors] = useState({ courses: false, paths: false, diplomas: false });

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const [dashRes, coursesRes, pathsRes, diplomasRes] = await Promise.allSettled([
        apiFetch<any>('/learning/dashboard'),
        apiFetch<any[]>('/catalog/courses'),
        apiFetch<any[]>('/catalog/learning-paths'),
        apiFetch<any[]>('/catalog/diplomas'),
      ]);
      setCatalogErrors({
        courses: coursesRes.status === 'rejected',
        paths: pathsRes.status === 'rejected',
        diplomas: diplomasRes.status === 'rejected',
      });
      setData(dashRes.status === 'fulfilled' ? dashRes.value : null);
      setCatalogCourses(coursesRes.status === 'fulfilled' && Array.isArray(coursesRes.value) ? coursesRes.value : []);
      setCatalogPaths(pathsRes.status === 'fulfilled' && Array.isArray(pathsRes.value) ? pathsRes.value : []);
      setCatalogDiplomas(diplomasRes.status === 'fulfilled' && Array.isArray(diplomasRes.value) ? diplomasRes.value : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login?next=/student');
      return;
    }
    if (requiresPasskeyEnrollment) {
      router.replace('/security/passkey-setup');
      return;
    }
    void loadDashboard();
  }, [authLoading, user, requiresPasskeyEnrollment, router]);

  const catalogLoadError = (message: string) => (
    <AlertBanner tone="danger">
      <p>{message}</p>
      <Button type="button" variant="outline" className="mt-3" onClick={loadDashboard}>
        {isEn ? 'Try again' : 'إعادة المحاولة'}
      </Button>
    </AlertBanner>
  );

  const handleCancelSub = async (subId: string) => {
    setCanceling(true);
    try {
      await apiFetch(`/memberships/subscriptions/${subId}/cancel`, {
        method: 'POST',
      });
      pushToast(
        isEn
          ? 'Subscription renewal cancellation scheduled at the end of current period'
          : 'تم جدولة إلغاء تجديد الاشتراك في نهاية الفترة الحالية',
        'info',
      );
      await loadDashboard();
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Failed to cancel subscription' : 'تعذر إلغاء الاشتراك'),
        ),
        'error',
      );
    } finally {
      setCanceling(false);
    }
  };

  const [interest,setInterest]=useInterest(user?.id||'guest');
  const categoriesList = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of catalogCourses) {
      if (c?.category?.slug && (c?.category?.nameAr || c?.category?.nameEn)) {
        map.set(c.category.slug, pick(c.category, 'name').text || c.category.nameAr);
      }
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [catalogCourses, pick]);

  const filteredCatalogCourses = useMemo(() => {
    const term = normalizeSearch(libraryQuery);
    return catalogCourses.filter((c) => {
      if (libraryCategory !== 'ALL' && c?.category?.slug !== libraryCategory) {
        return false;
      }
      if (!term) return true;
      const version = c?.publishedVersion;
      const text = normalizeSearch([c?.slug, version?.titleAr, version?.titleEn, version?.subtitleAr,
        version?.subtitleEn, version?.descriptionAr, version?.descriptionEn, c?.instructor?.fullName].join(' '));
      return term.split(' ').every((word) => text.includes(word));
    });
  }, [catalogCourses, libraryQuery, libraryCategory]);

  if (authLoading || !user) {
    return (
      <PublicPageLayout isRolePortal>
        <div className="py-6">
          <SkeletonDashboardGrid />
        </div>
      </PublicPageLayout>
    );
  }

  const membership = data?.membership;
  const activeSub = membership?.activeSubscription;
  const continueWatching = data?.continueWatching ?? [];
  const avgProgressPercent =
    continueWatching.length > 0
      ? Math.round(
          continueWatching.reduce(
            (sum: number, c: any) => sum + Number(c.progressPercent || 0),
            0,
          ) / continueWatching.length,
        )
      : 0;
  const completedLessonsTotal = continueWatching.reduce(
    (sum: number, c: any) => sum + Number(c.completedLessons || 0),
    0,
  );

  const navItems: DashboardNavItem[] = [
    {
      id: 'overview',
      label: isEn ? 'Learning Overview' : 'لوحة التعلم والنظرة العامة',
      group: isEn ? 'My Learning Space' : 'مساحتي التعليمية',
      icon: <LayoutDashboard className="h-4 w-4" />,
      onClick: () => setActiveTab('overview'),
      active: activeTab === 'overview',
    },
    {
      id: 'courses',
      label: isEn ? 'Course Library' : 'مكتبة الكورسات',
      group: isEn ? 'My Learning Space' : 'مساحتي التعليمية',
      icon: <BookOpen className="h-4 w-4" />,
      onClick: () => setActiveTab('library'),
      active: activeTab === 'library',
      badge: catalogCourses.length > 0 ? formatNumber(catalogCourses.length) : undefined,
    },
    {
      id: 'paths',
      label: isEn ? 'Paths & Diplomas' : 'المسارات والدبلومات',
      group: isEn ? 'My Learning Space' : 'مساحتي التعليمية',
      icon: <Layers className="h-4 w-4" />,
      onClick: () => setActiveTab('tracks'),
      active: activeTab === 'tracks',
      badge:
        catalogPaths.length + catalogDiplomas.length > 0
          ? formatNumber(catalogPaths.length + catalogDiplomas.length)
          : undefined,
    },
    {
      id: 'wishlist',
      label: isEn ? 'Cart & Saved Wishlist' : 'السلة وقائمة المحفوظات',
      group: isEn ? 'My Learning Space' : 'مساحتي التعليمية',
      icon: <Bookmark className="h-4 w-4" />,
      href: '/cart',
      badge: data?.wishlistCount > 0 ? formatNumber(data.wishlistCount) : undefined,
    },
    {
      id: 'diplomas-page',
      label: isEn ? 'All Diplomas Directory' : 'دليل الدبلومات الكامل',
      group: isEn ? 'Events & Community' : 'الفعاليات والمجتمع',
      icon: <GraduationCap className="h-4 w-4" />,
      href: '/diplomas',
    },
    {
      id: 'events',
      label: isEn ? 'Offline Events' : 'الفعاليات الأوفلاين',
      group: isEn ? 'Events & Community' : 'الفعاليات والمجتمع',
      icon: <Ticket className="h-4 w-4" />,
      href: '/events',
    },
    {
      id: 'community',
      label: isEn ? 'Q&A Community' : 'مجتمع الأسئلة والأجوبة',
      group: isEn ? 'Events & Community' : 'الفعاليات والمجتمع',
      icon: <MessageSquare className="h-4 w-4" />,
      href: '/community',
    },
    {
      id: 'credentials',
      label: isEn ? 'Certificates, Letters & Tickets' : 'الشهادات والتوصيات والتذاكر',
      group: isEn ? 'Credentials' : 'الشهادات والتوصيات',
      icon: <Award className="h-4 w-4" />,
      onClick: () => setActiveTab('credentials'),
      active: activeTab === 'credentials',
    },
    {
      id: 'verify',
      label: isEn ? 'Verify Certificates & Letters' : 'التحقق من الشهادات والتوصيات',
      group: isEn ? 'Credentials' : 'الشهادات والتوصيات',
      icon: <Award className="h-4 w-4" />,
      href: '/certificates/verify',
    },
    {
      id: 'notifications',
      label: isEn ? 'Notifications' : 'الإشعارات',
      group: isEn ? 'Account & Support' : 'الحساب والدعم',
      icon: <Bell className="h-4 w-4" />,
      href: '/notifications',
    },
    {
      id: 'settings',
      label: isEn ? 'Settings & Security' : 'الإعدادات والأمان',
      group: isEn ? 'Account & Support' : 'الحساب والدعم',
      icon: <ShieldCheck className="h-4 w-4" />,
      href: '/student/settings',
    },
  ];

  const activePlanName = activeSub
    ? pick(activeSub.plan, 'name').text ||
      (isEn ? 'Active Membership' : 'عضوية نشطة')
    : isEn
      ? 'Not subscribed yet'
      : 'غير مشترك حالياً';

  return (
    <DashboardShell
      portalBadge={t('learn.portalBadge')}
      portalTitle={
        isEn ? (
          <>
            {new Date().getHours()<12?'Good morning':'Good evening'}, <bdi>{user?.fullName}</bdi>
          </>
        ) : (
          <>
            {new Date().getHours()<12?'صباح الخير':'مساء الخير'} <bdi>{user?.fullName}</bdi>
          </>
        )
      }
      portalSubtitle={
        isEn
          ? 'Follow your lessons, structured learning paths, diplomas, memberships, and verified certificates.'
          : 'تابع دروسك، تقدم المسارات والدبلومات، واشتراكات العضوية والشهادات المعتمدة.'
      }
      navItems={navItems}
      searchPlaceholder={isEn ? 'Search course library...' : 'ابحث في مكتبة الكورسات...'}
      searchValue={libraryQuery}
      onSearchChange={(val) => {
        setLibraryQuery(val);
        if (val.trim() && activeTab !== 'library') {
          setActiveTab('library');
        }
      }}
      headerActions={
        <div className="flex flex-wrap gap-2">
          {user &&
            (user.role === 'INSTRUCTOR' || (user.roles || []).includes('INSTRUCTOR')) && (
              <Link href="/instructor" data-testid="student-open-instructor-portal">
                <Button variant="gold" size="sm">
                  <GraduationCap className="h-4 w-4" />
                  {isEn ? 'Instructor Portal' : 'لوحة المدرب'}
                </Button>
              </Link>
            )}
          <Link href="/community" className="hidden xl:inline-flex">
            <Button variant="outline" size="sm">
              <MessageSquare className="h-4 w-4" />
              {isEn ? 'Q&A Community' : 'مجتمع الأسئلة'}
            </Button>
          </Link>
          <Link href="/student/settings" className="hidden 2xl:inline-flex">
            <Button variant="outline" size="sm">
              <Settings className="h-4 w-4" />
              {t('settings.title')}
            </Button>
          </Link>
          <DashboardTour
            isEn={isEn}
            tourKey="student"
            onBeforeStart={() => setActiveTab('overview')}
            steps={[
              {
                title: isEn ? 'Welcome to Your BOSLA Student Dashboard' : 'أهلاً بك في لوحة تحكم المتدرب بـ BOSLA',
                detail: isEn
                  ? 'Let us take a quick guided tour of your learning workspace, courses, progress indicators, memberships, and certificates.'
                  : 'جولة تفاعلية سريعة تتعرف خلالها على مساحتك التعليمية، استئناف الدروس، الكورسات، خطط الاشتراك، والشهادات.',
              },
              {
                selector: '#dashboard-sidebar-nav nav',
                side: isEn ? 'right' : 'left',
                align: 'start',
                title: isEn ? 'Workspace Navigation Menu' : 'قائمة التنقل الرئيسية',
                detail: isEn
                  ? 'Jump quickly between Overview, Course Library, Paths & Diplomas, Security & Account Settings, and the Q&A Community.'
                  : 'تنقّل بسرعة بين النظرة العامة، مكتبة الكورسات، المسارات والدبلومات، إعدادات الأمان والحساب، ومجتمع الأسئلة.',
              },
              {
                target: 'student-spotlight',
                side: 'bottom',
                title: isEn ? 'Quick Resume & Membership Status' : 'بطاقة الاستئناف السريع والاشتراك',
                detail: isEn
                  ? 'See your active membership status, unlocked courses, and jump right back into your latest lesson from the exact timestamp.'
                  : 'تابع حالة اشتراكك وعدد الدروس المكتملة، واستكمل آخر درس شاهدته من نفس الثانية بضغطة واحدة.',
              },
              {
                target: 'student-learning',
                side: 'bottom',
                title: isEn ? 'Your Learning Library Tabs' : 'تبويبات مكتبة التعلّم',
                detail: isEn
                  ? 'Switch between your activity Overview, full Course Library, Learning Paths & Diplomas, and your Events, Certificates & Billing.'
                  : 'استعرض النظرة العامة، أو افتح مكتبة الكورسات، أو المسارات والدبلومات، أو الفعاليات والشهادات والمدفوعات.',
              },
              {
                target: 'student-kpis',
                side: 'top',
                title: isEn ? 'Live Learning Metrics' : 'مؤشرات التعلّم والإنجاز',
                detail: isEn
                  ? 'Track your overall lesson completion progress, total courses unlocked for your account, certificates, and passkey security.'
                  : 'راقب نسبة تقدمك، الكورسات المفتوحة لحسابك، الشهادات المعتمدة، ومفاتيح الأمان في لمحة واحدة.',
              },
              {
                target: 'student-my-courses',
                side: 'top',
                title: isEn ? 'My Courses & Resume Learning' : 'كورساتي واستئناف التعلّم',
                detail: isEn
                  ? 'Open any enrolled or free course directly in our protected video player and pick up right where you paused.'
                  : 'افتح أي كورس مسجل أو مجاني مباشرة في المشغّل المحمي وأكمل من النقطة التي توقفت عندها.',
              },
              {
                target: 'student-catalog',
                side: 'bottom',
                title: isEn ? 'Browse All Academy Courses' : 'تصفح كتالوج الكورسات',
                detail: isEn
                  ? 'Open the full catalog to compare specialized courses in veterinary medicine, animal production, and agribusiness.'
                  : 'افتح الكتالوج الكامل لاستكشاف ومقارنة الدورات التطبيقية في الطب البيطري والإنتاج الحيواني والأجريبيزنس.',
              },
              ...(!activeSub ? [{
                target: 'student-plans',
                side: 'bottom' as const,
                title: isEn ? 'Membership Plans & Upgrade' : 'خطط الاشتراك والعضوية',
                detail: isEn
                  ? 'Compare monthly and annual plans to see which curated courses, learning paths, and diplomas each membership unlocks.'
                  : 'قارن باقات العضوية الشهرية والسنوية واعرف الكورسات والمسارات الشاملة التي تفتحها كل باقة.',
              }] : []),
            ]}
          />
          {!loading && data && !activeSub && <Button asChild variant="outline" size="sm">
            <Link href="/pricing" data-bosla-tour="student-plans">
              {isEn ? 'Upgrade membership' : 'الترقية للعضوية'}
            </Link>
          </Button>}
          <Link href="/courses" data-bosla-tour="student-catalog">
            <Button variant="primary" size="sm">
              <BookOpen className="h-4 w-4" />
              <span data-bosla-i18n-key="dash.browseCourses">{t('dash.browseCourses')}</span>
            </Button>
          </Link>
        </div>
      }
      sidebarFooter={
        <div className="space-y-1">
          <p className="font-extrabold text-bosla-ink">
            {isEn ? 'Membership Status' : 'حالة العضوية'}
          </p>
          <p
            data-bosla-dynamic-source="student.membership"
            data-bosla-dynamic-label={
              isEn
                ? 'Student Active Membership (DB Read-Only)'
                : 'حالة اشتراك المتدرب (بيانات فعلية من النظام)'
            }
            className="text-[var(--bosla-accent)] font-bold"
          >
            {activePlanName}
          </p>
        </div>
      }
    >
      {loading ? (
        <div className="py-2">
          <SkeletonDashboardGrid />
        </div>
      ) : !data ? (
        <AlertBanner tone="danger"><div className="space-y-3">
          <p>{isEn ? "Your learning dashboard could not be loaded." : "تعذّر تحميل بيانات لوحة التعلّم."}</p>
          <Button onClick={loadDashboard}>{isEn ? "Try again" : "إعادة المحاولة"}</Button>
        </div></AlertBanner>
      ) : (() => {
        const watchedIds = new Set((data?.continueWatching ?? []).map((c: any) => c.courseId));
        const mergedCourses = [
          ...(data?.continueWatching ?? []),
          ...((data?.enrolledCourses ?? []).filter((c: any) => !watchedIds.has(c.courseId))),
        ];
        const resumeCourse = mergedCourses.find((course) => course.totalLessons > course.completedLessons) ?? mergedCourses[0] ?? null;
        const interests = new Set(catalogCourses
          .filter(course => watchedIds.has(course.id) && course.category?.slug)
          .map(course => course.category.slug));
        const enrolledIds = new Set(mergedCourses.map(course => course.courseId));
        const suggestions = catalogCourses.filter(course =>
          !enrolledIds.has(course.id) && (interest ? interest===course.category?.slug : interests.has(course.category?.slug))).slice(0, 3);
        const certsCount = Number(data?.certificates?.length ?? 0);
        const entitledIds = new Set<string>(membership?.entitledCourseIds ?? []);
        const entitledCount = Number(membership?.entitledCourseIds?.length ?? 0);
        const pathsAvg = (data?.pathProgress ?? []).length
          ? Math.round(
              data.pathProgress.reduce((s: number, p: any) => s + Number(p.progressPercent || 0), 0) /
                data.pathProgress.length,
            )
          : 0;
        const diplomasAvg = (data?.diplomaProgress ?? []).length
          ? Math.round(
              data.diplomaProgress.reduce((s: number, d: any) => s + Number(d.progressPercent || 0), 0) /
                data.diplomaProgress.length,
            )
          : 0;

        const studentCalendarEvents = [
          ...(data?.eventRegistrations ?? []).map((reg: any) => ({
            id: reg.id,
            titleAr:
              pick(reg.event, 'title').text ||
              (isEn ? 'Offline Event' : 'فعالية أوفلاين'),
            startsAt: reg.event?.startsAt || new Date().toISOString(),
            cityAr: pick(reg.event, 'city').text || reg.event?.cityAr,
          })),
          ...((data?.lmsSchedule?.sessions ?? []).map((sess: any) => ({
            id: `sess-${sess.id}`,
            titleAr: `${isEn ? 'Session' : 'جلسة'}: ${pick(sess, 'title').text || sess.titleAr}`,
            startsAt: sess.startsAt,
            cityAr:
              pick(sess, 'venue').text ||
              sess.venueAr ||
              (isEn ? 'Online / Live Stream' : 'أونلاين / بث مباشر'),
          }))),
        ];

        const leaderboardItems = [
          ...(data?.pathProgress ?? []).map((p: any) => ({
            id: `p-${p.id}`,
            name: pick(p, 'title').text || p.titleAr,
            subtitle: isEn
              ? `${formatNumber(p.completedRequiredCourses)}/${formatNumber(p.totalRequiredCourses)} courses`
              : `${formatNumber(p.completedRequiredCourses)}/${formatNumber(p.totalRequiredCourses)} كورسات`,
            score: `${formatNumber(p.progressPercent)}%`,
          })),
          ...(data?.diplomaProgress ?? []).map((d: any) => ({
            id: `d-${d.id}`,
            name: pick(d, 'title').text || d.titleAr,
            subtitle: isEn
              ? `${formatNumber(d.completedRequiredCourses)}/${formatNumber(d.totalRequiredCourses)} courses`
              : `${formatNumber(d.completedRequiredCourses)}/${formatNumber(d.totalRequiredCourses)} كورسات`,
            score: `${formatNumber(d.progressPercent)}%`,
          })),
        ].slice(0, 3);

        const workspaceTabs: Array<{ id: StudentWorkspaceTab; label: string; count?: number }> = [
          { id: 'overview', label: isEn ? 'Overview & Activity' : 'نظرة عامة والنشاط' },
          { id:'study',label:isEn?'Study and notes':'مذاكرتي وملاحظاتي' },
          { id: 'library', label: isEn ? 'Course Library' : 'مكتبة الكورسات', count: catalogCourses.length },
          {
            id: 'tracks',
            label: isEn ? 'Paths & Diplomas' : 'المسارات والدبلومات',
            count: catalogPaths.length + catalogDiplomas.length,
          },
          {
            id: 'credentials',
            label: isEn ? 'Events, Certificates & Billing' : 'الفعاليات والشهادات والمدفوعات',
            count: (data?.certificates?.length ?? 0) + (data?.eventRegistrations?.length ?? 0),
          },
        ];

        return (
      <div className="space-y-6">
        {/* Personalized Trainee Welcome Spotlight */}
        <section
          data-sc-spotlight=""
          data-bosla-tour="student-spotlight"
          className="rounded-2xl border border-bosla-line bg-bosla-surface p-5 sm:p-6"
        >
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-4 min-w-0">
              <div className="hidden sm:flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl border border-bosla-line bg-bosla-deep p-3.5 shadow-sm">
                <BoslaBrandLogo
                  alt={isEn ? 'BOSLA Academy' : 'أكاديمية بوصلة'}
                  className="h-12 w-12 object-contain"
                />
              </div>
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={activeSub ? 'success' : 'info'}>
                    {activeSub
                      ? activePlanName
                      : isEn
                        ? 'BOSLA Academy Trainee'
                        : 'متدرب في أكاديمية بوصلة'}
                  </Badge>
                  <span className="text-xs font-medium text-bosla-muted tabular-nums">
                    {isEn
                      ? `${formatNumber(entitledCount)} courses unlocked • ${formatNumber(completedLessonsTotal)} lessons completed`
                      : `${formatNumber(entitledCount)} كورس متاح • ${formatNumber(completedLessonsTotal)} درس مكتمل`}
                  </span>
                </div>
                <h2 className="text-xl sm:text-2xl font-extrabold text-bosla-ink truncate">
                  {resumeCourse
                    ? isEn
                      ? `Continue: ${pick(resumeCourse, 'title').text || resumeCourse.titleAr}`
                      : `استكمل رحلتك: ${pick(resumeCourse, 'title').text || resumeCourse.titleAr}`
                    : isEn
                      ? 'Welcome to Your Learning Space'
                      : 'أهلاً بك في مساحتك التعليمية الخاصة'}
                </h2>
                <p className="text-xs sm:text-sm text-bosla-muted leading-relaxed max-w-2xl">
                  {resumeCourse
                    ? isEn
                      ? `Completed ${formatNumber(resumeCourse.completedLessons)} of ${formatNumber(resumeCourse.totalLessons)} lessons (${formatNumber(resumeCourse.progressPercent)}%).`
                      : `أنجزت ${formatNumber(resumeCourse.completedLessons)} من أصل ${formatNumber(resumeCourse.totalLessons)} درساً (${formatNumber(resumeCourse.progressPercent)}%).`
                    : isEn
                      ? 'Start by picking your first course or structured learning path from the available library.'
                      : 'ابدأ باختيار أول كورس أو مسار تعليمي من المكتبة المتاحة لك داخل البوابة.'}
                </p>
              </div>
            </div>

            {resumeCourse && (
              <Link href={`/learn/${resumeCourse.slug}`} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-bosla-primary px-4 font-semibold text-bosla-ctaInk">
                <PlayCircle className="h-4 w-4" />
                {resumeCourse.progressPercent === 100 ? (isEn ? 'Review course' : 'راجع الكورس')
                  : resumeCourse.lastWatchedAt ? t('learn.continueWatching') : (isEn ? 'Start course' : 'ابدأ الكورس')}
              </Link>
            )}
          </div>
        </section>

        {/* Segmented Dashboard Tabs */}
        <div
          data-bosla-tour="student-learning"
          role="tablist"
          aria-label={isEn ? 'Student portal sections' : 'أقسام بوابة المتدرب'}
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-bosla-line bg-[var(--bosla-surface-card)] p-1.5"
        >
          {workspaceTabs.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-[#5E22DC] text-white shadow-sm'
                    : 'text-bosla-muted hover:bg-[var(--bosla-surface-raised)] hover:text-bosla-ink'
                }`}
              >
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[11px] tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-[var(--bosla-surface-raised)] text-[var(--bosla-accent)]'
                    }`}
                  >
                    {formatNumber(tab.count)}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {activeTab==='study' && <StudyHub key={user?.id} completed={data?.completedDates??[]} schedule={data?.lmsSchedule}/>}
        {activeTab === 'library' && (
          <section className="space-y-5">
            {!activeSub && (
              <Card className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
                <div>
                  <h2 className="font-bold">{isEn ? 'Learn with a membership' : 'اتعلّم مع العضوية'}</h2>
                  <p className="mt-1 text-sm text-bosla-muted">
                    {isEn ? 'See which courses and learning paths each plan includes.' : 'شوف الكورسات والمسارات المشمولة في كل باقة.'}
                  </p>
                </div>
                <Button asChild size="sm"><Link href="/pricing">{isEn ? 'Upgrade membership' : 'الترقية للعضوية'}</Link></Button>
              </Card>
            )}
            <Card className="p-4 sm:p-5 space-y-4">
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-bosla-ink">
                    {isEn
                      ? `Available Course Library (${formatNumber(filteredCatalogCourses.length)})`
                      : `مكتبة الكورسات المتاحة (${formatNumber(filteredCatalogCourses.length)})`}
                  </h2>
                  <p className="text-xs text-bosla-muted">
                    {isEn
                      ? 'Browse all published courses and launch the learning player directly from your dashboard.'
                      : 'تصفح جميع الكورسات المنشورة وافتح المشغل التعليمي مباشرة من داخل لوحتك.'}
                  </p>
                </div>
                <div className="relative w-full md:w-72">
                  <Search className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-bosla-muted" />
                  <input
                    type="search"
                    value={libraryQuery}
                    onChange={(e) => setLibraryQuery(e.target.value)}
                    placeholder={
                      isEn ? 'Search by title or instructor...' : 'ابحث بالعنوان أو المدرب...'
                    }
                    className="h-10 w-full rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] ps-9 pe-3 text-xs font-medium text-bosla-ink placeholder:text-bosla-muted/70 focus:border-[var(--bosla-accent)] focus:outline-none"
                  />
                </div>
              </div>

              {categoriesList.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLibraryCategory('ALL')}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      libraryCategory === 'ALL'
                        ? 'bg-[#5E22DC] text-white'
                        : 'border border-bosla-line bg-[var(--bosla-surface-raised)] text-bosla-muted hover:text-bosla-ink'
                    }`}
                  >
                    {t('courses.allCategories')}
                  </button>
                  {categoriesList.map((cat) => (
                    <button
                      key={cat.slug}
                      type="button"
                      onClick={() => setLibraryCategory(cat.slug)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        libraryCategory === cat.slug
                          ? 'bg-[#5E22DC] text-white'
                          : 'border border-bosla-line bg-[var(--bosla-surface-raised)] text-bosla-muted hover:text-bosla-ink'
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>
              )}
            </Card>

            {catalogErrors.courses ? (
              catalogLoadError(isEn ? 'Unable to load the course library.' : 'تعذّر تحميل مكتبة الكورسات.')
            ) : filteredCatalogCourses.length === 0 ? (
              <EmptyState
                title={isEn ? 'No matching courses found' : 'لا توجد كورسات مطابقة'}
                description={
                  isEn
                    ? 'Try a different keyword or browse all specialties.'
                    : 'جرّب تغيير كلمة البحث أو استعراض جميع التخصصات.'
                }
                action={
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setLibraryQuery('');
                      setLibraryCategory('ALL');
                    }}
                  >
                    {isEn ? 'Reset Filters' : 'إعادة ضبط البحث'}
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {filteredCatalogCourses.map((course: any) => {
                  const lessonCount = (course.publishedVersion?.sections ?? []).reduce(
                    (acc: number, s: any) => acc + (s.lessons?.length ?? 0),
                    0,
                  );
                  const isEntitled = Boolean(course.isFree) || entitledIds.has(course.id);
                  const courseProgress = mergedCourses.find((m: any) => m.courseId === course.id);
                  const canStart = isEntitled || Boolean(courseProgress);
                  const courseHref = canStart ? `/learn/${course.slug}` : `/courses/${course.slug}`;
                  const cTitle =
                    pick(course.publishedVersion, 'title').text || course.slug;
                  const cSub =
                    pick(course.publishedVersion, 'subtitle').text ||
                    pick(course.publishedVersion, 'description').text;
                  const catName = pick(course.category, 'name').text;
                  return (
                    <Card key={course.id} spotlight className="group bosla-card-hover flex flex-col overflow-hidden p-0">
                      <Link href={courseHref} className="bosla-image-frame relative h-44 overflow-hidden bg-[#0B1440]">
                        <img
                          src={course.publishedVersion?.thumbnailUrl || '/images/brand/course-biosecurity.webp'}
                          alt={cTitle}
                          className="bosla-card-media h-full w-full object-cover"
                        />
                        <div className="absolute top-3 start-3 flex flex-wrap gap-1.5">
                          {course.isFree ? (
                            <Badge tone="success">{t('courses.freeBadge')}</Badge>
                          ) : isEntitled ? (
                            <Badge tone="info">{isEn ? 'Unlocked' : 'متاح بحسابك'}</Badge>
                          ) : (
                            <Badge tone="warning">{formatEgp(course.priceCents)}</Badge>
                          )}
                        </div>
                      </Link>
                      <div className="flex flex-1 flex-col p-5 space-y-3">
                        <div className="space-y-1.5">
                          <span className="text-xs font-semibold text-[var(--bosla-accent)]">
                            {catName}
                          </span>
                          <Link href={courseHref}>
                            <h3 className="text-base font-bold text-bosla-ink group-hover:text-[var(--bosla-accent)] transition-colors line-clamp-2">
                              {cTitle}
                            </h3>
                          </Link>
                          <p className="text-xs text-bosla-muted line-clamp-2 leading-relaxed">
                            {cSub}
                          </p>
                        </div>

                        <div className="mt-auto space-y-3 pt-2 border-t border-bosla-line">
                          <div className="flex items-center justify-between text-xs text-bosla-muted tabular-nums">
                            <span className="inline-flex items-center gap-1">
                              <PlayCircle className="h-3.5 w-3.5 text-[var(--bosla-accent)]" />
                              {t('courses.lessonsCount', { count: formatNumber(lessonCount) })}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 text-[var(--bosla-accent)]" />
                              {formatNumber(course.publishedVersion?.durationMinutes ?? 0)}{' '}
                              {isEn ? 'min' : 'د'}
                            </span>
                            <span>{getDifficultyLabel(course.difficulty, locale).split('—')[0]}</span>
                          </div>
                          {courseProgress && (
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bosla-surface-raised)]">
                                <div
                                  className="h-full rounded-full bg-emerald-500 dark:bg-[#77E2B5]"
                                  style={{ width: `${Math.max(4, courseProgress.progressPercent || 0)}%` }}
                                />
                              </div>
                              <span className="text-[11px] font-semibold text-emerald-700 dark:text-[#77E2B5] tabular-nums">
                                {formatNumber(courseProgress.progressPercent || 0)}%
                              </span>
                            </div>
                          )}
                          <div className="flex items-center gap-2">
                            <Button asChild variant="primary" size="sm" className="flex-1">
                              <Link href={courseHref}>
                                {canStart && <PlayCircle className="h-4 w-4" />}
                                {!canStart ? (isEn ? 'View course' : 'تفاصيل الكورس')
                                  : courseProgress?.progressPercent === 100 ? (isEn ? 'Review course' : 'راجع الكورس')
                                  : courseProgress?.lastWatchedAt || courseProgress?.progressPercent > 0
                                    ? (isEn ? 'Resume lesson' : 'كمّل الدرس')
                                    : (isEn ? 'Start course' : 'ابدأ الكورس')}
                              </Link>
                            </Button>
                            {canStart && (
                              <Link href={`/courses/${course.slug}`} className="px-2 py-3 text-sm font-semibold text-bosla-ink hover:underline">
                                {isEn ? 'Details' : 'التفاصيل'}
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === 'tracks' && (
          <section className="space-y-8">
            {/* Learning Paths */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-bold text-bosla-ink">
                  <Layers className="h-5 w-5 text-[var(--bosla-accent)]" />
                  {isEn
                    ? `Structured Learning Paths (${formatNumber(catalogPaths.length)})`
                    : `المسارات المهنية المنظمة (${formatNumber(catalogPaths.length)})`}
                </h2>
                <Link
                  href="/learning-paths"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--bosla-accent)] hover:underline"
                >
                  <span>{isEn ? 'All Learning Paths' : 'الصفحة الكاملة للمسارات'}</span>
                  <ArrowIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
              {catalogErrors.paths ? (
                catalogLoadError(isEn ? 'Unable to load learning paths.' : 'تعذّر تحميل المسارات.')
              ) : catalogPaths.length === 0 ? (
                <EmptyNotice>{isEn ? 'No learning paths are available.' : 'لا توجد مسارات متاحة حاليًا.'}</EmptyNotice>
              ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {catalogPaths.map((p: any) => {
                  const prog = (data?.pathProgress ?? []).find((x: any) => x.id === p.id);
                  return (
                    <Card key={p.id} spotlight className="p-6 flex flex-col justify-between gap-4">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone={p.includedInMembership === false ? 'warning' : 'success'}>
                            {p.includedInMembership === false
                              ? isEn
                                ? 'Standalone Purchase'
                                : 'اشتراك مستقل'
                              : t('courses.membershipBadge')}
                          </Badge>
                          <span className="text-xs text-bosla-muted tabular-nums">
                            {isEn
                              ? `${formatNumber(p.courses?.length ?? 0)} sequential courses`
                              : `${formatNumber(p.courses?.length ?? 0)} كورسات متتابعة`}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-bosla-ink">
                          {pick(p, 'title').text || p.titleAr}
                        </h3>
                        <p className="text-xs sm:text-sm text-bosla-muted leading-relaxed line-clamp-2">
                          {pick(p, 'description').text || p.descriptionAr}
                        </p>
                      </div>
                      <div className="space-y-3 border-t border-bosla-line pt-3">
                        {prog && (
                          <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-[#77E2B5] font-semibold tabular-nums">
                            <span>
                              {isEn ? 'Your progress: ' : 'تقدمك: '}
                              {formatNumber(prog.completedRequiredCourses)}/
                              {formatNumber(prog.totalRequiredCourses)}
                            </span>
                            <span>{formatNumber(prog.progressPercent)}%</span>
                          </div>
                        )}
                        <Link href={`/learning-paths/${p.slug}`} className="block">
                          <Button variant="primary" size="sm" className="w-full justify-between">
                            <span>
                              {isEn ? 'View Path Roadmap & Start' : 'عرض خارطة المسار والبدء'}
                            </span>
                            <ArrowIcon className="h-4 w-4" />
                          </Button>
                        </Link>
                      </div>
                    </Card>
                  );
                })}
              </div>
              )}
            </div>

            {/* Applied Diplomas */}
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-bold text-bosla-ink">
                  <GraduationCap className="h-5 w-5 text-amber-500 dark:text-[#F5B94A]" />
                  {isEn
                    ? `Accredited Applied Diplomas (${formatNumber(catalogDiplomas.length)})`
                    : `الدبلومات التطبيقية المعتمدة (${formatNumber(catalogDiplomas.length)})`}
                </h2>
                <Link
                  href="/diplomas"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--bosla-accent)] hover:underline"
                >
                  <span>{isEn ? 'All Diplomas Directory' : 'دليل الدبلومات الكامل'}</span>
                  <ArrowIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
              {catalogErrors.diplomas ? (
                catalogLoadError(isEn ? 'Unable to load diplomas.' : 'تعذّر تحميل الدبلومات.')
              ) : catalogDiplomas.length === 0 ? (
                <EmptyNotice>{isEn ? 'No diplomas are available.' : 'لا توجد دبلومات متاحة حاليًا.'}</EmptyNotice>
              ) : (
              <div className="grid gap-5 md:grid-cols-2">
                {catalogDiplomas.map((d: any) => {
                  const prog = (data?.diplomaProgress ?? []).find((x: any) => x.id === d.id);
                  return (
                    <Card key={d.id} spotlight className="p-6 flex flex-col justify-between gap-4">
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge tone="warning">
                            <GraduationCap className="h-3.5 w-3.5" />
                            {isEn
                              ? `${formatNumber(d.totalHours ?? 0)} applied hours`
                              : `${formatNumber(d.totalHours ?? 0)} ساعة تطبيقية`}
                          </Badge>
                          <span className="text-xs text-bosla-muted tabular-nums">
                            {isEn
                              ? `${formatNumber(d.courses?.length ?? 0)} modules`
                              : `${formatNumber(d.courses?.length ?? 0)} وحدات تدريبية`}
                          </span>
                        </div>
                        <h3 className="text-lg font-bold text-bosla-ink">
                          {pick(d, 'title').text || d.titleAr}
                        </h3>
                        <p className="text-xs sm:text-sm text-bosla-muted leading-relaxed line-clamp-2">
                          {pick(d, 'description').text || d.descriptionAr}
                        </p>
                      </div>
                      <div className="space-y-3 border-t border-bosla-line pt-3">
                        {prog && (
                          <div className="flex items-center justify-between text-xs text-amber-600 dark:text-[#F5B94A] font-semibold tabular-nums">
                            <span>
                              {isEn ? 'Completion: ' : 'الإنجاز: '}
                              {formatNumber(prog.completedRequiredCourses)}/
                              {formatNumber(prog.totalRequiredCourses)}
                            </span>
                            <span>{formatNumber(prog.progressPercent)}%</span>
                          </div>
                        )}
                        <Link href={`/diplomas/${d.slug}`} className="block">
                          <Button variant="gold" size="sm" className="w-full justify-between">
                            <span>
                              {isEn
                                ? 'Explore Diploma Details & Enroll'
                                : 'استعراض تفاصيل الدبلومة والتقديم'}
                            </span>
                            <ArrowIcon className="h-4 w-4" />
                          </Button>
                        </Link>
                      </div>
                    </Card>
                  );
                })}
              </div>
              )}
            </div>
          </section>
        )}

        {activeTab === 'overview' && (
        <>
        {data.savedCartCount > 0 && (
          <Link href="/cart" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line bg-bosla-surface p-4 text-sm text-bosla-ink hover:border-bosla-tealText">
            <span>{isEn ? 'You still have courses in your cart.' : 'لسه فيه كورسات محفوظة في سلتك.'}</span>
            <span className="font-bold text-bosla-tealText underline">{isEn ? 'Review cart' : 'راجع السلة'}</span>
          </Link>
        )}
        <Today schedule={data.lmsSchedule}/>
        {user && <WeeklyPlan key={user.id} owner={user.id} isEn={isEn} completed={data.completedDates ?? []}
          schedule={data.lmsSchedule} attempts={data.quizAttempts ?? []} />}
        {user&&categoriesList.length>0&&<div>
          <InterestChooser owner={user.id} interest={interest} setInterest={setInterest} categories={categoriesList.map(c=>[c.slug,c.name])}/>
          {interest&&!suggestions.length&&<p className="py-2 text-sm text-bosla-muted">{isEn?'No new courses in this specialty right now.':'مفيش كورسات جديدة في التخصص ده حاليًا.'}</p>}
        </div>}
        {suggestions.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-bosla-ink">{isEn ? 'More in your specialties' : 'كورسات في نفس تخصصاتك'}</h2>
            <div className="grid gap-3 md:grid-cols-3">
              {suggestions.map(course => (
                <Link key={course.id} href={`/courses/${course.slug}`}
                  className="rounded-xl border border-bosla-line bg-bosla-surface p-4 hover:border-bosla-tealText">
                  <span className="text-xs text-bosla-muted">{pick(course.category, 'name').text}</span>
                  <strong className="mt-1 block text-bosla-ink">{pick(course.publishedVersion ?? course, 'title').text || course.slug}</strong>
                </Link>
              ))}
            </div>
          </section>
        )}
        {/* Interactive Progress Rings Strip */}
        <div className="grid gap-4 md:grid-cols-3">
          <BentoProgressRingCard
            title={isEn ? 'Active Courses Progress' : 'إنجاز الكورسات الجارية'}
            subtitle={
              isEn
                ? `Completed ${formatNumber(completedLessonsTotal)} lessons across active courses`
                : `أنهيت ${formatNumber(completedLessonsTotal)} درساً عبر كورساتك النشطة`
            }
            percent={avgProgressPercent}
            tone="accent"
            ringLabel={isEn ? 'Courses' : 'كورس'}
          />
          <BentoProgressRingCard
            title={isEn ? 'Learning Paths Mastery' : 'إتقان المسارات المهنية'}
            subtitle={
              isEn
                ? 'Average completion across sequential courses in your paths'
                : 'متوسط إتمام الكورسات المتسلسلة داخل مساراتك'
            }
            percent={pathsAvg}
            tone="emerald"
            ringLabel={isEn ? 'Paths' : 'مسار'}
          />
          <BentoProgressRingCard
            title={isEn ? 'Applied Diplomas' : 'الدبلومات التطبيقية'}
            subtitle={
              isEn
                ? 'Module completion and capstone assessment progress'
                : 'نسبة استيفاء الوحدات ومتطلبات مشروع التخرج'
            }
            percent={diplomasAvg}
            tone="gold"
            ringLabel={isEn ? 'Diplomas' : 'دبلومة'}
          />
        </div>

        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_316px] items-start">
          {/* CENTER MAIN COLUMN */}
          <div className="min-w-0 space-y-6">
            {/* 3 Bento KPI Cards */}
            <div data-bosla-tour="student-kpis" className="grid gap-4 sm:grid-cols-3">
              <BentoKpiCard
                value={`${formatNumber(avgProgressPercent)}%`}
                label={isEn ? 'Overall Course Progress' : 'إجمالي التقدم في الكورسات'}
                delta={
                  isEn
                    ? `${formatNumber(completedLessonsTotal)} lessons completed across ${formatNumber(continueWatching.length)} courses`
                    : `${formatNumber(completedLessonsTotal)} درساً مكتملاً عبر ${formatNumber(continueWatching.length)} كورس`
                }
                deltaTone="success"
                iconBgClass="border border-emerald-500/25 bg-[var(--bosla-surface-raised)] text-emerald-600 dark:text-[#77E2B5]"
                icon={<PlayCircle className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={formatNumber(entitledCount)}
                label={isEn ? 'Courses Available to You' : 'الكورسات المتاحة لك'}
                delta={
                  activeSub
                    ? activePlanName
                    : isEn
                      ? 'Single purchase / Free'
                      : 'شراء مستقل / مجاني'
                }
                deltaTone="warning"
                iconBgClass="border border-amber-500/30 bg-[var(--bosla-surface-raised)] text-amber-600 dark:text-[#F5B94A]"
                icon={<BookOpen className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={formatNumber(certsCount)}
                label={isEn ? 'Certificates & Security' : 'الشهادات والأمان'}
                delta={
                  isEn
                    ? `Passkeys: ${formatNumber(user?.passkeyCount ?? 0)} • Codes: ${formatNumber(user?.unusedRecoveryCodesCount ?? 0)}`
                    : `مفاتيح الأمان: ${formatNumber(user?.passkeyCount ?? 0)} • استرداد: ${formatNumber(user?.unusedRecoveryCodesCount ?? 0)}`
                }
                deltaTone="info"
                iconBgClass="border border-[var(--bosla-border-strong)] bg-[var(--bosla-surface-raised)] text-[var(--bosla-accent)]"
                icon={<Award className="h-5 w-5" />}
              />
            </div>

            {/* 3 Illustrated Bento Course Cards */}
            <div data-bosla-tour="student-my-courses" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-bosla-ink">
                  {isEn
                    ? `My Courses & Resume Learning (${formatNumber(mergedCourses.length)})`
                    : `كورساتي واستئناف التعلم (${formatNumber(mergedCourses.length)})`}
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveTab('library')}
                  className="inline-flex items-center gap-1 text-xs font-extrabold text-[var(--bosla-accent)] hover:underline cursor-pointer"
                >
                  <span>{isEn ? 'Explore All Courses' : 'استكشف كل الكورسات'}</span>
                  <ArrowIcon className="h-3.5 w-3.5" />
                </button>
              </div>
              {mergedCourses.length === 0 ? (
                <EmptyState
                  title={isEn ? 'You have not started a course yet' : 'لم تبدأ أي كورس بعد'}
                  description={
                    isEn
                      ? 'Pick a free course or browse the catalog to start tracking your progress.'
                      : 'اختر كورساً مجانياً أو تصفح الكتالوج للبدء في تسجيل تقدمك.'
                  }
                  action={
                    <Link href="/courses">
                      <Button variant="primary">
                        {isEn ? 'Explore Courses Now' : 'استكشف الكورسات الآن'}
                      </Button>
                    </Link>
                  }
                />
              ) : (
                <div className="grid gap-4 md:grid-cols-3">
                  {mergedCourses.slice(0, 3).map((c: any, idx: number) => {
                    const lastLesson = pick(c, 'lastLessonTitle').text || c.lastLessonTitleAr;
                    return (
                      <BentoCourseSpotlightCard
                        key={c.courseId}
                        title={pick(c, 'title').text || c.titleAr}
                        subtitle={
                          lastLesson
                            ? isEn
                              ? `Last lesson: ${lastLesson} • ${formatNumber(c.completedLessons)}/${formatNumber(c.totalLessons)}`
                              : `آخر درس: ${lastLesson} • ${formatNumber(c.completedLessons)}/${formatNumber(c.totalLessons)}`
                            : isEn
                              ? `${formatNumber(c.completedLessons)} of ${formatNumber(c.totalLessons)} lessons`
                              : `${formatNumber(c.completedLessons)} من ${formatNumber(c.totalLessons)} دروس`
                        }
                        thumbnailUrl={c.thumbnailUrl}
                        coverFocalX={c.coverFocalX ?? 50}
                        coverFocalY={c.coverFocalY ?? 50}
                        coverFitMode={c.coverFitMode ?? 'COVER'}
                        progressPercent={c.progressPercent}
                        ctaLabel={
                          c.progressPercent > 0
                            ? isEn
                              ? 'Resume Watching'
                              : 'متابعة المشاهدة'
                            : isEn
                              ? 'Start Course'
                              : 'ابدأ الكورس الآن'
                        }
                        highlighted={idx === 0}
                        tintIndex={idx}
                        badgeText={
                          c.progressPercent === 100
                            ? isEn
                              ? '100% Completed'
                              : 'مكتمل 100%'
                            : undefined
                        }
                        href={`/learn/${c.slug}`}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Remaining enrolled courses as compact Recent Courses rows */}
            {mergedCourses.length > 3 && (
              <Card className="p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold text-bosla-ink">
                    {isEn ? 'More Unlocked Courses' : 'بقية الكورسات المتاحة لك'}
                  </h3>
                  <Link href="/courses" className="text-xs font-extrabold text-[var(--bosla-accent)] hover:underline">
                    {isEn ? 'All Courses' : 'كل الكورسات'}
                  </Link>
                </div>
                <div className="space-y-2.5">
                  {mergedCourses.slice(3).map((c: any) => {
                    const cTitle = pick(c, 'title').text || c.titleAr;
                    return (
                      <div
                        key={c.courseId}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3 text-xs"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={c.thumbnailUrl || '/images/brand/course-biosecurity.webp'}
                            alt={cTitle}
                            className="h-12 w-16 shrink-0 rounded-lg object-cover border border-bosla-line"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-bosla-ink truncate">{cTitle}</p>
                            <p className="text-[11px] text-bosla-muted mt-0.5 tabular-nums">
                              {isEn
                                ? `${formatNumber(c.completedLessons)} of ${formatNumber(c.totalLessons)} lessons • ${formatNumber(c.progressPercent)}%`
                                : `${formatNumber(c.completedLessons)} من ${formatNumber(c.totalLessons)} دروس • الإنجاز ${formatNumber(c.progressPercent)}%`}
                            </p>
                          </div>
                        </div>
                        <Link href={`/learn/${c.slug}`}>
                          <Button variant="primary" size="sm">
                            <PlayCircle className="h-4 w-4" />
                            {c.progressPercent > 0
                              ? isEn
                                ? 'Resume'
                                : 'متابعة'
                              : isEn
                                ? 'Start'
                                : 'ابدأ الآن'}
                          </Button>
                        </Link>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {/* Membership Card */}
            <Card className="p-5 flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-[var(--bosla-border-strong)]">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <CreditCard className="h-5 w-5 text-[var(--bosla-accent)]" />
                  <h2 className="text-base font-extrabold text-bosla-ink">
                    {isEn ? 'Membership & Subscription Management' : 'إدارة العضوية والاشتراك'}
                  </h2>
                </div>
                {activeSub ? (
                  <div className="space-y-1">
                    <p className="text-xs sm:text-sm text-bosla-ink">
                      {isEn ? (
                        <>
                          You are currently subscribed to <strong>{activePlanName}</strong>.{' '}
                          {activeSub.cancelAtPeriodEnd
                            ? 'Scheduled not to auto-renew at the end of the current period.'
                            : 'Your subscription is active and unlocks all included lessons.'}
                        </>
                      ) : (
                        <>
                          أنت مشترك حالياً في <strong>{activePlanName}</strong>.{' '}
                          {activeSub.cancelAtPeriodEnd
                            ? 'مجدول عدم التجديد بنهاية الفترة الحالية.'
                            : 'الاشتراك فعّال ويمكّنك من متابعة جميع الدروس المشمولة.'}
                        </>
                      )}
                    </p>
                    {activeSub.isManualGrant && (
                      <Badge tone="purple">
                        {isEn
                          ? `Admin / Support Granted Membership${activeSub.grantReasonAr ? ` — ${activeSub.grantReasonAr}` : ''}`
                          : `عضوية ممنوحة عبر الدعم / الإدارة${activeSub.grantReasonAr ? ` — ${activeSub.grantReasonAr}` : ''}`}
                      </Badge>
                    )}
                  </div>
                ) : (
                  <p className="text-xs sm:text-sm text-bosla-muted">
                    {isEn
                      ? 'Subscribe to a monthly or annual plan to unlock all included courses, resources, and assessments.'
                      : 'يمكنك الاشتراك في العضوية الشهرية أو السنوية لفتح جميع الكورسات، المرفقات، والاختبارات.'}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2 shrink-0">
                {activeSub && !activeSub.cancelAtPeriodEnd && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={canceling}
                    onClick={() => handleCancelSub(activeSub.id)}
                  >
                    {canceling
                      ? isEn
                        ? 'Processing...'
                        : 'جاري التنفيذ...'
                      : isEn
                        ? 'Cancel Auto-Renewal'
                        : 'إلغاء التجديد بنهاية المدة'}
                  </Button>
                )}
                {!activeSub && <Button asChild variant="primary" size="sm">
                  <Link href="/pricing">{isEn ? 'Upgrade membership' : 'الترقية للعضوية'}</Link>
                </Button>}
              </div>
            </Card>
          </div>

          {/* END INSIGHTS RAIL */}
          <div className="w-full space-y-5">
            <EventDatesCalendarCard
              title={isEn ? 'Upcoming Events & Live Sessions' : 'مواعيد الفعاليات والمحاضرات'}
              events={studentCalendarEvents}
              seeAllHref="/events"
            />

            <ActivityGaugeCard
              title={isEn ? 'Academic Achievement Summary' : 'ملخص الإنجاز الأكاديمي'}
              centerValue={`${formatNumber(avgProgressPercent)}%`}
              segments={[
                {
                  label: isEn ? 'Courses' : 'الكورسات',
                  percent: avgProgressPercent,
                  color: '#7C95FF',
                  dotClass: 'bg-[#7C95FF]',
                },
                {
                  label: isEn ? 'Paths' : 'المسارات',
                  percent: pathsAvg,
                  color: '#F5B94A',
                  dotClass: 'bg-[#F5B94A]',
                },
                {
                  label: isEn ? 'Diplomas' : 'الدبلومات',
                  percent: diplomasAvg,
                  color: '#F2498D',
                  dotClass: 'bg-[#F2498D]',
                },
              ]}
            />

            <TopPerformersCard
              title={isEn ? 'Path & Diploma Progress' : 'تقدم مساراتك ودبلوماتك'}
              items={leaderboardItems}
            />
          </div>
        </div>

        {/* Learning Paths & Diplomas Progress */}
        <div className="grid gap-6 md:grid-cols-2">
          <Card className="p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink">
              <Layers className="h-5 w-5 text-[var(--bosla-accent)]" />
              {isEn ? 'Learning Path Progress' : 'تقدم المسارات التعليمية'}
            </h2>
            {(data?.pathProgress ?? []).map((p: any) => (
              <Link
                key={p.id}
                href={`/learning-paths/${p.slug}`}
                className="block rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3.5 hover:border-[var(--bosla-accent)] transition-colors"
              >
                <div className="flex items-center justify-between text-sm font-extrabold text-bosla-ink">
                  <span>{pick(p, 'title').text || p.titleAr}</span>
                  <span className="text-[var(--bosla-accent)] tabular-nums">{formatNumber(p.progressPercent)}%</span>
                </div>
                <p className="mt-1 text-xs text-bosla-muted tabular-nums">
                  {isEn
                    ? `Completed ${formatNumber(p.completedRequiredCourses)} of ${formatNumber(p.totalRequiredCourses)} courses`
                    : `مكتمل ${formatNumber(p.completedRequiredCourses)} من ${formatNumber(p.totalRequiredCourses)} كورسات`}
                </p>
              </Link>
            ))}
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink">
              <GraduationCap className="h-5 w-5 text-amber-500 dark:text-[#F5B94A]" />
              {isEn ? 'Diploma Progress' : 'تقدم الدبلومات'}
            </h2>
            {(data?.diplomaProgress ?? []).map((d: any) => (
              <Link
                key={d.id}
                href={`/diplomas/${d.slug}`}
                className="block rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3.5 hover:border-amber-500 transition-colors"
              >
                <div className="flex items-center justify-between text-sm font-extrabold text-bosla-ink">
                  <span>{pick(d, 'title').text || d.titleAr}</span>
                  <span className="text-[var(--bosla-accent)] tabular-nums">{formatNumber(d.progressPercent)}%</span>
                </div>
                <p className="mt-1 text-xs text-bosla-muted tabular-nums">
                  {isEn
                    ? `Completed ${formatNumber(d.completedRequiredCourses)} of ${formatNumber(d.totalRequiredCourses)} core courses`
                    : `مكتمل ${formatNumber(d.completedRequiredCourses)} من ${formatNumber(d.totalRequiredCourses)} كورسات أساسية`}
                </p>
              </Link>
            ))}
          </Card>
        </div>
        </>
        )}

        {(activeTab === 'overview' || activeTab === 'credentials') && (
        <>
        {/* Offline Event Tickets */}
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-extrabold text-bosla-ink">
                {isEn
                  ? `Offline Events & Workshop Tickets (${formatNumber((data?.eventRegistrations ?? []).length)})`
                  : `تذاكر الفعاليات والكورسات الأوفلاين (${formatNumber((data?.eventRegistrations ?? []).length)})`}
              </h2>
              <p className="text-xs text-bosla-muted mt-0.5">
                {isEn
                  ? 'All confirmed in-person bookings, ticket codes, and venue details.'
                  : 'جميع حجوزاتك وتذاكرك الحضورية المؤكدة إلكترونياً وتفاصيل مكان الانعقاد.'}
              </p>
            </div>
            <Link href="/events">
              <Button variant="outline" size="sm">
                <Ticket className="h-4 w-4" />
                {isEn ? 'Browse Available Events' : 'استعراض الفعاليات المتاحة'}
              </Button>
            </Link>
          </div>
          {(data?.eventRegistrations ?? []).length === 0 ? (
            <div className="rounded-xl border border-dashed border-bosla-line bg-[var(--bosla-surface-raised)] p-5 text-center text-xs text-bosla-muted">
              {isEn
                ? 'You have no booked offline event tickets yet. Choose an upcoming workshop and reserve your seat online.'
                : 'لا توجد لديك تذاكر فعاليات أوفلاين محجوزة حتى الآن. يمكنك اختيار ورشة أو فعالية وحجز مقعدك أونلاين.'}
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {data.eventRegistrations.map((reg: any) => {
                const st = getEventRegistrationStatusMeta(reg.status, locale);
                return (
                  <div
                    key={reg.id}
                    className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <Link
                          href={`/events/${reg.event?.slug || ''}`}
                          className="text-sm font-extrabold text-bosla-ink hover:text-[var(--bosla-accent)] transition-colors"
                        >
                          {pick(reg.event, 'title').text ||
                            (isEn ? 'BOSLA Event' : 'فعالية بوصلة')}
                        </Link>
                        <p className="mt-1 text-xs text-bosla-muted flex flex-wrap items-center gap-3">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-[var(--bosla-accent)]" />
                            {pick(reg.event, 'city').text || reg.event?.cityAr} —{' '}
                            {pick(reg.event, 'venueName').text || reg.event?.venueNameAr}
                          </span>
                          {reg.event?.startsAt && (
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Calendar className="h-3.5 w-3.5 text-[var(--bosla-accent)]" />
                              {formatDate(reg.event.startsAt, {
                                dateStyle: 'medium',
                              })}
                            </span>
                          )}
                        </p>
                      </div>
                      <Badge tone={st.tone}>{st.label}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-bosla-line pt-2.5 text-xs">
                      <span className="font-mono font-bold text-[var(--bosla-accent)]" dir="ltr">
                        {reg.ticketCode}
                      </span>
                      <span className="text-bosla-muted tabular-nums">
                        {isEn
                          ? `${formatNumber(reg.seatsCount)} seat(s) • ${formatEgp(reg.amountCents)}`
                          : `${formatNumber(reg.seatsCount)} مقعد • ${formatEgp(reg.amountCents)}`}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* Direct Purchased Programs & Competency Certificate Requests */}
        {(membership?.directPurchases?.length > 0 || data?.competencyRequests?.length > 0) && (
          <div className="grid gap-6 md:grid-cols-2">
            {membership?.directPurchases?.length > 0 && (
              <Card className="p-6 space-y-4">
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink">
                  <CreditCard className="h-5 w-5 text-[var(--bosla-accent)]" />
                  {isEn
                    ? `Standalone Purchased Programs (${formatNumber(membership.directPurchases.length)})`
                    : `البرامج والكورسات المشتراة بشكل مستقل (${formatNumber(membership.directPurchases.length)})`}
                </h2>
                <div className="space-y-2.5">
                  {membership.directPurchases.map((dp: any) => (
                    <div
                      key={dp.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3.5 text-xs"
                    >
                      <div>
                        <p className="font-extrabold text-bosla-ink">
                          {pick(dp.course?.publishedVersion, 'title').text ||
                            pick(dp.learningPath, 'title').text ||
                            pick(dp.diploma, 'title').text ||
                            (isEn ? 'Training Program' : 'برنامج تدريبي')}
                        </p>
                        <p className="text-bosla-muted tabular-nums">
                          {formatEgp(dp.amountCents)} •{' '}
                          {isEn ? 'Lifetime standalone access' : 'وصول منفرد دائم'}
                        </p>
                      </div>
                      <Badge tone="success">{isEn ? 'Active' : 'مفعّل'}</Badge>
                    </div>
                  ))}
                </div>
              </Card>
            )}

            {data?.competencyRequests?.length > 0 && (
              <Card className="p-6 space-y-4">
                <h2 className="flex items-center gap-2 text-lg font-extrabold text-bosla-ink">
                  <Send className="h-5 w-5 text-amber-500 dark:text-[#F5B94A]" />
                  {isEn
                    ? `Competency Certificate Requests (${formatNumber(data.competencyRequests.length)})`
                    : `طلبات شهادة الكفاءة المهنية (${formatNumber(data.competencyRequests.length)})`}
                </h2>
                <div className="space-y-2.5">
                  {data.competencyRequests.map((req: any) => (
                    <div
                      key={req.id}
                      className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3.5 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-extrabold text-bosla-ink">
                          {pick(req.course?.publishedVersion, 'title').text ||
                            pick(req.learningPath, 'title').text ||
                            pick(req.diploma, 'title').text ||
                            (isEn ? 'Training Program' : 'برنامج تدريبي')}
                        </p>
                        <Badge
                          tone={
                            req.status === 'APPROVED'
                              ? 'success'
                              : req.status === 'REJECTED'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {req.status === 'APPROVED'
                            ? isEn
                              ? 'Approved'
                              : 'معتمدة'
                            : req.status === 'REJECTED'
                              ? isEn
                                ? 'Revision Requested'
                                : 'ملاحظات للمراجعة'
                              : isEn
                                ? 'Under Review (Admin & Instructor)'
                                : 'قيد المراجعة (إدارة ومدرب)'}
                        </Badge>
                      </div>
                      {req.reviewNotesAr && (
                        <p className="text-bosla-muted">
                          {isEn ? 'Note: ' : 'ملاحظة: '}
                          <bdi>{req.reviewNotesAr}</bdi>
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        )}

        {/* Real DB Upcoming Training Sessions & Assignments */}
        {((data?.lmsSchedule?.sessions?.length ?? 0) > 0 ||
          (data?.lmsSchedule?.assignments?.length ?? 0) > 0) && (
          <Card className="p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-extrabold text-bosla-ink">
                <Clock className="h-4 w-4 text-[var(--bosla-accent)]" />
                {isEn
                  ? 'Scheduled Training Sessions & Assignments'
                  : 'الجلسات التدريبية والواجبات المجدولة'}
              </h2>
              <span className="text-xs text-bosla-muted">
                {isEn ? 'Live schedule from your training cohorts' : 'بيانات مباشرة من مجموعاتك التدريبية'}
              </span>
            </div>
            <div className="grid gap-3 md:grid-cols-2 text-xs">
              {(data?.lmsSchedule?.sessions ?? []).slice(0, 4).map((sess: any) => (
                <div key={sess.id} className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-bosla-ink">
                      {pick(sess, 'title').text || sess.titleAr}
                    </span>
                    <Badge tone="info">{isEn ? 'Session' : 'جلسة'}</Badge>
                  </div>
                  <p className="text-bosla-muted tabular-nums">
                    {formatDate(sess.startsAt)}{' '}
                    {sess.venueAr ? `• ${pick(sess, 'venue').text || sess.venueAr}` : ''}
                  </p>
                  {sess.canJoinSession && sess.sessionType === 'ONLINE_LIVE' && new Date(sess.endsAt).getTime() > Date.now() && (
                    <Link href={sess.manualMeetingUrl || `/live-training/${sess.id}`}
                      className="inline-flex min-h-10 items-center font-bold text-[var(--bosla-accent)] hover:underline">
                      {isEn ? 'Open live session' : 'افتح التدريب المباشر'}
                    </Link>
                  )}
                </div>
              ))}
              {(data?.lmsSchedule?.assignments ?? []).slice(0, 4).map((asg: any) => (
                <div key={asg.id} className="rounded-xl border border-amber-500/25 bg-[var(--bosla-surface-raised)] p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-bosla-ink">
                      {pick(asg, 'title').text || asg.titleAr}
                    </span>
                    <Badge tone="warning">
                      {isEn ? 'Assignment / Quiz' : 'واجب / اختبار'}
                    </Badge>
                  </div>
                  <p className="text-bosla-muted tabular-nums">
                    {pick(asg.course?.publishedVersion, 'title').text || ''}
                    {asg.dueAt
                      ? isEn
                        ? ` • Due: ${formatDate(asg.dueAt)}`
                        : ` • الموعد: ${formatDate(asg.dueAt)}`
                      : ''}
                  </p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {/* Earned Certificates, Recommendations & Recent Payments */}
        <div className="grid gap-6 md:grid-cols-2 items-start">
          <StudentCredentialsPanel
            certificates={data?.certificates ?? []}
            enrolledCourses={mergedCourses}
            pathProgress={data?.pathProgress ?? []}
            catalogCourses={catalogCourses}
            catalogPaths={catalogPaths}
            onReload={loadDashboard}
          />

          <Card className="p-6 space-y-4">
            <h2 className="text-lg font-extrabold text-bosla-ink">
              {isEn ? 'Separate Payment History' : 'سجل المدفوعات المنفصل'}
            </h2>
            {!membership?.payments?.length ? (
              <p className="text-sm text-bosla-muted">
                {isEn ? 'No payment transactions recorded yet.' : 'لا توجد معاملات مالية مسجلة.'}
              </p>
            ) : (
              <div className="space-y-2">
                {membership.payments.map((tx: any) => (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3.5 text-xs"
                  >
                    <div>
                      <p className="font-extrabold text-bosla-ink">
                        {pick(tx.plan, 'name').text ||
                          pick(tx.event, 'title').text ||
                          pick(tx.course?.publishedVersion, 'title').text ||
                          pick(tx.learningPath, 'title').text ||
                          pick(tx.diploma, 'title').text ||
                          (isEn ? 'BOSLA Transaction' : 'معاملة بوصلة')}
                      </p>
                      <p dir="ltr" className="font-mono text-xs text-bosla-muted">
                        {tx.merchantOrderId}
                      </p>
                    </div>
                    <div className="text-end">
                      <p className="font-extrabold text-bosla-ink tabular-nums">
                        {formatEgp(tx.amountCents)}
                      </p>
                      {(() => {
                        const meta = getPaymentStatusMeta(tx.status, locale);
                        return <Badge tone={meta.tone}>{meta.label}</Badge>;
                      })()}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
        </>
        )}
      </div>
        );
      })()}
    </DashboardShell>
  );
}
