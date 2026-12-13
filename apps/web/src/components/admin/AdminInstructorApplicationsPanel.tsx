'use client';

import { DataTable } from '@/components/ui/DataTable';
import React, { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  Clock,
  FileCheck2,
  History,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  INSTRUCTOR_APPLICATION_FIELD_LIMITS,
  type InstructorApplicationStatusCode,
} from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { hasExactSuperAdminAuthority } from '@/components/admin/AdminNavMap';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  NativeModal,
  StatCard,
  inputClassName,
} from '@/components/ui/primitives';

export interface InstructorApplicationDecisionRecord {
  id: string;
  action: 'SUBMITTED' | 'RESUBMITTED' | 'APPROVED' | 'REJECTED';
  reason: string | null;
  createdAt: string;
  actor: {
    id: string;
    fullName: string;
    role: string;
  } | null;
}

export interface AdminInstructorApplicationItem {
  id: string;
  userId: string;
  professionalBio: string;
  academicQualifications: string;
  trainingExperience: string;
  fieldExperience: string;
  status: InstructorApplicationStatusCode;
  submittedAt: string;
  rejectionReason: string | null;
  reviewedAt: string | null;
  revisionCount: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  user?: {
    id: string;
    fullName: string;
    email: string | null;
    phoneE164: string;
    role: string;
    status: string;
    avatarUrl: string | null;
    createdAt: string;
  };
  reviewedBy: {
    id: string;
    fullName: string;
    role: string;
  } | null;
  decisions: InstructorApplicationDecisionRecord[];
}

interface CountsSummary {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
}

type FilterTab = 'ALL' | InstructorApplicationStatusCode;

function statusBadgeTone(
  status: InstructorApplicationStatusCode,
): 'warning' | 'success' | 'danger' {
  if (status === 'APPROVED') return 'success';
  if (status === 'REJECTED') return 'danger';
  return 'warning';
}

function statusLabel(status: InstructorApplicationStatusCode, isEn: boolean): string {
  if (status === 'APPROVED') return isEn ? 'Approved' : 'تمت الموافقة';
  if (status === 'REJECTED') return isEn ? 'Rejected' : 'مرفوض';
  return isEn ? 'Pending Review' : 'قيد المراجعة';
}

function decisionActionLabel(
  action: InstructorApplicationDecisionRecord['action'],
  isEn: boolean,
): string {
  switch (action) {
    case 'SUBMITTED':
      return isEn ? 'Submitted Application' : 'تقديم الطلب';
    case 'RESUBMITTED':
      return isEn ? 'Edited & Resubmitted' : 'تعديل وإعادة التقديم';
    case 'APPROVED':
      return isEn ? 'Approved by Super Admin' : 'موافقة المدير الأعلى';
    case 'REJECTED':
      return isEn ? 'Rejected with Reason' : 'رفض مع توضيح السبب';
  }
}

