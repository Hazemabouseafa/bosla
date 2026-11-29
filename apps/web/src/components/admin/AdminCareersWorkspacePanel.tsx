'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Archive,
  ArchiveRestore,
  Briefcase,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileCheck2,
  FolderOpen,
  Globe,
  Lock,
  MailWarning,
  Plus,
  Search,
  Settings2,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  JOB_APPLICATION_STATUSES,
  type JobApplicationStatusValue,
} from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  StatCard,
  inputClassName,
  selectClassName,
} from '@/components/ui/primitives';
import { AdminCareersApplicationModal } from './AdminCareersApplicationModal';
import { AdminCareersJobModal } from './AdminCareersJobModal';
import {
  APPLICATION_STATUS_META,
  formatFileSizeLabel,
  formatSalaryRangeText,
  getEmploymentTypeLabel,
  getWorkModeLabel,
} from './careers-ui-meta';

export function AdminCareersWorkspacePanel() {
  const { user, pushToast } = useAuth();
  const { isEn, formatNumber, formatDate, formatDateTime, pick } = useI18n();
  const searchParams = useSearchParams();

  const initialTab = searchParams.get('tab') === 'applications' ? 'applications' : 'jobs';
  const [activeTab, setActiveTab] = useState<'jobs' | 'applications'>(initialTab);
  const [jobs, setJobs] = useState<any[]>([]);
  const [applications, setApplications] = useState<any[]>([]);
  const [policy, setPolicy] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  // Filters for Applications tab
  const [q, setQ] = useState('');
  const [filterJobId, setFilterJobId] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [includeArchived, setIncludeArchived] = useState(true);

  // Modals & settings
  const [jobModalOpen, setJobModalOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<any | null>(null);
  const [selectedAppId, setSelectedAppId] = useState<string | null>(null);
  const [policyOpen, setPolicyOpen] = useState(false);
  const [policyEmail, setPolicyEmail] = useState('');
  const [policyRetentionDays, setPolicyRetentionDays] = useState('180');
  const [policyMaxMb, setPolicyMaxMb] = useState('5');
  const [savingPolicy, setSavingPolicy] = useState(false);

  const permSet = new Set(user?.permissions || []);
  const isAdminMaster = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const canManageJobs = isAdminMaster || permSet.has('careers.manage');
  const canManageApps = isAdminMaster || permSet.has('careers.applications.manage');

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'applications' && canManageApps) setActiveTab('applications');
    else if (t === 'jobs' && canManageJobs) setActiveTab('jobs');
  }, [canManageApps, canManageJobs, searchParams]);

  const loadJobsAndPolicy = useCallback(async () => {
    const tasks: Promise<any>[] = [];
    if (canManageJobs) {
      tasks.push(apiFetch<any[]>('/admin/careers').catch(() => []));
      tasks.push(apiFetch<any>('/admin/careers/policy').catch(() => null));
    } else {
      tasks.push(Promise.resolve([]));
      tasks.push(Promise.resolve(null));
    }
    const [jRes, pRes] = await Promise.all(tasks);
    setJobs(Array.isArray(jRes) ? jRes : []);
    if (pRes) {
      setPolicy(pRes);
      setPolicyEmail(pRes.adminNotificationEmail || '');
      setPolicyRetentionDays(String(pRes.retentionDays ?? 180));
      setPolicyMaxMb(String(pRes.maxCvSizeMb ?? 5));
    }
  }, [canManageJobs]);

  const loadApplications = useCallback(async () => {
    if (!canManageApps) {
      setApplications([]);
      return;
    }
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (filterJobId) params.set('jobId', filterJobId);
    if (filterStatus) params.set('status', filterStatus);
    if (fromDate) params.set('fromDate', fromDate);
    if (toDate) params.set('toDate', toDate);
    params.set('includeArchived', includeArchived ? 'true' : 'false');

    const res = await apiFetch<any[]>(`/admin/careers/applications?${params.toString()}`).catch(
      () => [],
    );
    setApplications(Array.isArray(res) ? res : []);
  }, [canManageApps, filterJobId, filterStatus, fromDate, includeArchived, q, toDate]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.all([loadJobsAndPolicy(), loadApplications()]);
    } finally {
      setLoading(false);
    }
  }, [loadApplications, loadJobsAndPolicy]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleFilterSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void loadApplications();
  };

  const handleToggleLocalePublish = async (job: any, loc: 'ar' | 'en') => {
    const nextVal = loc === 'ar' ? !job.arPublished : !job.enPublished;
    try {
      await apiFetch(`/admin/careers/${job.id}/publish-locale`, {
        method: 'PATCH',
        body: JSON.stringify({ locale: loc, published: nextVal }),
      });
      pushToast(
        isEn
          ? `${loc.toUpperCase()} version ${nextVal ? 'published' : 'set to draft'}`
          : `${nextVal ? 'تم نشر' : 'تم تحويل'} النسخة ${loc === 'ar' ? 'العربية' : 'الإنجليزية'} ${nextVal ? 'للزوار' : 'إلى مسودة'}`,
        'success',
      );
      await loadJobsAndPolicy();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to update publication state' : 'تعذر تحديث حالة النشر'),
        'error',
      );
    }
  };

  const handleToggleOperationalState = async (
    job: any,
    patch: { isClosed?: boolean; isArchived?: boolean },
  ) => {
    try {
      await apiFetch(`/admin/careers/${job.id}/state`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      pushToast(
        isEn ? 'Vacancy operational status updated' : 'تم تحديث الحالة التشغيلية للوظيفة',
        'success',
      );
      await loadAll();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to update vacancy state' : 'تعذر تحديث حالة الوظيفة'),
        'error',
      );
    }
  };

  const handleDeleteJob = async (job: any) => {
    try {
      await apiFetch(`/admin/careers/${job.id}`, { method: 'DELETE' });
      pushToast(isEn ? 'Vacancy deleted' : 'تم حذف الوظيفة بنجاح', 'info');
      await loadAll();
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn ? 'Cannot delete vacancy with linked applications' : 'تعذر حذف الوظيفة لوجود طلبات مرتبطة بها'),
        'error',
      );
    }
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      const updated = await apiFetch<any>('/admin/careers/policy', {
        method: 'PUT',
        body: JSON.stringify({
          adminNotificationEmail: policyEmail.trim(),
          retentionDays: Number(policyRetentionDays || 180),
          maxCvSizeMb: Number(policyMaxMb || 5),
        }),
      });
      setPolicy(updated);
      pushToast(
        isEn ? 'Recruitment policy saved' : 'تم حفظ سياسة التوظيف والتنبيهات البريدية',
        'success',
      );
      setPolicyOpen(false);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to update policy' : 'تعذر حفظ السياسة'),
        'error',
      );
    } finally {
      setSavingPolicy(false);
    }
  };

  const activeOpenJobsCount = jobs.filter(
    (j) => !j.isArchived && !j.isClosed && (j.arPublished || j.enPublished),
  ).length;
  const totalAppsCount = jobs.reduce((acc, j) => acc + Number(j.applicationsCount || 0), 0) || applications.length;
  const newAppsCount = applications.filter((a) => a.status === 'NEW').length;

  return (
    <div className="space-y-6" data-testid="admin-careers-workspace">
      {/* KPI Summary Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label={isEn ? 'Total Vacancies' : 'إجمالي الوظائف'}
          value={formatNumber(jobs.length)}
          icon={<Briefcase className="h-5 w-5" />}
        />
        <StatCard
          label={isEn ? 'Active Open Roles' : 'الوظائف المفتوحة حاليًا'}
          value={formatNumber(activeOpenJobsCount)}
          icon={<Globe className="h-5 w-5" />}
        />
        <StatCard
          label={isEn ? 'Total Applications' : 'إجمالي طلبات التوظيف'}
          value={formatNumber(totalAppsCount)}
          icon={<Users className="h-5 w-5" />}
        />
        <StatCard
          label={isEn ? 'New Unreviewed' : 'طلبات جديدة'}
          value={formatNumber(newAppsCount)}
          icon={<FileCheck2 className="h-5 w-5" />}
        />
      </div>

      {/* Operational Mail Readiness Warning if SMTP or Admin Email missing */}
      {policy && policy.missingOperationalSettings?.length > 0 && (
        <AlertBanner
          tone="warning"
          title={
            isEn
              ? 'Email Dispatch Readiness Notice'
              : 'تنبيه جاهزية الإشعارات البريدية للتوظيف'
          }
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="flex items-center gap-1.5">
              <MailWarning className="h-4 w-4 shrink-0" />
              {!policy.smtpEnabled
                ? isEn
                  ? 'Outbound SMTP is currently disabled or incomplete. Applications are still saved reliably in PostgreSQL and Admin Inbox, while confirmation emails wait until SMTP is configured in Settings.'
                  : 'خدمة SMTP غير مفعّلة حاليًا؛ ستُحفظ كل الطلبات بأمان مع الإشعار الداخلي، وتعمل رسائل التأكيد البريدية فور تفعيل SMTP من الإعدادات.'
                : isEn
                  ? 'No dedicated admin notification email is set; please configure one in Recruitment Policy below.'
                  : 'لم يُحدد بريد إداري لاستقبال تنبيهات التوظيف — يمكنك تحديده من سياسة التوظيف أدناه.'}
            </p>
            <div className="flex items-center gap-2">
              <Link href="/admin/settings">
                <Button size="sm" variant="outline">
                  {isEn ? 'SMTP Settings' : 'إعدادات البريد SMTP'}
                </Button>
              </Link>
              <Button size="sm" variant="outline" onClick={() => setPolicyOpen((v) => !v)}>
                {isEn ? 'Configure Notification Email' : 'تحديد بريد الإشعارات'}
              </Button>
            </div>
          </div>
        </AlertBanner>
      )}

      {/* Primary Two-Tab Navigation ("الوظائف" و "طلبات التوظيف") + Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bosla-line pb-3">
        <div role="tablist" aria-label={isEn ? 'Careers Management Sections' : 'أقسام إدارة التوظيف'} className="flex flex-wrap items-center gap-2">
          {canManageJobs && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'jobs'}
              data-testid="careers-tab-jobs"
              onClick={() => setActiveTab('jobs')}
              className={`min-h-[40px] rounded-xl px-4 py-2 text-sm font-bold transition-colors cursor-pointer ${
                activeTab === 'jobs'
                  ? 'bg-bosla-primary text-bosla-ctaInk shadow-sm'
                  : 'border border-bosla-line bg-bosla-surface text-bosla-ink hover:bg-bosla-surfaceHover'
              }`}
            >
              {isEn ? `Vacancies (${formatNumber(jobs.length)})` : `الوظائف (${formatNumber(jobs.length)})`}
            </button>
          )}
          {canManageApps && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'applications'}
              data-testid="careers-tab-applications"
              onClick={() => setActiveTab('applications')}
              className={`min-h-[40px] rounded-xl px-4 py-2 text-sm font-bold transition-colors cursor-pointer ${
                activeTab === 'applications'
                  ? 'bg-bosla-primary text-bosla-ctaInk shadow-sm'
                  : 'border border-bosla-line bg-bosla-surface text-bosla-ink hover:bg-bosla-surfaceHover'
              }`}
            >
              {isEn
                ? `Job Applications (${formatNumber(applications.length)})`
                : `طلبات التوظيف (${formatNumber(applications.length)})`}
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/careers" target="_blank">
            <Button type="button" size="sm" variant="outline">
              <ExternalLink className="h-4 w-4" />
              {isEn ? 'View Public /careers' : 'عرض صفحة الوظائف العامة'}
            </Button>
          </Link>
          {canManageJobs && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="careers-policy-toggle-btn"
              onClick={() => setPolicyOpen((v) => !v)}
            >
              <Settings2 className="h-4 w-4" />
              {isEn ? 'Retention & Mail Policy' : 'سياسة الاحتفاظ والإشعارات'}
            </Button>
          )}
          {canManageJobs && (
            <Button
              type="button"
              size="sm"
              variant="primary"
              data-testid="careers-new-job-btn"
              onClick={() => {
                setEditingJob(null);
                setJobModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              {isEn ? 'New Vacancy' : 'إضافة وظيفة جديدة'}
            </Button>
          )}
        </div>
      </div>

      {/* Collapsible Retention & Notification Email Policy */}
      {policyOpen && canManageJobs && (
        <Card className="p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-extrabold text-bosla-ink">
                {isEn
                  ? 'Recruitment Notification & Data Retention Policy'
                  : 'سياسة بريد الإشعارات والاحتفاظ بطلبات التوظيف'}
              </h3>
              <p className="text-xs text-bosla-muted mt-0.5">
                {isEn
                  ? 'Configured retention period documents compliance targets; existing applications are never auto-deleted silently.'
                  : 'تُستخدم مدة الاحتفاظ للتوثيق الإداري ولا يُنفَّذ حذف تلقائي لأي طلبات سابقة بدون إجراء يدوي صريح.'}
              </p>
            </div>
          </div>
          <form onSubmit={handleSavePolicy} className="grid gap-3 sm:grid-cols-4 items-end">
            <div className="sm:col-span-2">
              <Field
                id="policy-admin-email"
                label={isEn ? 'Admin Alert Recipient Email' : 'البريد الإداري لإشعارات التوظيف'}
              >
                <input
                  id="policy-admin-email"
                  type="email"
                  dir="ltr"
                  data-testid="careers-policy-email-input"
                  value={policyEmail}
                  onChange={(e) => setPolicyEmail(e.target.value)}
                  placeholder="hr@boslaagri.com"
                  className={inputClassName}
                />
              </Field>
            </div>
            <Field id="policy-retention" label={isEn ? 'Retention (Days)' : 'مدة الاحتفاظ (أيام)'}>
              <input
                id="policy-retention"
                type="number"
                min={30}
                max={3650}
                dir="ltr"
                value={policyRetentionDays}
                onChange={(e) => setPolicyRetentionDays(e.target.value)}
                className={inputClassName}
              />
            </Field>
            <Field id="policy-cv-mb" label={isEn ? 'Max CV Size (MB)' : 'أقصى حجم للسيرة (MB)'}>
              <input
                id="policy-cv-mb"
                type="number"
                min={1}
                max={10}
                dir="ltr"
                value={policyMaxMb}
                onChange={(e) => setPolicyMaxMb(e.target.value)}
                className={inputClassName}
              />
            </Field>
            <div className="sm:col-span-4 flex justify-end gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setPolicyOpen(false)}>
                {isEn ? 'Close' : 'إغلاق'}
              </Button>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                data-testid="careers-policy-save-btn"
                disabled={savingPolicy}
              >
                {savingPolicy ? (isEn ? 'Saving...' : 'جاري الحفظ...') : isEn ? 'Save Policy' : 'حفظ السياسة'}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* TAB 1: VACANCIES LIST */}
      {activeTab === 'jobs' && canManageJobs && (
        <div className="space-y-4">
          {loading && jobs.length === 0 ? (
            <p className="text-sm text-bosla-muted">{isEn ? 'Loading vacancies...' : 'جاري تحميل الوظائف...'}</p>
          ) : jobs.length === 0 ? (
            <EmptyState
              title={isEn ? 'No career vacancies created yet' : 'لا توجد وظائف مضافة بعد'}
              description={
                isEn
                  ? 'Create a bilingual draft vacancy, preview both Arabic and English views, and publish each language independently when ready.'
                  : 'ابدأ بإضافة وظيفة جديدة كمسودة، وعاين النسختين العربية والإنجليزية ثم انشر كل لغة على حدة عند جاهزيتها.'
              }
              icon={<Briefcase className="h-6 w-6" />}
              action={
                <Button
                  type="button"
                  variant="primary"
                  onClick={() => {
                    setEditingJob(null);
                    setJobModalOpen(true);
                  }}
                >
                  <Plus className="h-4 w-4" />
                  {isEn ? 'Create First Vacancy' : 'إنشاء أول وظيفة'}
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {jobs.map((job) => {
                const salaryLabel = job.salaryVisible
                  ? formatSalaryRangeText({
                      salaryMin: job.salaryMin,
                      salaryMax: job.salaryMax,
                      salaryCurrency: job.salaryCurrency,
                      isEn,
                      formatNumber,
                    })
                  : null;
                const deadlinePassed = Boolean(
                  job.applicationDeadline && new Date(job.applicationDeadline) <= new Date(),
                );
                return (
                  <Card
                    key={job.id}
                    data-testid={`admin-job-card-${job.id}`}
                    className="p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-extrabold text-bosla-ink">
                            <bdi>{pick(job, 'title').text || job.titleAr}</bdi>
                          </h3>
                          <Badge tone={job.arPublished ? 'success' : 'neutral'}>
                            {job.arPublished
                              ? isEn
                                ? 'AR: Published'
                                : 'العربية: منشورة'
                              : isEn
                                ? 'AR: Draft'
                                : 'العربية: مسودة'}
                          </Badge>
                          <Badge tone={job.enPublished ? 'success' : 'neutral'}>
                            {job.enPublished
                              ? isEn
                                ? 'EN: Published'
                                : 'EN: منشورة'
                              : isEn
                                ? 'EN: Draft'
                                : 'EN: مسودة'}
                          </Badge>
                          {job.isArchived ? (
                            <Badge tone="warning">{isEn ? 'Archived' : 'مؤرشفة'}</Badge>
                          ) : job.isClosed || deadlinePassed ? (
                            <Badge tone="danger">{isEn ? 'Closed' : 'مغلقة للتقديم'}</Badge>
                          ) : (
                            <Badge tone="info">{isEn ? 'Accepting Applications' : 'التقديم مفتوح'}</Badge>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3 text-xs text-bosla-muted">
                          <span>{getWorkModeLabel(job.workMode, isEn)}</span>
                          <span>• {getEmploymentTypeLabel(job.employmentTypeCode, isEn)}</span>
                          {(job.departmentAr || job.departmentEn) && (
                            <span>• {pick(job, 'department').text || job.departmentAr}</span>
                          )}
                          {(job.locationAr || job.locationEn) && (
                            <span>• {pick(job, 'location').text || job.locationAr}</span>
                          )}
                          {salaryLabel && <span>• {salaryLabel}</span>}
                          {!job.salaryVisible && (job.salaryMin != null || job.salaryMax != null) && (
                            <span>• {isEn ? 'Salary Hidden' : 'الراتب مخفي'}</span>
                          )}
                          {job.applicationDeadline && (
                            <span>
                              • {isEn ? 'Deadline:' : 'انتهاء التقديم:'} {formatDateTime(job.applicationDeadline)}
                            </span>
                          )}
                        </div>

                        <p className="text-xs text-bosla-muted line-clamp-2">
                          {pick(job, 'summary').text || job.summaryAr}
                        </p>
                      </div>

                      <div className="flex flex-col items-end gap-2 shrink-0">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid={`admin-job-apps-count-${job.id}`}
                          onClick={() => {
                            setFilterJobId(job.id);
                            setActiveTab('applications');
                          }}
                        >
                          <FolderOpen className="h-4 w-4 text-bosla-tealText" />
                          {isEn
                            ? `Applications: ${formatNumber(job.applicationsCount ?? 0)}`
                            : `الطلبات: ${formatNumber(job.applicationsCount ?? 0)}`}
                        </Button>
                        {(job.arPublished || job.enPublished) && !job.isArchived && (
                          <Link
                            href={`/careers/${job.slug}`}
                            target="_blank"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-bosla-primary hover:underline"
                          >
                            <span dir="ltr">/careers/{job.slug}</span>
                            <ExternalLink className="h-3 w-3" />
                          </Link>
                        )}
                      </div>
                    </div>

                    {/* Independent Per-Language Publish + Operational State Controls */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-bosla-line pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant={job.arPublished ? 'success' : 'outline'}
                          data-testid={`admin-job-pub-ar-${job.id}`}
                          onClick={() => void handleToggleLocalePublish(job, 'ar')}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          {job.arPublished
                            ? isEn
                              ? 'Unpublish AR'
                              : 'إيقاف نشر العربية'
                            : isEn
                              ? 'Publish AR'
                              : 'نشر العربية'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={job.enPublished ? 'success' : 'outline'}
                          data-testid={`admin-job-pub-en-${job.id}`}
                          onClick={() => void handleToggleLocalePublish(job, 'en')}
                        >
                          <Globe className="h-3.5 w-3.5" />
                          {job.enPublished
                            ? isEn
                              ? 'Unpublish EN'
                              : 'إيقاف نشر EN'
                            : isEn
                              ? 'Publish EN'
                              : 'نشر الإنجليزية'}
                        </Button>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid={`admin-job-edit-${job.id}`}
                          onClick={() => {
                            setEditingJob(job);
                            setJobModalOpen(true);
                          }}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          {isEn ? 'Edit / Preview' : 'تعديل / معاينة'}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={job.isClosed ? 'primary' : 'gold'}
                          data-testid={`admin-job-close-toggle-${job.id}`}
                          onClick={() =>
                            void handleToggleOperationalState(job, { isClosed: !job.isClosed })
                          }
                        >
                          {job.isClosed ? (
                            <>
                              <Unlock className="h-3.5 w-3.5" />
                              {isEn ? 'Reopen Applications' : 'إعادة فتح التقديم'}
                            </>
                          ) : (
                            <>
                              <Lock className="h-3.5 w-3.5" />
                              {isEn ? 'Close Applications' : 'إغلاق التقديم'}
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          data-testid={`admin-job-archive-toggle-${job.id}`}
                          onClick={() =>
                            void handleToggleOperationalState(job, { isArchived: !job.isArchived })
                          }
                        >
                          {job.isArchived ? (
                            <>
                              <ArchiveRestore className="h-3.5 w-3.5" />
                              {isEn ? 'Unarchive' : 'إلغاء الأرشفة'}
                            </>
                          ) : (
                            <>
                              <Archive className="h-3.5 w-3.5" />
                              {isEn ? 'Archive' : 'أرشفة'}
                            </>
                          )}
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="danger"
                          data-testid={`admin-job-delete-${job.id}`}
                          disabled={(job.applicationsCount ?? 0) > 0}
                          title={
                            (job.applicationsCount ?? 0) > 0
                              ? isEn
                                ? 'Cannot delete a vacancy with submitted applications — archive it instead'
                                : 'لا يمكن حذف وظيفة تحتوي على طلبات متقدمين — استخدم الأرشفة للحفاظ على الطلبات'
                              : undefined
                          }
                          onClick={() => void handleDeleteJob(job)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          {isEn ? 'Delete' : 'حذف'}
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: JOB APPLICATIONS */}
      {activeTab === 'applications' && canManageApps && (
        <div className="space-y-4">
          <Card className="p-4">
            <search>
              <form
                onSubmit={handleFilterSubmit}
                aria-label={isEn ? 'Filter Job Applications' : 'بحث وفلترة طلبات التوظيف'}
                className="grid gap-3 md:grid-cols-6 items-end"
              >
                <div className="md:col-span-2">
                  <Field id="apps-q" label={isEn ? 'Search (Name, Email, Ref)' : 'بحث (الاسم / البريد / المرجع)'}>
                    <input
                      id="apps-q"
                      type="search"
                      data-testid="apps-filter-search"
                      value={q}
                      onChange={(e) => setQ(e.target.value)}
                      placeholder="JOB-... / @..."
                      className={inputClassName}
                    />
                  </Field>
                </div>
                <Field id="apps-job" label={isEn ? 'Vacancy' : 'الوظيفة'}>
                  <select
                    id="apps-job"
                    data-testid="apps-filter-job"
                    value={filterJobId}
                    onChange={(e) => setFilterJobId(e.target.value)}
                    className={selectClassName}
                  >
                    <option value="">{isEn ? 'All Vacancies' : 'كل الوظائف'}</option>
                    {jobs.map((j) => (
                      <option key={j.id} value={j.id}>
                        {(pick(j, 'title').text || j.titleAr) +
                          (j.isArchived ? (isEn ? ' [Archived]' : ' [مؤرشفة]') : '')}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field id="apps-status" label={isEn ? 'Status' : 'الحالة'}>
                  <select
                    id="apps-status"
                    data-testid="apps-filter-status"
                    value={filterStatus}
                    onChange={(e) => setFilterStatus(e.target.value)}
                    className={selectClassName}
                  >
                    <option value="">{isEn ? 'All Statuses' : 'كل الحالات'}</option>
                    {JOB_APPLICATION_STATUSES.map((st) => {
                      const m = APPLICATION_STATUS_META[st];
                      return (
                        <option key={st} value={st}>
                          {isEn ? m.labelEn : m.labelAr}
                        </option>
                      );
                    })}
                  </select>
                </Field>
                <Field id="apps-from" label={isEn ? 'From Date' : 'من تاريخ'}>
                  <input
                    id="apps-from"
                    type="date"
                    dir="ltr"
                    value={fromDate}
                    onChange={(e) => setFromDate(e.target.value)}
                    className={inputClassName}
                  />
                </Field>
                <Field id="apps-to" label={isEn ? 'To Date' : 'إلى تاريخ'}>
                  <input
                    id="apps-to"
                    type="date"
                    dir="ltr"
                    value={toDate}
                    onChange={(e) => setToDate(e.target.value)}
                    className={inputClassName}
                  />
                </Field>

                <div className="md:col-span-6 flex flex-wrap items-center justify-between gap-2 pt-1">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-bosla-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeArchived}
                      onChange={(e) => setIncludeArchived(e.target.checked)}
                      className="h-4 w-4 accent-[#5E22DC]"
                    />
                    {isEn ? 'Include applications from archived jobs' : 'تضمين طلبات الوظائف المؤرشفة'}
                  </label>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setQ('');
                        setFilterJobId('');
                        setFilterStatus('');
                        setFromDate('');
                        setToDate('');
                        setIncludeArchived(true);
                      }}
                    >
                      {isEn ? 'Reset' : 'إعادة تعيين'}
                    </Button>
                    <Button type="submit" size="sm" variant="primary" data-testid="apps-filter-submit">
                      <Search className="h-4 w-4" />
                      {isEn ? 'Search & Filter' : 'تطبيق الفلتر'}
                    </Button>
                  </div>
                </div>
              </form>
            </search>
          </Card>

          {applications.length === 0 ? (
            <EmptyState
              title={isEn ? 'No matching job applications' : 'لا توجد طلبات توظيف مطابقة'}
              description={
                isEn
                  ? 'Applications submitted via public job detail pages will appear here automatically with their private CV attachments.'
                  : 'ستظهر طلبات المتقدمين المرسلة عبر صفحات الوظائف هنا تلقائيًا مع ملفات السير الذاتية الخاصة.'
              }
              icon={<Users className="h-6 w-6" />}
            />
          ) : (
            <Card className="p-0 overflow-hidden">
              <div
                tabIndex={0}
                role="region"
                aria-labelledby="careers-apps-table-caption"
                className="overflow-x-auto"
              >
                <table className="w-full text-sm border-collapse">
                  <caption id="careers-apps-table-caption" className="visually-hidden">
                    {isEn ? 'Job Applications Table' : 'جدول طلبات التوظيف المستلمة'}
                  </caption>
                  <thead className="border-b border-bosla-line bg-bosla-deep text-xs text-bosla-muted">
                    <tr>
                      <th scope="col" className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Reference' : 'الرقم المرجعي'}
                      </th>
                      <th scope="col" className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Applicant' : 'المتقدم'}
                      </th>
                      <th scope="col" className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Vacancy' : 'الوظيفة'}
                      </th>
                      <th scope="col" className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Locale' : 'اللغة'}
                      </th>
                      <th scope="col" className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Status' : 'الحالة'}
                      </th>
                      <th scope="col" className="px-4 py-3 text-start font-bold">
                        {isEn ? 'Submitted' : 'التاريخ'}
                      </th>
                      <th scope="col" className="px-4 py-3 text-end font-bold">
                        {isEn ? 'Actions' : 'الإجراءات'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-bosla-line">
                    {applications.map((app) => {
                      const meta =
                        APPLICATION_STATUS_META[app.status as JobApplicationStatusValue] ||
                        APPLICATION_STATUS_META.NEW;
                      return (
                        <tr
                          key={app.id}
                          data-testid={`admin-app-row-${app.id}`}
                          className="hover:bg-bosla-deep/35 transition-colors"
                        >
                          <td className="px-4 py-3 whitespace-nowrap font-mono text-xs font-bold text-bosla-ink">
                            {app.referenceCode}
                          </td>
                          <td className="px-4 py-3">
                            <p className="font-bold text-bosla-ink">{app.applicantName}</p>
                            <p className="text-xs text-bosla-muted" dir="ltr">
                              {app.applicantEmail}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-xs">
                            <p className="font-semibold text-bosla-ink">
                              {pick(app.job, 'title').text || app.job?.titleAr}
                            </p>
                            {app.job?.isArchived && (
                              <Badge tone="neutral" className="mt-1">
                                {isEn ? 'Archived' : 'مؤرشفة'}
                              </Badge>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge tone="neutral">
                              {String(app.submissionLocale || 'ar').toUpperCase()}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <Badge tone={meta.tone}>{isEn ? meta.labelEn : meta.labelAr}</Badge>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-xs text-bosla-muted">
                            <p>{formatDate(app.createdAt)}</p>
                            <p className="text-[11px]">
                              {formatFileSizeLabel(app.cvSizeBytes, isEn)}
                            </p>
                          </td>
                          <td className="px-4 py-3 text-end whitespace-nowrap">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              data-testid={`admin-open-app-${app.id}`}
                              onClick={() => setSelectedAppId(app.id)}
                            >
                              {isEn ? 'Inspect / CV' : 'مراجعة الطلب'}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
      )}

      <AdminCareersJobModal
        open={jobModalOpen}
        job={editingJob}
        onClose={() => {
          setJobModalOpen(false);
          setEditingJob(null);
        }}
        onSaved={loadAll}
      />

      <AdminCareersApplicationModal
        applicationId={selectedAppId}
        open={Boolean(selectedAppId)}
        onClose={() => setSelectedAppId(null)}
        onChanged={loadAll}
      />
    </div>
  );
}
