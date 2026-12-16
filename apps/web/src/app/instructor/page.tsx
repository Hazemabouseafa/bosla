'use client';

import { DeleteCourseButton } from '@/components/ui/ConfirmRemoval';

import { LessonPerformance } from '@/components/instructor/LessonPerformance';
import { normalizeSearch } from '@/lib/learning-navigation';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FileVideo,
  GraduationCap,
  Layers,
  Plus,
  Send,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { getCourseStatusMeta, getDifficultyLabel } from '@/lib/labels';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { CourseWizardEditor } from '@/components/instructor/CourseWizardEditor';
import { InstructorCommunitiesPanel } from '@/components/community/InstructorCommunitiesPanel';
import { InstructorCollabPanel } from '@/components/instructor/InstructorCollabPanel';
import { TeachingDesk } from '@/components/instructor/TeachingDesk';
import { InstructorFinanceCompetencyPanel } from '@/components/instructor/InstructorFinanceCompetencyPanel';
import { InstructorRecommendationsPanel } from '@/components/instructor/InstructorRecommendationsPanel';
import { buildInstructorAccordionNavItems } from '@/components/instructor/InstructorNavMap';
import { DashboardTour } from '@/components/layout/DashboardTour';
import { DashboardShell } from '@/components/layout/DashboardShell';
import { InstructorShell } from '@/components/layout/SiteShell';
import { CoverImageFrame } from '@/components/ui/CoverImageFrame';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyStateCard,
  SkeletonDashboardGrid,
  StatCard,
} from '@/components/ui/primitives';