function AdminInstructorApplicationsPanelInner({
  onPendingCountChange,
}: {
  onPendingCountChange?: (pendingCount: number) => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, pushToast } = useAuth();
  const { isEn, formatDate, formatDateTime, formatNumber, formatApiError } = useI18n();

  const isExactSuperAdmin = hasExactSuperAdminAuthority(user);
  const deepLinkId = searchParams.get('applicationId');

  const [items, setItems] = useState<AdminInstructorApplicationItem[]>([]);
  const [counts, setCounts] = useState<CountsSummary>({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [statusFilter, setStatusFilter] = useState<FilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [selectedApp, setSelectedApp] = useState<AdminInstructorApplicationItem | null>(null);
  const [rejectMode, setRejectMode] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const handledDeepLinkRef = useRef<string | null>(null);
  const rejectTextareaRef = useRef<HTMLTextAreaElement>(null);
  const tableHeadingId = useId();
  const searchInputId = useId();

  const loadApplications = useCallback(
    async (filterValue: FilterTab = statusFilter) => {
      if (!isExactSuperAdmin) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      try {
        const qs = filterValue === 'ALL' ? '' : `?status=${encodeURIComponent(filterValue)}`;
        const res = await apiFetch<{
          items: AdminInstructorApplicationItem[];
          counts: CountsSummary;
        }>(`/admin/instructor-applications${qs}`);
        setItems(Array.isArray(res.items) ? res.items : []);
        const nextCounts = res.counts || { total: 0, pending: 0, approved: 0, rejected: 0 };
        setCounts(nextCounts);
        onPendingCountChange?.(nextCounts.pending);
      } catch (err: any) {
        setLoadError(
          formatApiError(
            err?.code,
            err?.message ||
              (isEn ? 'Unable to load instructor applications' : 'تعذر تحميل طلبات المدربين'),
          ),
        );
      } finally {
        setLoading(false);
      }
    },
    [formatApiError, isEn, isExactSuperAdmin, onPendingCountChange, statusFilter],
  );

  useEffect(() => {
    void loadApplications(statusFilter);
  }, [loadApplications, statusFilter]);

  const openApplicationModal = useCallback((app: AdminInstructorApplicationItem) => {
    setSelectedApp(app);
    setRejectMode(false);
    setRejectionReason('');
    setReasonError(null);
    setConflictBanner(null);
  }, []);

  const closeApplicationModal = useCallback(() => {
    setSelectedApp(null);
    setRejectMode(false);
    setRejectionReason('');
    setReasonError(null);
    setConflictBanner(null);
  }, []);

  useEffect(() => {
    if (!deepLinkId || !isExactSuperAdmin) return;
    if (handledDeepLinkRef.current === deepLinkId) return;

    const match = items.find((item) => item.id === deepLinkId);
    if (match) {
      handledDeepLinkRef.current = deepLinkId;
      openApplicationModal(match);
      return;
    }

    if (!loading) {
      handledDeepLinkRef.current = deepLinkId;
      void apiFetch<AdminInstructorApplicationItem>(
        `/admin/instructor-applications/${encodeURIComponent(deepLinkId)}`,
      )
        .then((detail) => {
          openApplicationModal(detail);
        })
        .catch(() => {
          // Non-fatal: deep link might point to a deleted or invalid record
        });
    }
  }, [deepLinkId, isExactSuperAdmin, items, loading, openApplicationModal]);

  useEffect(() => {
    if (rejectMode) {
      rejectTextareaRef.current?.focus();
    }
  }, [rejectMode]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => {
      const haystacks = [
        item.user?.fullName || '',
        item.user?.phoneE164 || '',
        item.user?.email || '',
        item.professionalBio,
        item.academicQualifications,
        item.trainingExperience,
        item.fieldExperience,
      ];
      return haystacks.some((val) => val.toLowerCase().includes(q));
    });
  }, [items, searchQuery]);

  if (!isExactSuperAdmin) {
    return (
      <Card className="p-8 text-center space-y-4 border-rose-500/30">
        <ShieldAlert className="h-10 w-10 text-rose-400 mx-auto" />
        <h2 className="text-xl font-black text-bosla-ink">
          {isEn ? 'Super Admin Authorization Required' : 'هذا القسم متاح للمدير الأعلى فقط'}
        </h2>
        <p className="text-xs text-bosla-muted max-w-md mx-auto">
          {isEn
            ? 'Reviewing, approving, or rejecting instructor applications is strictly restricted to accounts holding the Super Admin role.'
            : 'مراجعة طلبات الانضمام كمدرب والموافقة عليها أو رفضها صلاحية حصرية لحسابات المدير الأعلى (SUPER_ADMIN).'}
        </p>
        <div className="pt-2">
          <Button variant="primary" size="sm" onClick={() => router.push('/admin')}>
            {isEn ? 'Return to Admin Overview' : 'العودة إلى لوحة الإدارة'}
          </Button>
        </div>
      </Card>
    );
  }

  const handleDecision = async (decision: 'APPROVED' | 'REJECTED') => {
    if (!selectedApp || submittingDecision) return;

    const trimmedReason = rejectionReason.trim();
    if (decision === 'REJECTED') {
      if (trimmedReason.length < INSTRUCTOR_APPLICATION_FIELD_LIMITS.rejectionReasonMinLength) {
        setReasonError(
          isEn
            ? `Please provide a clear rejection reason of at least ${INSTRUCTOR_APPLICATION_FIELD_LIMITS.rejectionReasonMinLength} characters.`
            : `يرجى كتابة سبب واضح للرفض (${INSTRUCTOR_APPLICATION_FIELD_LIMITS.rejectionReasonMinLength} أحرف على الأقل).`,
        );
        rejectTextareaRef.current?.focus();
        return;
      }
      if (trimmedReason.length > INSTRUCTOR_APPLICATION_FIELD_LIMITS.rejectionReasonMaxLength) {
        setReasonError(
          isEn
            ? `Rejection reason must not exceed ${INSTRUCTOR_APPLICATION_FIELD_LIMITS.rejectionReasonMaxLength} characters.`
            : `سبب الرفض يجب ألا يتجاوز ${INSTRUCTOR_APPLICATION_FIELD_LIMITS.rejectionReasonMaxLength} حرف.`,
        );
        rejectTextareaRef.current?.focus();
        return;
      }
    }

    setReasonError(null);
    setConflictBanner(null);
    setSubmittingDecision(true);

    try {
      const res = await apiFetch<{
        application: AdminInstructorApplicationItem;
        counts: CountsSummary;
      }>(`/admin/instructor-applications/${selectedApp.id}/review`, {
        method: 'POST',
        body: JSON.stringify(
          decision === 'REJECTED'
            ? { decision: 'REJECTED', rejectionReason: trimmedReason }
            : { decision: 'APPROVED' },
        ),
      });

      setSelectedApp(res.application);
      setRejectMode(false);
      setRejectionReason('');
      setCounts(res.counts);
      onPendingCountChange?.(res.counts.pending);
      await loadApplications(statusFilter);

      pushToast(
        decision === 'APPROVED'
          ? isEn
            ? 'Application approved and Instructor role granted.'
            : 'تمت الموافقة على الطلب ومنح صلاحية المدرب للمتقدم.'
          : isEn
            ? 'Application rejected and applicant notified with reason.'
            : 'تم رفض الطلب وإشعار المتقدم بسبب الرفض.',
        'success',
      );
    } catch (err: any) {
      if (err?.code === 'INSTRUCTOR_APPLICATION_ALREADY_REVIEWED') {
        const reviewerText = err?.reviewedByName
          ? isEn
            ? `Reviewed by: ${err.reviewedByName}.`
            : `تمت المراجعة بواسطة: ${err.reviewedByName}.`
          : '';
        setConflictBanner(
          isEn
            ? `This application has already been reviewed and decided. ${reviewerText}`
            : `تمت مراجعة هذا الطلب بالفعل واتخاذ قرار بشأنه. ${reviewerText}`,
        );
        try {
          const latest = await apiFetch<AdminInstructorApplicationItem>(
            `/admin/instructor-applications/${selectedApp.id}`,
          );
          setSelectedApp(latest);
        } catch {
          // Ignore secondary detail fetch error
        }
        await loadApplications(statusFilter);
      } else {
        const msg = formatApiError(
          err?.code,
          err?.message || (isEn ? 'Unable to submit review decision' : 'تعذر تنفيذ قرار المراجعة'),
        );
        if (decision === 'REJECTED') {
          setReasonError(msg);
        } else {
          pushToast(msg, 'error');
        }
      }
    } finally {
      setSubmittingDecision(false);
    }
  };

  const statusTabs: Array<{ key: FilterTab; label: string; count: number }> = [
    { key: 'ALL', label: isEn ? 'All' : 'الكل', count: counts.total },
    { key: 'PENDING', label: isEn ? 'Pending' : 'قيد المراجعة', count: counts.pending },
    { key: 'APPROVED', label: isEn ? 'Approved' : 'تمت الموافقة', count: counts.approved },
    { key: 'REJECTED', label: isEn ? 'Rejected' : 'مرفوض', count: counts.rejected },
  ];

  return (
    <div className="space-y-6" data-testid="admin-instructor-applications-panel">
      {/* Header + Refresh */}
      <Card className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="info">SUPER_ADMIN</Badge>
            <h2 id={tableHeadingId} className="text-lg sm:text-xl font-black text-bosla-ink">
              {isEn ? 'Instructor Applications Queue' : 'طابور طلبات الانضمام كمدرب'}
            </h2>
          </div>
          <p className="text-xs sm:text-sm text-bosla-muted">
            {isEn
              ? 'Review applicant qualifications and expertise before granting Instructor Portal access.'
              : 'مراجعة المؤهلات العلمية والخبرة التدريبية والميدانية للمتقدمين قبل منحهم صلاحية لوحة المدرب.'}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadApplications(statusFilter)}
          disabled={loading}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          {isEn ? 'Refresh Queue' : 'تحديث الطابور'}
        </Button>
      </Card>

      {/* KPI Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={isEn ? 'Total Applications' : 'إجمالي الطلبات'}
          value={formatNumber(counts.total)}
          icon={<UserCheck className="h-5 w-5" />}
        />
        <StatCard
          label={isEn ? 'Pending Review' : 'قيد المراجعة'}
          value={formatNumber(counts.pending)}
          icon={<Clock className="h-5 w-5 text-bosla-warning" />}
        />
        <StatCard
          label={isEn ? 'Approved Instructors' : 'الطلبات المقبولة'}
          value={formatNumber(counts.approved)}
          icon={<CheckCircle2 className="h-5 w-5 text-bosla-success" />}
        />
        <StatCard
          label={isEn ? 'Rejected Applications' : 'الطلبات المرفوضة'}
          value={formatNumber(counts.rejected)}
          icon={<XCircle className="h-5 w-5 text-bosla-danger" />}
        />
      </div>

      {/* Filters & Accessible <search> Toolbar */}
      <Card className="p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label={isEn ? 'Filter applications by status' : 'تصفية الطلبات حسب الحالة'}>
            {statusTabs.map((tab) => {
              const active = statusFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`instructor-apps-filter-${tab.key.toLowerCase()}`}
                  onClick={() => setStatusFilter(tab.key)}
                  className={`inline-flex min-h-[38px] items-center gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                    active
                      ? 'border-bosla-teal bg-bosla-teal/15 text-bosla-ink'
                      : 'border-bosla-line bg-bosla-deep text-bosla-muted hover:text-bosla-ink'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="rounded-md bg-bosla-surface px-1.5 py-0.5 text-[11px] tabular-nums text-bosla-ink">
                    {formatNumber(tab.count)}
                  </span>
                </button>
              );
            })}
          </div>

          <search className="w-full sm:w-80">
            <form onSubmit={(e) => e.preventDefault()} className="relative">
              <label htmlFor={searchInputId} className="sr-only">
                {isEn ? 'Search instructor applications' : 'ابحث في طلبات المدربين'}
              </label>
              <Search className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 h-4 w-4 text-bosla-muted" />
              <input
                id={searchInputId}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  isEn
                    ? 'Search name, phone, email, bio...'
                    : 'ابحث بالاسم، الهاتف، البريد، الخبرة...'
                }
                className={`${inputClassName} !ps-9`}
              />
            </form>
          </search>
        </div>
      </Card>

      {loadError && (
        <AlertBanner tone="danger" title={isEn ? 'Failed to load queue' : 'تعذر تحميل الطلبات'}>
          {loadError}
        </AlertBanner>
      )}

      {/* Results List */}
      {loading ? (
        <Card className="p-8 text-center text-sm font-bold text-bosla-muted">
          {isEn ? 'Loading instructor applications...' : 'جاري تحميل طلبات الانضمام كمدرب...'}
        </Card>
      ) : filteredItems.length === 0 ? (
        <EmptyState
          title={isEn ? 'No instructor applications match' : 'لا توجد طلبات مطابقة حاليًا'}
          description={
            isEn
              ? 'Submitted applications will appear here prioritized with pending items first.'
              : 'ستظهر طلبات الانضمام كمدرب هنا فور إرسالها مع عرض الطلبات المعلقة أولاً.'
          }
        />
      ) : (
        <>
          {/* Keyboard-scrollable Desktop Table */}
          <div
            tabIndex={0}
            role="region"
            aria-labelledby={tableHeadingId}
            className="hidden md:block overflow-x-auto rounded-2xl border border-bosla-line bg-bosla-surface focus-visible:outline-2 focus-visible:outline-bosla-teal"
          >
            <DataTable className="min-w-[780px] text-start text-sm">
              <thead className="border-b border-bosla-line bg-bosla-deep text-xs font-bold text-bosla-muted">
                <tr>
                  <th className="px-4 py-3 text-start">{isEn ? 'Applicant' : 'المتقدم'}</th>
                  <th className="px-4 py-3 text-start">{isEn ? 'Qualifications & Bio' : 'المؤهل والخبرة'}</th>
                  <th className="px-4 py-3 text-start">{isEn ? 'Submitted At' : 'تاريخ التقديم'}</th>
                  <th className="px-4 py-3 text-start">{isEn ? 'Status' : 'الحالة'}</th>
                  <th className="px-4 py-3 text-start">{isEn ? 'Reviewer' : 'المراجع'}</th>
                  <th className="px-4 py-3 text-end">{isEn ? 'Action' : 'إجراء'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-bosla-line">
                {filteredItems.map((app) => (
                  <tr
                    key={app.id}
                    data-testid={`instructor-app-row-${app.id}`}
                    className="hover:bg-bosla-surfaceHover/50 transition-colors"
                  >
                    <td className="px-4 py-3.5 align-top">
                      <p className="font-extrabold text-bosla-ink">
                        <bdi>{app.user?.fullName || '—'}</bdi>
                      </p>
                      <p className="text-xs text-bosla-muted tabular-nums" dir="ltr">
                        {app.user?.phoneE164 || '—'}
                      </p>
                      {app.user?.email && (
                        <p className="text-xs text-bosla-muted break-all" dir="ltr">
                          {app.user.email}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top max-w-xs">
                      <p className="text-xs font-semibold text-bosla-ink line-clamp-2">
                        <bdi>{app.academicQualifications}</bdi>
                      </p>
                      <p className="mt-1 text-xs text-bosla-muted line-clamp-2">
                        <bdi>{app.professionalBio}</bdi>
                      </p>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-bosla-muted whitespace-nowrap tabular-nums">
                      <div>{formatDateTime(app.submittedAt)}</div>
                      {app.revisionCount > 1 && (
                        <Badge tone="neutral" className="mt-1">
                          {isEn
                            ? `Revision #${formatNumber(app.revisionCount)}`
                            : `إعادة تقديم #${formatNumber(app.revisionCount)}`}
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top">
                      <Badge tone={statusBadgeTone(app.status)}>
                        {statusLabel(app.status, isEn)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 align-top text-xs text-bosla-muted">
                      {app.reviewedBy ? (
                        <div>
                          <p className="font-semibold text-bosla-ink">{app.reviewedBy.fullName}</p>
                          {app.reviewedAt && (
                            <p className="tabular-nums">{formatDate(app.reviewedAt)}</p>
                          )}
                        </div>
                      ) : (
                        <span>—</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 align-top text-end whitespace-nowrap">
                      <Button
                        type="button"
                        variant={app.status === 'PENDING' ? 'primary' : 'outline'}
                        size="sm"
                        data-testid={`review-application-btn-${app.id}`}
                        onClick={() => openApplicationModal(app)}
                      >
                        <FileCheck2 className="h-4 w-4" />
                        {app.status === 'PENDING'
                          ? isEn
                            ? 'Review Application'
                            : 'مراجعة الطلب'
                          : isEn
                            ? 'View Details'
                            : 'عرض التفاصيل'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </DataTable>
          </div>

          {/* Mobile Responsive Cards (no horizontal scroll at 390px) */}
          <div className="space-y-3 md:hidden">
            {filteredItems.map((app) => (
              <Card
                key={app.id}
                data-testid={`instructor-app-card-${app.id}`}
                className="p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-extrabold text-bosla-ink">
                      <bdi>{app.user?.fullName || '—'}</bdi>
                    </p>
                    <p className="text-xs text-bosla-muted tabular-nums" dir="ltr">
                      {app.user?.phoneE164 || '—'}
                    </p>
                    {app.user?.email && (
                      <p className="text-xs text-bosla-muted break-all" dir="ltr">
                        {app.user.email}
                      </p>
                    )}
                  </div>
                  <Badge tone={statusBadgeTone(app.status)}>
                    {statusLabel(app.status, isEn)}
                  </Badge>
                </div>
                <p className="text-xs text-bosla-muted line-clamp-3">
                  <bdi>{app.professionalBio}</bdi>
                </p>
                <div className="flex items-center justify-between gap-2 text-[11px] text-bosla-muted">
                  <span className="tabular-nums">{formatDateTime(app.submittedAt)}</span>
                  <Button
                    type="button"
                    variant={app.status === 'PENDING' ? 'primary' : 'outline'}
                    size="sm"
                    onClick={() => openApplicationModal(app)}
                  >
                    {app.status === 'PENDING'
                      ? isEn
                        ? 'Review'
                        : 'مراجعة الطلب'
                      : isEn
                        ? 'Details'
                        : 'التفاصيل'}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {/* Application Detail & Decision Modal (Native <dialog> via NativeModal) */}
      <NativeModal
        open={Boolean(selectedApp)}
        onClose={closeApplicationModal}
        title={
          selectedApp
            ? isEn
              ? `Instructor Application — ${selectedApp.user?.fullName || ''}`
              : `طلب الانضمام كمدرب — ${selectedApp.user?.fullName || ''}`
            : ''
        }
      >
        {selectedApp && (
          <div className="flex flex-col max-h-[70dvh]" data-testid="instructor-app-detail-modal">
            <div className="flex-1 min-h-0 overflow-y-auto space-y-5 pe-1 pb-3">
              {conflictBanner && (
              <AlertBanner
                tone="warning"
                title={isEn ? 'Concurrent Review Conflict' : 'تم اتخاذ قرار مسبقًا'}
              >
                {conflictBanner}
              </AlertBanner>
            )}

            {/* Applicant & Application Meta */}
            <div className="rounded-xl border border-bosla-line bg-bosla-deep/60 p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={statusBadgeTone(selectedApp.status)}>
                    {statusLabel(selectedApp.status, isEn)}
                  </Badge>
                  {selectedApp.revisionCount > 1 && (
                    <Badge tone="neutral">
                      {isEn
                        ? `Submission #${formatNumber(selectedApp.revisionCount)}`
                        : `التقديم رقم #${formatNumber(selectedApp.revisionCount)}`}
                    </Badge>
                  )}
                </div>
                <span className="tabular-nums text-bosla-muted">
                  {isEn ? 'Submitted: ' : 'تاريخ التقديم: '}
                  {formatDateTime(selectedApp.submittedAt)}
                </span>
              </div>

              <div className="grid gap-2 sm:grid-cols-2 pt-1">
                <div>
                  <span className="text-bosla-muted">{isEn ? 'Full Name: ' : 'الاسم: '}</span>
                  <span className="font-bold text-bosla-ink">
                    <bdi>{selectedApp.user?.fullName || '—'}</bdi>
                  </span>
                </div>
                <div>
                  <span className="text-bosla-muted">{isEn ? 'Phone: ' : 'الهاتف: '}</span>
                  <span className="font-bold text-bosla-ink tabular-nums" dir="ltr">
                    {selectedApp.user?.phoneE164 || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-bosla-muted">{isEn ? 'Email: ' : 'البريد: '}</span>
                  <span className="font-bold text-bosla-ink break-all" dir="ltr">
                    {selectedApp.user?.email || (isEn ? 'Not provided' : 'غير مسجل')}
                  </span>
                </div>
                <div>
                  <span className="text-bosla-muted">
                    {isEn ? 'Account Created: ' : 'تاريخ إنشاء الحساب: '}
                  </span>
                  <span className="font-bold text-bosla-ink tabular-nums">
                    {selectedApp.user?.createdAt ? formatDate(selectedApp.user.createdAt) : '—'}
                  </span>
                </div>
              </div>

              {selectedApp.reviewedBy && (
                <div className="border-t border-bosla-line pt-2 flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <span className="text-bosla-muted">{isEn ? 'Reviewed by: ' : 'المراجع: '}</span>
                    <span className="font-bold text-bosla-ink">{selectedApp.reviewedBy.fullName}</span>
                  </span>
                  {selectedApp.reviewedAt && (
                    <span className="tabular-nums text-bosla-muted">
                      {formatDateTime(selectedApp.reviewedAt)}
                    </span>
                  )}
                </div>
              )}

              {selectedApp.status === 'REJECTED' && selectedApp.rejectionReason && (
                <div className="rounded-lg border border-bosla-danger/35 bg-bosla-danger/10 p-3 text-bosla-ink">
                  <p className="font-bold text-bosla-danger">
                    {isEn ? 'Recorded Rejection Reason:' : 'سبب الرفض المسجل:'}
                  </p>
                  <p className="mt-1 whitespace-pre-wrap">{selectedApp.rejectionReason}</p>
                </div>
              )}
            </div>

            {/* 4 Application Answers */}
            <div className="space-y-3">
              {[
                {
                  title: isEn
                    ? 'Professional Bio & Practical Background'
                    : 'النبذة المهنية والخبرات العملية',
                  value: selectedApp.professionalBio,
                },
                {
                  title: isEn
                    ? 'Academic & Scientific Qualifications'
                    : 'المؤهلات العلمية والأكاديمية',
                  value: selectedApp.academicQualifications,
                },
                {
                  title: isEn
                    ? 'Prior Training or Teaching Experience'
                    : 'الخبرة التدريبية أو التدريسية السابقة',
                  value: selectedApp.trainingExperience,
                },
                {
                  title: isEn
                    ? 'Field or Specialized Experience'
                    : 'الخبرات الميدانية أو التخصصية',
                  value: selectedApp.fieldExperience,
                },
              ].map((block) => (
                <div
                  key={block.title}
                  className="rounded-xl border border-bosla-line bg-bosla-surface p-3.5 space-y-1.5"
                >
                  <h3 className="text-xs font-extrabold text-bosla-tealText">{block.title}</h3>
                  <p className="text-sm text-bosla-ink whitespace-pre-wrap leading-relaxed">
                    <bdi>{block.value}</bdi>
                  </p>
                </div>
              ))}
            </div>

            {/* Decision History */}
            {Array.isArray(selectedApp.decisions) && selectedApp.decisions.length > 0 && (
              <div className="rounded-xl border border-bosla-line bg-bosla-deep/40 p-3.5 space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-bosla-ink">
                  <History className="h-3.5 w-3.5 text-bosla-tealText" />
                  {isEn ? 'Decision & Submission History' : 'سجل المراجعات والتقديمات'}
                </h3>
                <ul className="space-y-2 text-xs">
                  {selectedApp.decisions.map((d) => (
                    <li
                      key={d.id}
                      className="rounded-lg border border-bosla-line/80 bg-bosla-surface p-2.5 flex flex-wrap items-start justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <span className="font-bold text-bosla-ink">
                          {decisionActionLabel(d.action, isEn)}
                        </span>
                        {d.actor && (
                          <span className="text-bosla-muted ms-1.5">
                            — {d.actor.fullName}
                          </span>
                        )}
                        {d.reason && (
                          <p className="text-bosla-danger whitespace-pre-wrap">{d.reason}</p>
                        )}
                      </div>
                      <span className="tabular-nums text-bosla-muted">
                        {formatDateTime(d.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            </div>

            {/* Super Admin Decision Controls (only when PENDING — sticky outside scroll) */}
            {selectedApp.status === 'PENDING' && (
              <div className="shrink-0 border-t border-bosla-line pt-4 space-y-4 bg-bosla-surface">
                {rejectMode && (
                  <Field
                    label={isEn ? 'Rejection Reason (shown to applicant)' : 'سبب الرفض (سيظهر للمتقدم في الطلب والإشعار)'}
                    required
                    error={reasonError || undefined}
                  >
                    <textarea
                      ref={rejectTextareaRef}
                      rows={3}
                      value={rejectionReason}
                      data-testid="admin-reject-reason-textarea"
                      aria-invalid={Boolean(reasonError)}
                      maxLength={INSTRUCTOR_APPLICATION_FIELD_LIMITS.rejectionReasonMaxLength}
                      onChange={(e) => {
                        setRejectionReason(e.target.value);
                        if (reasonError) setReasonError(null);
                      }}
                      placeholder={
                        isEn
                          ? 'Briefly explain what credentials or details are needed...'
                          : 'اكتب سببًا واضحًا ومقتضبًا يساعد المتقدم على استيفاء المتطلبات...'
                      }
                      className={`${inputClassName} min-h-[84px] py-2`}
                    />
                  </Field>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  {rejectMode ? (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={submittingDecision}
                        onClick={() => {
                          setRejectMode(false);
                          setReasonError(null);
                        }}
                      >
                        {isEn ? 'Cancel Rejection' : 'إلغاء الرفض'}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        disabled={submittingDecision}
                        data-testid="admin-confirm-reject-instructor-app-btn"
                        onClick={() => void handleDecision('REJECTED')}
                      >
                        <XCircle className="h-4 w-4" />
                        {submittingDecision
                          ? isEn
                            ? 'Submitting...'
                            : 'جاري الحفظ...'
                          : isEn
                            ? 'Confirm Rejection'
                            : 'تأكيد الرفض'}
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={submittingDecision}
                        data-testid="admin-open-reject-mode-btn"
                        className="border-bosla-danger/50 text-bosla-danger hover:bg-bosla-danger/10"
                        onClick={() => {
                          setRejectMode(true);
                          setReasonError(null);
                        }}
                      >
                        <XCircle className="h-4 w-4" />
                        {isEn ? 'Reject with Reason' : 'رفض الطلب مع السبب'}
                      </Button>
                      <Button
                        type="button"
                        variant="success"
                        size="sm"
                        disabled={submittingDecision}
                        data-testid="admin-approve-instructor-app-btn"
                        onClick={() => void handleDecision('APPROVED')}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {submittingDecision
                          ? isEn
                            ? 'Approving...'
                            : 'جاري الاعتماد...'
                          : isEn
                            ? 'Approve & Grant Instructor Role'
                            : 'موافقة ومنح صلاحية المدرب'}
                      </Button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </NativeModal>
    </div>
  );
}

export function AdminInstructorApplicationsPanel(props: {
  onPendingCountChange?: (pendingCount: number) => void;
}) {
  return (
    <Suspense fallback={null}>
      <AdminInstructorApplicationsPanelInner {...props} />
    </Suspense>
  );
}
