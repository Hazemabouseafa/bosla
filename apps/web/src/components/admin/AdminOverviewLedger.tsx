'use client';

import { DataTable, DataTableEmptyRow } from '@/components/ui/DataTable';
import {OverviewOrder} from './DeskTools';
import React from 'react';
import { normalizeSearch } from '@/lib/learning-navigation';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  BookPlus,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { getCourseStatusMeta, getVideoStatusMeta } from '@/lib/labels';
import { useI18n } from '@/i18n/I18nProvider';
import {
  EventDatesCalendarCard,
  MonthlyProgressSplineChart,
  TopPerformersCard,
} from '@/components/dashboard/DashboardWidgets';
import { Badge, Button } from '@/components/ui/primitives';

export function AdminOverviewLedger({
  owner,
  overview,
  allCourses,
  queueCount,
  offlineEvents,
  paymentsData,
  studentCount,
  instructorCount,
  adminCount,
  overviewCoursePage,
  setOverviewCoursePage,
  onOpenCreateCourse,
  onOpenCreateInstructor,
  onSelectTab,
  onEditCourse,
}: {
  owner:string;
  overview: any;
  allCourses: any[];
  queueCount: number;
  offlineEvents: any[];
  paymentsData: any | null;
  studentCount: number;
  instructorCount: number;
  adminCount: number;
  overviewCoursePage: number;
  setOverviewCoursePage: React.Dispatch<React.SetStateAction<number>>;
  onOpenCreateCourse: () => void;
  onOpenCreateInstructor: () => void;
  onSelectTab: (tab: any) => void;
  onEditCourse: (course: any) => void;
}) {
  const { locale, isEn, pick, formatNumber, formatEgp } = useI18n();

  const publishedCoursesCount = allCourses.filter((c) => c.status === 'PUBLISHED').length;
  const publishedPercent = allCourses.length
    ? Math.round((publishedCoursesCount / allCourses.length) * 100)
    : 0;
  const videoStatusEntries = Object.entries(
    overview?.infrastructure?.videoStatusCounts ?? {},
  ) as Array<[string, number]>;
  const totalVideoAssets = Math.max(
    0,
    videoStatusEntries.reduce((sum, [, count]) => sum + Number(count || 0), 0),
  );
  const readyVideosCount = Number(overview?.infrastructure?.videoStatusCounts?.READY ?? 0);
  const paidByMonth = new Map<number, number>();
  for (const tx of paymentsData?.transactions ?? []) {
    if (tx.status !== 'PAID' || tx.currency !== 'EGP') continue;
    const date = new Date(tx.paidAt || tx.createdAt);
    const month = date.getFullYear() * 12 + date.getMonth();
    paidByMonth.set(month, (paidByMonth.get(month) ?? 0) + Number(tx.amountCents));
  }
  const now = new Date();
  const revenueSeries = Array.from({ length: 8 }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth() - 7 + index, 1);
    const month = date.getFullYear() * 12 + date.getMonth();
    return {
      label: date.toLocaleString(isEn ? 'en' : 'ar-EG', { month: 'short' }),
      current: (paidByMonth.get(month) ?? 0) / 100,
      previous: (paidByMonth.get(month - 1) ?? 0) / 100,
    };
  });
  const topCourses = [...allCourses]
    .sort((a, b) => Number(b._count?.enrollments ?? 0) - Number(a._count?.enrollments ?? 0))
    .slice(0, 3);

  const [search, setSearch] = React.useState('');
  const words = normalizeSearch(search).split(' ').filter(Boolean);
  const matches = words.length ? allCourses.filter(course => {
    const text = normalizeSearch([course.draftVersion?.titleAr, course.draftVersion?.titleEn,
      course.publishedVersion?.titleAr, course.publishedVersion?.titleEn,
      course.slug, course.instructor?.fullName].join(' '));
    return words.every(word => text.includes(word));
  }) : allCourses;
  const pageSize = 5;
  const totalPages = Math.max(1, Math.ceil(matches.length / pageSize));
  const safePage = Math.min(overviewCoursePage, totalPages);
  const pageSlice = matches.slice((safePage - 1) * pageSize, safePage * pageSize);

  const freeDiskGb = overview?.infrastructure?.disk?.freeBytes
    ? `${formatNumber(Number((overview.infrastructure.disk.freeBytes / 1024 / 1024 / 1024).toFixed(1)))} GB`
    : isEn
      ? 'Unavailable'
      : 'غير متاحة';

  return (
    <OverviewOrder owner={owner}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-bosla-line pt-5">
        <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center [&>button]:min-h-11 [&>button]:whitespace-normal [&>button:first-child]:col-span-2">
          <Button variant="primary" size="sm" onClick={onOpenCreateCourse}>
            <BookPlus className="h-4 w-4" />
            {isEn ? 'Create Course' : 'إضافة كورس جديد'}
          </Button>
          <Button variant="outline" size="sm" onClick={onOpenCreateInstructor}>
            <UserPlus className="h-4 w-4" />
            {isEn ? 'Add Instructor' : 'إضافة مدرب'}
          </Button>
          <Button variant="outline" size="sm" onClick={() => onSelectTab('finance')}>
            <Wallet className="h-4 w-4" />
            {isEn ? 'Payments & commissions' : 'المدفوعات والعمولات'}
          </Button>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 empty:hidden sm:w-auto max-sm:[&>button]:w-full max-sm:[&>button]:justify-center [&>button]:min-h-11">
          {([
            ['media', overview.infrastructure?.videoStatusCounts?.FAILED, isEn ? 'Failed videos' : 'فيديوهات فشل تجهيزها'],
            ['support', overview.queues?.pendingSupportRecoveries, isEn ? 'Recovery requests' : 'طلبات استعادة الحساب'],
            ['cms_leads', overview.queues?.newLeads, isEn ? 'New inquiries' : 'استفسارات جديدة'],
          ] as const).map(([tab, count, label]) => Number(count) > 0 && (
            <Button key={tab} size="sm" variant="outline" onClick={() => onSelectTab(tab)}>{label} ({formatNumber(Number(count))})</Button>
          ))}
          {queueCount > 0 && (
            <button
              type="button"
              onClick={() => onSelectTab('editorial')}
              className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-[#F5B94A]/40 bg-[#F5B94A]/10 px-3 text-xs font-semibold text-[var(--bosla-status-warning)] transition-colors hover:bg-[#F5B94A]/20 cursor-pointer tabular-nums"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              <span>
                {isEn
                  ? `Review Queue: ${formatNumber(queueCount)} pending approval`
                  : `كورسات للمراجعة: ${formatNumber(queueCount)} بانتظار الاعتماد`}
              </span>
            </button>
          )}
          {Number(overview?.queues?.pendingInstructorApplications ?? 0) > 0 && (
            <button
              type="button"
              data-testid="overview-pending-instructor-apps-btn"
              onClick={() => onSelectTab('instructor_applications')}
              className="inline-flex min-h-[36px] items-center gap-2 rounded-lg border border-bosla-teal/40 bg-bosla-teal/10 px-3 text-xs font-semibold text-bosla-tealText transition-colors hover:bg-bosla-teal/20 cursor-pointer tabular-nums"
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>
                {isEn
                  ? `Instructor Applications: ${formatNumber(overview.queues.pendingInstructorApplications)} pending`
                  : `طلبات المدربين: ${formatNumber(overview.queues.pendingInstructorApplications)} بانتظار المراجعة`}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Unified Hairline Architectural Operational Pulse Strip */}
      <div className="grid grid-cols-1 min-[360px]:grid-cols-2 xl:grid-cols-4 overflow-hidden rounded-xl border border-bosla-line bg-[var(--bosla-surface-card)]">
        <div className="flex min-w-0 items-start justify-between gap-2 p-3 sm:p-5 border-b xl:border-b-0 min-[360px]:border-e border-bosla-line">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-bosla-muted">
              {isEn ? 'Total Confirmed Revenue' : 'إجمالي الإيرادات المؤكدة'}
            </p>
            <p className="text-lg sm:text-2xl font-bold text-bosla-ink tabular-nums break-words">
              {formatEgp(overview.revenue?.totalPaidCents ?? 0)}
            </p>
            <p className="text-xs font-medium text-[var(--bosla-status-success)] tabular-nums">
              {isEn
                ? `${formatNumber(overview.revenue?.paidCount ?? 0)} txns • ${formatNumber(overview.activeSubscriptions ?? 0)} active plans`
                : `${formatNumber(overview.revenue?.paidCount ?? 0)} عملية • ${formatNumber(overview.activeSubscriptions ?? 0)} اشتراك`}
            </p>
          </div>

        </div>

        <div className="flex min-w-0 items-start justify-between gap-2 p-3 sm:p-5 border-b xl:border-b-0 xl:border-e border-bosla-line">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-bosla-muted">
              {isEn ? 'Courses Readiness & Publishing' : 'جاهزية ونشر الكورسات'}
            </p>
            <p className="text-lg sm:text-2xl font-bold text-bosla-ink tabular-nums">
              <bdi dir="ltr">{formatNumber(publishedPercent)}%</bdi>
            </p>
            <p className="text-xs font-medium text-[var(--bosla-status-warning)] tabular-nums">
              {isEn
                ? `${formatNumber(publishedCoursesCount)} of ${formatNumber(allCourses.length)} published • ${formatNumber(queueCount)} in review`
                : `${formatNumber(publishedCoursesCount)} من ${formatNumber(allCourses.length)} منشور • ${formatNumber(queueCount)} بالمراجعة`}
            </p>
          </div>

        </div>

        <div className="flex min-w-0 items-start justify-between gap-2 p-3 sm:p-5 border-b min-[360px]:border-b-0 min-[360px]:border-e border-bosla-line">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-bosla-muted">
              {isEn ? 'Users & Certificates' : 'المستخدمون والشهادات'}
            </p>
            <p className="text-lg sm:text-2xl font-bold text-bosla-ink tabular-nums">
              {formatNumber(studentCount + instructorCount + adminCount)}
            </p>
            <p className="text-xs font-medium text-[var(--bosla-accent)] tabular-nums">
              {isEn
                ? `Students: ${formatNumber(studentCount)} • Certs: ${formatNumber(overview.certificatesIssued ?? 0)}`
                : `طلاب: ${formatNumber(studentCount)} • شهادات: ${formatNumber(overview.certificatesIssued ?? 0)}`}
            </p>
          </div>

        </div>

        <div className="flex min-w-0 items-start justify-between gap-2 p-3 sm:p-5">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-bosla-muted">
              {isEn ? 'Media & Server Status' : 'حالة الوسائط والخادم'}
            </p>
            <p className="text-base sm:text-xl font-bold text-bosla-ink tabular-nums">
              {totalVideoAssets ? <bdi dir="ltr">{formatNumber(readyVideosCount)}/{formatNumber(totalVideoAssets)}</bdi> : (isEn ? 'No videos' : 'لا توجد فيديوهات')}
            </p>
            <p className="text-xs font-medium text-bosla-muted tabular-nums">
              {isEn ? 'Free disk: ' : 'مساحة متاحة: '}
              <span className="text-[var(--bosla-status-success)]">{freeDiskGb}</span>
            </p>
          </div>

        </div>
      </div>

      {/* Main Ledger Split: Courses Table + Trends vs Insights Rail */}
      <div className="grid min-w-0 gap-5">
        <div className="min-w-0 w-full space-y-5">
          {/* Active Courses & Publishing Ledger Table */}
          <div className="min-w-0 w-full overflow-hidden rounded-xl border border-bosla-line bg-[var(--bosla-surface-card)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bosla-line bg-[var(--bosla-surface-raised)] px-4 sm:px-5 py-3.5">
              <div className="min-w-0">
                <h2 className="text-lg font-bold text-bosla-ink">
                  {isEn ? 'Courses' : 'الكورسات'} <span className="text-sm font-medium text-bosla-muted" role="status">({formatNumber(matches.length)})</span>
                </h2>
              </div>
              <input type="search" value={search}
                onChange={event => { setSearch(event.target.value); setOverviewCoursePage(1); }}
                placeholder={isEn ? 'Course or instructor name' : 'اسم الكورس أو المدرب'}
                aria-label={isEn ? 'Course or instructor name' : 'اسم الكورس أو المدرب'}
                className="min-h-11 min-w-0 flex-1 basis-48 rounded-lg border border-bosla-line bg-bosla-surface px-3 text-sm text-bosla-ink placeholder:text-bosla-muted sm:max-w-sm" />
              <Link className="py-2 text-sm font-semibold text-bosla-tealText hover:underline" href="/admin/courses?view=catalog">
                {isEn ? 'Manage all courses' : 'إدارة كل الكورسات'}
              </Link>
            </div>

            <div className="w-full overflow-x-auto">
              <DataTable className="bosla-course-index text-start text-xs sm:text-sm">
                <thead>
                  <tr>
                    <th className="py-2.5 px-3 text-start">
                      {isEn ? 'Course & Instructor' : 'الكورس والمدرب'}
                    </th>
                    <th className="py-2.5 px-3 text-start">{isEn ? 'Status' : 'الحالة'}</th>
                    <th className="py-2.5 px-3 text-start">{isEn ? 'Enrolled' : 'المسجلون'}</th>
                    <th className="py-2.5 px-3 text-start">{isEn ? 'Actions' : 'التحكم'}</th>
                  </tr>
                </thead>
                <tbody>
                  {pageSlice.length === 0 ? (
                    <DataTableEmptyRow colSpan={4}>
                        {words.length ? <button type="button" className="min-h-11 text-bosla-tealText underline" onClick={() => setSearch('')}>{isEn ? 'No results. Clear search' : 'لا توجد نتائج. مسح البحث'}</button> : isEn ? 'No courses registered yet.' : 'لا توجد كورسات مسجلة بعد.'}
                    </DataTableEmptyRow>
                  ) : (
                    pageSlice.map((c) => {
                      const st = getCourseStatusMeta(c.status, locale);
                      const ver = c.draftVersion ?? c.publishedVersion;
                      const title = pick(ver, 'title').text || c.slug;
                      return (
                        <tr
                          key={c.id}
                          className="hover:bg-[var(--bosla-surface-raised)] transition-colors"
                        >
                          <td className="py-2.5 px-3">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {ver?.thumbnailUrl ? (
                                <img
                                  src={ver.thumbnailUrl}
                                  alt={title}
                                  className="h-9 w-12 shrink-0 rounded-md object-cover border border-bosla-line"
                                />
                              ) : (
                                <div className="h-9 w-12 shrink-0 rounded-md border border-bosla-line bg-[var(--bosla-surface-raised)] flex items-center justify-center text-[var(--bosla-accent)]">
                                  <BookOpen className="h-4 w-4" />
                                </div>
                              )}
                              <div className="min-w-0">
                                <p className="font-semibold text-bosla-ink leading-relaxed max-w-[175px] xl:max-w-[230px]">
                                  <bdi>{title}</bdi>
                                </p>
                                <p className="text-[11px] text-bosla-muted leading-relaxed max-w-[175px] xl:max-w-[230px]">
                                  <bdi>{c.instructor?.fullName || (isEn ? 'Unassigned' : 'غير محدد')}</bdi>
                                  {c.category ? ` • ${pick(c.category, 'name').text || c.category.nameAr}` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <Badge tone={st.tone} className="bosla-admin-pill-nowrap">
                              {st.label}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 font-bold text-bosla-ink tabular-nums whitespace-nowrap">
                            <span className="sm:hidden">{isEn ? 'Enrolled ' : 'المسجلون '}</span>{formatNumber(c._count?.enrollments ?? 0)}
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                className="!min-h-[34px] !px-2.5"
                                onClick={() => onEditCourse(c)}
                              >
                                {isEn ? 'Edit' : 'تعديل'}
                              </Button>
                              <Link href={`/instructor/courses/${c.id}`} className="px-2 py-2 text-sm font-semibold text-bosla-tealText hover:underline">
                                {isEn ? 'Lessons' : 'الدروس'}
                              </Link>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </DataTable>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-bosla-line bg-[var(--bosla-surface-raised)] px-4 py-2.5 text-xs text-bosla-muted">
                <span className="tabular-nums">
                  {isEn
                    ? `Page ${formatNumber(safePage)} of ${formatNumber(totalPages)}`
                    : `صفحة ${formatNumber(safePage)} من ${formatNumber(totalPages)}`}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage <= 1}
                    onClick={() => setOverviewCoursePage((p) => Math.max(1, p - 1))}
                  >
                    {isEn ? 'Previous' : 'السابق'}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={safePage >= totalPages}
                    onClick={() => setOverviewCoursePage((p) => Math.min(totalPages, p + 1))}
                  >
                    {isEn ? 'Next' : 'التالي'}
                  </Button>
                </div>
              </div>
            )}
          </div>

          {paidByMonth.size > 0 && (
            <MonthlyProgressSplineChart
              title={isEn ? 'Paid EGP transactions in the loaded records' : 'العمليات المسدّدة بالجنيه في السجلات المحمّلة'}
              currentLabel={isEn ? 'Month' : 'الشهر'}
              previousLabel={isEn ? 'Previous month' : 'الشهر السابق'}
              valueUnit={isEn ? ' EGP' : ' ج.م'}
              seriesByFilter={{ [isEn ? 'Payments' : 'المدفوعات']: revenueSeries }}
            />
          )}
          {/* Compact Infrastructure Status Line */}
          {videoStatusEntries.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] px-4 py-3 text-xs text-bosla-muted">
              <span className="font-semibold text-bosla-ink">
                {isEn ? 'Video Transcoding Pipeline (HLS):' : 'تفصيل معالجة ملفات الفيديو (HLS):'}
              </span>
              <div className="flex flex-wrap items-center gap-4 tabular-nums">
                {videoStatusEntries.map(([stKey, count]) => (
                  <span key={stKey}>
                    {getVideoStatusMeta(stKey, locale).label}:{' '}
                    <strong className="text-bosla-ink">{formatNumber(count)}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

      </div>
        <details className="rounded-xl border border-bosla-line bg-bosla-surface">
          <summary className="cursor-pointer px-4 py-3 font-semibold text-bosla-ink">
            {isEn ? 'Events and popular courses' : 'الفعاليات والكورسات الأكثر تسجيلًا'}
          </summary>
          <div className="grid min-w-0 gap-5 border-t border-bosla-line p-4 lg:grid-cols-2">
          <EventDatesCalendarCard
            title={isEn ? 'Offline Event Dates' : 'مواعيد الفعاليات الأوفلاين'}
            events={offlineEvents}
            onSeeAllClick={() => onSelectTab('events')}
          />

          <TopPerformersCard
            title={isEn ? 'Top Courses & Faculty' : 'أكثر الكورسات والخبراء تفاعلاً'}
            items={topCourses.map((c) => {
              const ver = c.publishedVersion || c.draftVersion;
              return {
                id: c.id,
                name: pick(ver, 'title').text || c.slug,
                subtitle: c.instructor?.fullName || (isEn ? 'BOSLA Instructor' : 'مدرب بوصلة'),
                score: isEn
                  ? `${formatNumber(c._count?.enrollments ?? 0)} enrolled`
                  : `${formatNumber(c._count?.enrollments ?? 0)} مسجل`,
              };
            })}
          />
          </div>
        </details>
    </OverviewOrder>
  );
}