export default function InstructorDashboardPage() {
  const router = useRouter();
  const { user, isLoading: authLoading, pushToast } = useAuth();
  const { locale, isEn, t, pick, formatNumber, formatEgp, formatApiError } = useI18n();
  useI18nScopes(['dashboard']);

  const [copyingId, setCopyingId] = useState('');
  const [courseQuery, setCourseQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [courses, setCourses] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const hasLoadedRef = useRef(false);
  const [showNewCourseWizard, setShowNewCourseWizard] = useState(false);
  const [section, setSection] = useState<
    'courses' | 'communities' | 'collab' | 'recommendations' | 'finance'
  >('courses');
  const [unreadCollabCount, setUnreadCollabCount] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sp = new URLSearchParams(window.location.search);
    const sec = sp.get('section');
    if (
      sec === 'communities' ||
      sec === 'collab' ||
      sec === 'recommendations' ||
      sec === 'finance'
    ) {
      setSection(sec);
    }
  }, []);

  async function deleteCourse(courseId: string) {
    try {
      await apiFetch(`/instructor/courses/${courseId}`, { method: 'DELETE' });
      setCourses((items) => items.filter((item) => item.id !== courseId));
      pushToast(isEn ? 'Course deleted' : 'تم حذف الكورس', 'info');
    } catch (error) {
      pushToast(error instanceof Error ? error.message : (isEn ? 'Could not delete course' : 'تعذّر حذف الكورس'), 'error');
    }
  }

  const loadData = useCallback(async () => {
    if (!user) return;
    if (!hasLoadedRef.current) {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const [cRes, catsRes] = await Promise.all([
        apiFetch<any[]>('/instructor/courses'),
        apiFetch<any[]>('/catalog/categories'),
      ]);
      setCourses(cRes ?? []);
      setCategories(catsRes ?? []);
      hasLoadedRef.current = true;
    } catch (err) {
      const message = formatApiError(
        err instanceof ApiError ? err.code : undefined,
        isEn ? 'Unable to load instructor dashboard data' : 'تعذر تحميل بيانات لوحة المدرب',
      );
      if (hasLoadedRef.current) pushToast(message, 'error');
      else setLoadError(message);
    } finally {
      setLoading(false);
    }
  }, [user, pushToast, isEn, formatApiError]);

  useEffect(() => {
    if (authLoading) return;
    if (!user) {
      router.replace('/login?next=/instructor');
      return;
    }
    const roleSet = new Set([user.role, ...(user.roles || [])]);
    if (!roleSet.has('INSTRUCTOR') && !roleSet.has('ADMIN') && !roleSet.has('SUPER_ADMIN')) {
      router.replace('/student');
      return;
    }
    void loadData();
  }, [user, authLoading, loadData, router]);

  if (authLoading || (user && loading)) {
    return (
      <InstructorShell>
        <SkeletonDashboardGrid />
      </InstructorShell>
    );
  }

  if (!user) {
    return (
      <InstructorShell>
        <AlertBanner
          tone="warning"
          title={isEn ? 'Please sign in with an instructor account' : 'يرجى تسجيل الدخول بحساب مدرب'}
        >
          <Link href="/login?next=%2Finstructor">
            <Button variant="primary" size="sm" className="mt-2">
              {isEn ? 'Sign In' : 'تسجيل الدخول'}
            </Button>
          </Link>
        </AlertBanner>
      </InstructorShell>
    );
  }

  if (loadError) {
    return (
      <InstructorShell>
        <AlertBanner tone="danger">
          <p>{loadError}</p>
          <Button type="button" variant="outline" className="mt-3" onClick={() => void loadData()}>
            {isEn ? 'Try again' : 'إعادة المحاولة'}
          </Button>
        </AlertBanner>
      </InstructorShell>
    );
  }

  const query = normalizeSearch(courseQuery);
  const visibleCourses = courses.filter(course => {
    const version = course.draftVersion ?? course.publishedVersion;
    const review = course.status === 'IN_REVIEW' || course.draftVersion?.status === 'SUBMITTED_FOR_REVIEW';
    if (statusFilter === 'review' && !review) return false;
    if (statusFilter === 'draft' && (course.status !== 'DRAFT' || review)) return false;
    if (statusFilter === 'published' && course.status !== 'PUBLISHED') return false;
    const title = normalizeSearch([version?.titleAr, version?.titleEn, course.slug].join(' '));
    return !query || query.split(' ').every(word => title.includes(word));
  });
  const publishedCount = courses.filter((c) => c.status === 'PUBLISHED').length;
  const inReviewCount = courses.filter(
    (c) => c.status === 'IN_REVIEW' || c.draftVersion?.status === 'SUBMITTED_FOR_REVIEW',
  ).length;
  const draftCount = courses.filter(
    (c) => c.status === 'DRAFT' && c.draftVersion?.status !== 'SUBMITTED_FOR_REVIEW',
  ).length;

  const navItems = buildInstructorAccordionNavItems({
    activeSection: section,
    onSelectSection: (nextSec) => setSection(nextSec),
    coursesCount: courses.length,
    unreadCollabCount,
    locale,
  });

  const sectionTitle =
    section === 'communities'
      ? isEn
        ? 'Course Communities & Lesson Q&A'
        : 'مجتمعات كورساتي وأسئلة الدروس'
      : section === 'collab'
        ? isEn
          ? 'Admin Tasks & Communication'
          : 'التواصل والمهام مع الإدارة العليا'
        : section === 'recommendations'
          ? isEn
            ? 'Recommendation Letter Requests'
            : 'طلبات خطابات التوصية المعتمدة'
          : section === 'finance'
            ? isEn
              ? 'Financial Statements & Competency'
              : 'كشف الحساب المالي وشهادات الكفاءة'
            : isEn
              ? 'Courses & Educational Content Management'
              : 'إدارة الكورسات والمحتوى التعليمي';

  return (
    <DashboardShell
      variant="default"
      portalBadge={t('instructor.portalBadge')}
      breadcrumbLabel={`${t('instructor.portalBadge')} / ${sectionTitle}`}
      portalTitle={sectionTitle}
      portalSubtitle={
        isEn
          ? `Welcome, ${user.fullName} — manage your courses, admin tasks, and credentials`
          : `مرحباً ${user.fullName} — تحكّم في الكورسات، المهام، وخطابات التوصية`
      }
      navItems={navItems}
      headerActions={
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 sm:gap-2 shrink-0">
          <Link href="/student" data-testid="instructor-open-student-portal">
            <Button
              variant="outline"
              size="sm"
              className="!min-h-[38px] !px-2.5 text-xs whitespace-nowrap"
            >
              <GraduationCap className="h-4 w-4 shrink-0" />
              <span>{isEn ? 'Student Portal' : 'واجهة المتدرب'}</span>
            </Button>
          </Link>
          <DashboardTour
            isEn={isEn}
            tourKey="instructor"
            onBeforeStart={() => setSection('courses')}
            steps={[
              {
                title: isEn ? 'Welcome to the BOSLA Instructor Portal' : 'أهلاً بك في لوحة تحكم المدرب بـ BOSLA',
                detail: isEn
                  ? 'Explore your teaching workspace in a quick guided tour: create courses, upload lessons, host live sessions, and manage your profile.'
                  : 'جولة إرشادية سريعة تتعرف خلالها على إنشاء الكورسات، مكتبة الفيديوهات، التدريب المباشر، ومتابعة حالة الكورسات.',
              },
              {
                selector: '#dashboard-sidebar-nav nav',
                side: isEn ? 'right' : 'left',
                align: 'start',
                title: isEn ? 'Instructor Navigation Menu' : 'أقسام لوحة المدرب',
                detail: isEn
                  ? 'Switch smoothly between Courses, Course Communities, Admin Tasks & Chat, Recommendation Letters, and Financial Statements.'
                  : 'تنقّل بين إدارة الكورسات، مجتمعات الأسئلة، المهام والتواصل مع الإدارة العليا، خطابات التوصية، وكشف الحساب المالي.',
              },
              {
                target: 'instructor-create',
                side: 'bottom',
                title: isEn ? 'Create a Course' : 'إنشاء كورس جديد',
                detail: isEn
                  ? 'Open the course editor to define syllabus, upload lessons, configure previews, and submit directly for publishing review.'
                  : 'افتح محرر الكورس لإضافة التفاصيل والأقسام والدروس والمرفقات مع حفظ المسودة تلقائياً وإرسالها لمراجعة النشر.',
              },
              {
                target: 'instructor-metrics',
                side: 'bottom',
                title: isEn ? 'Live Course Performance Metrics' : 'إحصائيات كورساتك الحية',
                detail: isEn
                  ? 'Keep an instant view of your total courses, published courses, courses awaiting admin review, and active drafts.'
                  : 'تابع فوراً إجمالي كورساتك، الكورسات المنشورة، الكورسات قيد المراجعة الإدارية، والمسودات قيد الإعداد.',
              },
              {
                target: 'instructor-videos',
                side: 'bottom',
                title: isEn ? 'Video Library & HLS Processing' : 'مكتبة الفيديوهات والمعالجة',
                detail: isEn
                  ? 'Upload high-resolution lesson videos using resumable chunked uploads and track automated HLS stream encoding status.'
                  : 'ارفع فيديوهات الدروس بالرفع المجزأ السريع وتابع حالة التشفير والمعالجة للبث الآمن HLS من هنا.',
              },
              {
                target: 'instructor-live',
                side: 'bottom',
                title: isEn ? 'Live Training Broadcasts' : 'التدريب والبث المباشر',
                detail: isEn
                  ? 'Schedule interactive live sessions for your learners, then open the broadcast room with camera, microphone, and screen sharing.'
                  : 'حدّد مواعيد جلسات التفاعل المباشر مع المتدربين وافتح غرفة البث بالكاميرا والمايك من هذه الصفحة.',
              },
              {
                target: 'instructor-courses-list',
                side: 'top',
                title: isEn ? 'Course Catalog & Editing' : 'قائمة الكورسات وإدارة المحتوى',
                detail: isEn
                  ? 'Inspect status badges, video readiness, preview lessons, and open any course card directly to edit or submit for review.'
                  : 'راجع حالة كل كورس وجاهزية فيديوهاته وعدد الدروس، وافتح أي بطاقة كورس للتعديل أو الإرسال للمراجعة.',
              },
              {
                target: 'instructor-profile',
                side: 'bottom',
                title: isEn ? 'Instructor Profile & Photo' : 'الملف الشخصي وصورة المدرب',
                detail: isEn
                  ? 'Update your profile picture and bio shown to prospective learners across academy course cards and detail pages.'
                  : 'حدّث صورتك الشخصية وبياناتك التعريفية لتظهر باحترافية للمتدربين في صفحات الكورسات والملف التعريفي.',
              },
            ]}
          />
          <Link href="/instructor/live-training" data-bosla-tour="instructor-live" className="inline-flex min-h-10 items-center rounded-xl border border-bosla-line px-3 text-xs font-bold text-bosla-ink">
            {isEn ? 'Live training' : 'التدريب المباشر'}
          </Link>
          <Link href="/instructor/profile" data-bosla-tour="instructor-profile" className="inline-flex min-h-10 items-center rounded-xl border border-bosla-line px-3 text-xs font-bold text-bosla-ink">
            {isEn ? 'Profile' : 'الملف الشخصي'}
          </Link>
          <Link href="/instructor/videos" data-bosla-tour="instructor-videos">
            <Button
              variant="secondary"
              size="sm"
              className="!min-h-[38px] !px-2.5 text-xs whitespace-nowrap"
            >
              <FileVideo className="h-4 w-4 shrink-0" />
              <span className="hidden 2xl:inline">{t('instructor.videosTab')}</span>
              <span className="2xl:hidden">{isEn ? 'Videos' : 'الفيديوهات'}</span>
            </Button>
          </Link>
          <Button
            type="button"
            variant="primary"
            size="sm"
            data-testid="instructor-new-course-wizard-btn"
            data-bosla-tour="instructor-create"
            className="!min-h-[38px] !px-2.5 xl:!px-3 text-xs whitespace-nowrap"
            onClick={() => {
              setSection('courses');
              setShowNewCourseWizard((v) => !v);
            }}
          >
            <Plus className="h-4 w-4 shrink-0" />
            {showNewCourseWizard ? (
              <span>{isEn ? 'Hide editor' : 'إخفاء المحرر'}</span>
            ) : (
              <>
                <span className="hidden 2xl:inline">
                  {isEn ? 'Create Course' : 'إنشاء كورس جديد'}
                </span>
                <span className="2xl:hidden">{isEn ? 'New Course' : 'كورس جديد'}</span>
              </>
            )}
          </Button>
        </div>
      }
      sidebarFooter={
        <div className="space-y-1 text-[11px]">
          <p className="font-extrabold text-bosla-ink">
            <bdi>{user.fullName}</bdi>
          </p>
          <p className="text-bosla-muted tabular-nums">
            {isEn
              ? `Published courses: ${formatNumber(publishedCount)}`
              : `كورسات منشورة: ${formatNumber(publishedCount)}`}
          </p>
        </div>
      }
    >
      {section === 'communities' ? (
        <InstructorCommunitiesPanel />
      ) : section === 'collab' ? (
        <InstructorCollabPanel
          currentUserId={user.id}
          onSummaryChange={(stats) => setUnreadCollabCount(stats?.unreadMessages ?? 0)}
          pushToast={pushToast}
        />
      ) : section === 'recommendations' ? (
        <InstructorRecommendationsPanel />
      ) : section === 'finance' ? (
        <InstructorFinanceCompetencyPanel />
      ) : (
        <div className="space-y-6">
          <TeachingDesk />
          <div
            className="grid grid-cols-2 gap-3 xl:grid-cols-4"
            data-bosla-tour="instructor-metrics"
            data-bosla-dynamic-source="instructor.metrics"
            data-bosla-dynamic-label={
              isEn
                ? 'Live Instructor Metrics (Calculated from DB)'
                : 'إحصائيات المدرب الفعلية (محسوبة من قاعدة البيانات)'
            }
          >
            <StatCard
              label={isEn ? 'Total Courses' : 'إجمالي كورساتي'}
              value={formatNumber(courses.length)}
              icon={<BookOpen className="h-5 w-5" />}
            />
            <StatCard
              label={isEn ? 'Published' : 'كورسات منشورة'}
              value={formatNumber(publishedCount)}
              icon={<CheckCircle2 className="h-5 w-5" />}
            />
            <StatCard
              label={isEn ? 'In Admin Review' : 'قيد المراجعة الإدارية'}
              value={formatNumber(inReviewCount)}
              icon={<Send className="h-5 w-5" />}
            />
            <StatCard
              label={isEn ? 'Drafts in Progress' : 'مسودات قيد الإعداد'}
              value={formatNumber(draftCount)}
              icon={<Clock className="h-5 w-5" />}
            />
          </div>

          {showNewCourseWizard && (
            <CourseWizardEditor
              mode="instructor"
              categories={categories}
              onCourseCreated={(newId) => {
                router.push(`/instructor/courses/${newId}?step=3`);
              }}
              onCoursePublishedOrSubmitted={() => {
                setShowNewCourseWizard(false);
                void loadData();
              }}
              onClose={() => setShowNewCourseWizard(false)}
            />
          )}

          <div className="space-y-4" data-bosla-tour="instructor-courses-list">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-bosla-ink">
                {isEn
                  ? `Course Catalog (${formatNumber(courses.length)})`
                  : `قائمة الكورسات (${formatNumber(courses.length)})`}
              </h2>
            </div>

            {courses.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <input type="search" value={courseQuery} onChange={e => setCourseQuery(e.target.value)}
                  placeholder={isEn ? 'Search my courses' : 'ابحث في كورساتي'}
                  aria-label={isEn ? 'Search my courses' : 'ابحث في كورساتي'}
                  className="min-h-11 min-w-0 flex-[1_1_15rem] rounded-lg border border-bosla-line bg-bosla-surface px-3 text-bosla-ink placeholder:text-bosla-muted" />
                <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
                  aria-label={isEn ? 'Course status' : 'حالة الكورس'}
                  className="min-h-11 rounded-lg border border-bosla-line bg-bosla-surface px-3 text-bosla-ink">
                  <option value="">{isEn ? 'All statuses' : 'كل الحالات'}</option>
                  <option value="draft">{isEn ? 'Drafts' : 'المسودات'}</option>
                  <option value="review">{isEn ? 'In review' : 'قيد المراجعة'}</option>
                  <option value="published">{isEn ? 'Published' : 'منشور'}</option>
                </select>
                <span role="status" className="text-sm text-bosla-muted">
                  {isEn ? 'Results' : 'النتائج'} {formatNumber(visibleCourses.length)}
                </span>
              </div>
            )}
            {courses.length > 0 && visibleCourses.length === 0 && (
              <Button variant="outline" onClick={() => { setCourseQuery(''); setStatusFilter(''); }}>
                {isEn ? 'Clear filters' : 'مسح الفلاتر'}
              </Button>
            )}
            {courses.length === 0 ? (
              <EmptyStateCard
                icon={<BookOpen className="h-6 w-6" />}
                title={isEn ? 'You have not created any courses yet' : 'لم تقم بإنشاء أي كورس بعد'}
                description={
                  isEn
                    ? 'Start building your first applied course with video uploads and automatic draft saving.'
                    : 'ابدأ بإنشاء أول كورس تطبيقي لك مع رفع الفيديوهات وحفظ المسودة تلقائياً.'
                }
                action={
                  <Button variant="primary" onClick={() => setShowNewCourseWizard(true)}>
                    <Plus className="h-4 w-4" />
                    {isEn ? 'Create First Course' : 'إنشاء أول كورس الآن'}
                  </Button>
                }
              />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {visibleCourses.map((c) => {
                  const ver = c.draftVersion ?? c.publishedVersion;
                  const sections: any[] = ver?.sections ?? [];
                  const lessons: any[] = sections.flatMap((s: any) => s.lessons ?? []);
                  const videoLessons = lessons.filter((l: any) => l.type === 'VIDEO');
                  const readyVideos = videoLessons.filter(
                    (l: any) =>
                      l.videoAssetId && (!l.videoAsset || l.videoAsset.status === 'READY'),
                  );
                  const freePreviewCount = lessons.filter(
                    (l: any) => c.isFree || l.isFreePreview,
                  ).length;

                  const isDraft = c.status === 'DRAFT';
                  const isPublished = c.status === 'PUBLISHED';
                  const statusMeta = getCourseStatusMeta(c.status, locale);

                  return (
                    <Card
                      key={c.id}
                      data-testid={`instructor-course-card-${c.id}`}
                      className="flex flex-col justify-between p-5 space-y-4"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge tone={statusMeta.tone}>{statusMeta.label}</Badge>
                            <Badge tone="info">
                              {c.category
                                ? pick(c.category, 'name').text || c.category.nameAr
                                : isEn
                                  ? 'General'
                                  : 'تصنيف عام'}
                            </Badge>
                            <Badge tone={c.isFree ? 'success' : 'purple'}>
                              {c.isFree
                                ? isEn
                                  ? 'Completely Free'
                                  : 'مجاني بالكامل'
                                : formatEgp(Number(c.priceCents ?? 0))}
                            </Badge>
                          </div>
                          <span className="text-xs font-bold text-bosla-muted">
                            {getDifficultyLabel(c.difficulty, locale)}
                          </span>
                        </div>

                        <div className="flex items-start gap-3">
                          <div className="w-28 shrink-0">
                            <CoverImageFrame
                              src={ver?.thumbnailUrl}
                              alt={pick(ver, 'title').text || c.slug}
                              focalX={ver?.coverFocalX ?? 50}
                              focalY={ver?.coverFocalY ?? 50}
                              fitMode={ver?.coverFitMode ?? 'COVER'}
                              className="rounded-xl border border-bosla-line"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <h3 className="text-base font-extrabold text-bosla-ink line-clamp-1">
                              <bdi>{pick(ver, 'title').text || c.slug}</bdi>
                            </h3>
                            <p className="mt-1 text-xs text-bosla-muted line-clamp-2">
                              <bdi>
                                {pick(ver, 'subtitle').text ||
                                  pick(ver, 'description').text ||
                                  (isEn ? 'No short summary' : 'بدون وصف مختصر')}
                              </bdi>
                            </p>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3 text-xs">
                          <div className="flex items-center gap-1.5 text-bosla-ink">
                            <UserIcon className="h-3.5 w-3.5 text-[var(--bosla-accent)] shrink-0" />
                            <span className="truncate">
                              {isEn ? 'Instructor: ' : 'المدرب: '}
                              <strong>
                                <bdi>{c.instructor?.fullName || user.fullName}</bdi>
                              </strong>
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 text-bosla-ink tabular-nums">
                            <Layers className="h-3.5 w-3.5 text-[var(--bosla-accent)] shrink-0" />
                            <span>
                              {isEn ? 'Lessons: ' : 'الدروس: '}
                              <strong>{formatNumber(lessons.length)}</strong> (
                              {formatNumber(freePreviewCount)}{' '}
                              {isEn ? 'free preview' : 'معاينة مجانية'})
                            </span>
                          </div>

                          <div className="col-span-2 flex items-center gap-1.5 pt-0.5">
                            <FileVideo className="h-3.5 w-3.5 text-[var(--bosla-accent)] shrink-0" />
                            <span className="text-bosla-muted">
                              {isEn ? 'Video Status:' : 'حالة الفيديوهات:'}
                            </span>
                            {lessons.length === 0 ? (
                              <Badge tone="warning">
                                {isEn ? 'Waiting for lessons' : 'بانتظار إضافة دروس'}
                              </Badge>
                            ) : videoLessons.length === 0 ||
                              readyVideos.length === videoLessons.length ? (
                              <Badge tone="success">
                                {isEn
                                  ? `All videos ready (${formatNumber(readyVideos.length)})`
                                  : `جميع الفيديوهات جاهزة للتشغيل (${formatNumber(readyVideos.length)})`}
                              </Badge>
                            ) : (
                              <Badge tone="warning">
                                {isEn
                                  ? `${formatNumber(readyVideos.length)} of ${formatNumber(videoLessons.length)} videos ready`
                                  : `${formatNumber(readyVideos.length)} من ${formatNumber(videoLessons.length)} فيديو جاهز`}
                              </Badge>
                            )}
                          </div>
                        </div>

                        {isPublished && <LessonPerformance course={c.id} isEn={isEn} />}
                        {ver?.reviewFeedbackAr && (
                          <AlertBanner
                            tone="warning"
                            title={isEn ? 'Admin Review Feedback' : 'ملاحظات المراجعة الإدارية'}
                          >
                            <bdi>{ver.reviewFeedbackAr}</bdi>
                          </AlertBanner>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-bosla-line pt-3">
                        <Link href={`/instructor/courses/${c.id}`}>
                          <Button variant="primary" size="sm">
                            {isDraft ? (
                              <>
                                <Sparkles className="h-3.5 w-3.5" />
                                {isEn ? 'Resume Draft' : 'استكمال المسودة'}
                              </>
                            ) : (
                              <>
                                <Edit3 className="h-3.5 w-3.5" />
                                {isEn ? 'Edit Content & Lessons' : 'تعديل المحتوى والدروس'}
                              </>
                            )}
                          </Button>
                        </Link>

                        <div className="flex flex-wrap items-center gap-2">
                          {c.instructorId === user.id && user.role === 'INSTRUCTOR' && c.status !== 'ARCHIVED' && (
                            <button type="button" disabled={Boolean(copyingId)} className="min-h-11 px-2 text-sm font-bold text-bosla-tealText disabled:opacity-60"
                              onClick={async () => {
                                if (!window.confirm(isEn ? 'Copy content to a new draft? Videos and quizzes stay linked. Students and sales are not copied.' : 'نسخ المحتوى لمسودة جديدة؟ الفيديوهات والاختبارات بتفضل مرتبطة بالأصل. الطلاب والمبيعات مش هيتنسخوا.')) return;
                                setCopyingId(c.id);
                                try {
                                  const copy = await apiFetch<{ id: string }>(`/instructor/courses/${c.id}/copy`, { method: 'POST' });
                                  router.push('/instructor/courses/' + copy.id);
                                } catch { pushToast(isEn ? 'Could not copy course' : 'تعذر نسخ الكورس', 'error'); }
                                finally { setCopyingId(''); }
                              }}>{copyingId === c.id ? '…' : isEn ? 'Copy to draft' : 'نسخ لمسودة'}</button>
                          )}
                          {c.instructorId === user.id && user.role === 'INSTRUCTOR' && (
                            <DeleteCourseButton name={pick(ver, 'title').text || c.slug} onConfirm={() => deleteCourse(c.id)} />
                          )}
                          {isPublished ? (
                            <Link href={`/courses/${c.slug}`} target="_blank">
                              <Button variant="secondary" size="sm">
                                <Eye className="h-3.5 w-3.5" />
                                {isEn ? 'Preview Course' : 'معاينة الكورس'}
                              </Button>
                            </Link>
                          ) : (
                            <Link href={`/instructor/courses/${c.id}`}>
                              <Button variant="ghost" size="sm">
                                <Eye className="h-3.5 w-3.5" />
                                {isEn ? 'Preview as Visitor / Student' : 'معاينة كزائر / طالب'}
                              </Button>
                            </Link>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </DashboardShell>
  );
}
