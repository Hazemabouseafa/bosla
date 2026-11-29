'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Award,
  Building2,
  FileText,
  GraduationCap,
  LayoutDashboard,
  UserPlus,
  Users,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import { DashboardShell, type DashboardNavItem } from '@/components/layout/DashboardShell';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { BentoKpiCard } from '@/components/dashboard/DashboardWidgets';
import { AlertBanner, Badge, Button, Card, Field, inputClassName } from '@/components/ui/primitives';

export default function OrganizationPortalPage() {
  const { user, isLoading: loading, pushToast } = useAuth();
  const { isEn, t, pick, formatNumber, formatDate, formatApiError } = useI18n();
  useI18nScopes(['dashboard']);

  const [orgs, setOrgs] = useState<any[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string>('');
  const [dashboard, setDashboard] = useState<any>(null);
  const [courses, setCourses] = useState<any[]>([]);
  const [tab, setTab] = useState<'overview' | 'members' | 'cohorts' | 'contracts'>('overview');
  const [bulkCourseId, setBulkCourseId] = useState('');
  const [bulkCohortId, setBulkCohortId] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [newMemberUserId, setNewMemberUserId] = useState('');
  const [newMemberDept, setNewMemberDept] = useState('');
  const [busy, setBusy] = useState(false);

  const loadOrgs = useCallback(async () => {
    if (!user) return;
    try {
      const [orgList, cat] = await Promise.all([
        apiFetch<any[]>('/organizations'),
        apiFetch<any>('/catalog/courses?limit=30'),
      ]);
      const list = Array.isArray(orgList) ? orgList : [];
      setOrgs(list);
      if (list.length > 0 && !selectedOrgId) {
        setSelectedOrgId(list[0].id);
      }
      setCourses(Array.isArray(cat?.items) ? cat.items : Array.isArray(cat) ? cat : []);
    } catch {
      setOrgs([]);
    }
  }, [user, selectedOrgId]);

  const loadDashboard = useCallback(
    async (orgId: string) => {
      if (!orgId) return;
      try {
        const res = await apiFetch<any>(`/organizations/${encodeURIComponent(orgId)}/dashboard`);
        setDashboard(res);
      } catch (err: any) {
        pushToast(
          formatApiError(
            err,
            isEn ? 'Unable to load organization dashboard' : 'تعذر تحميل لوحة المؤسسة',
          ),
          'error',
        );
      }
    },
    [pushToast, isEn, formatApiError],
  );

  useEffect(() => {
    if (!loading && user) void loadOrgs();
  }, [loading, user, loadOrgs]);

  useEffect(() => {
    if (selectedOrgId) void loadDashboard(selectedOrgId);
  }, [selectedOrgId, loadDashboard]);

  const handleBulkEnroll = async () => {
    if (!selectedOrgId || !bulkCourseId || selectedMemberIds.length === 0) return;
    setBusy(true);
    try {
      const res = await apiFetch<any>(
        `/organizations/${encodeURIComponent(selectedOrgId)}/bulk-enroll`,
        {
          method: 'POST',
          body: JSON.stringify({
            courseId: bulkCourseId,
            cohortId: bulkCohortId || null,
            userIds: selectedMemberIds,
          }),
        },
      );
      pushToast(
        isEn
          ? `Successfully enrolled ${formatNumber(res.enrolledCount)} learners`
          : `تم تسجيل ${formatNumber(res.enrolledCount)} متدرباً بنجاح`,
        'success',
      );
      setSelectedMemberIds([]);
      await loadDashboard(selectedOrgId);
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to bulk enroll learners' : 'تعذر التسجيل الجماعي'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleAssignMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrgId || !newMemberUserId.trim()) return;
    setBusy(true);
    try {
      await apiFetch(`/organizations/${encodeURIComponent(selectedOrgId)}/members`, {
        method: 'POST',
        body: JSON.stringify({
          identifier: newMemberUserId.trim(),
          orgRole: 'LEARNER',
          departmentAr: newMemberDept.trim() || null,
        }),
      });
      pushToast(
        isEn
          ? 'Learner added to organization seats and contract courses enabled'
          : 'تمت إضافة المتدرب إلى مقاعد المؤسسة وتفعيل كورسات التعاقد',
        'success',
      );
      setNewMemberUserId('');
      setNewMemberDept('');
      await loadDashboard(selectedOrgId);
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to add member' : 'تعذر إضافة العضو'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeMember = async (targetUserId: string) => {
    if (!selectedOrgId) return;
    setBusy(true);
    try {
      await apiFetch(
        `/organizations/${encodeURIComponent(selectedOrgId)}/members/${encodeURIComponent(targetUserId)}`,
        { method: 'DELETE' },
      );
      pushToast(
        isEn
          ? 'Organization seat revoked while preserving personal purchases'
          : 'تم سحب المقعد المؤسسي وإخلاء المقعد مع الحفاظ على المشتريات الشخصية للمتدرب',
        'info',
      );
      setSelectedMemberIds((prev) => prev.filter((id) => id !== targetUserId));
      await loadDashboard(selectedOrgId);
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to revoke seat' : 'تعذر سحب المقعد'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  if (!loading && (!user || orgs.length === 0)) {
    return (
      <PublicPageLayout>
        <section className="mx-auto max-w-xl px-4 py-16">
          <Card className="p-8 text-center space-y-4">
            <Building2 className="mx-auto h-10 w-10 text-[#8CA2FF]" />
            <h1 className="text-2xl font-extrabold text-[#EEF0FF]">
              {isEn ? 'Corporate & Enterprise Portal (B2B)' : 'بوابة الشركات والمؤسسات (B2B)'}
            </h1>
            <p className="text-sm text-[#A9B1E0]">
              {!user
                ? isEn
                  ? 'Sign in as an organization administrator to manage seats, cohorts, and training impact reports.'
                  : 'سجّل دخولك بحساب مسؤول المؤسسة لمتابعة المقاعد والدفعات وتقارير أثر التدريب.'
                : isEn
                  ? 'Your account is not linked to an active organization admin role. Contact BOSLA to activate your portal.'
                  : 'حسابك غير مرتبط حالياً بدور مسؤول مؤسسة نشطة. تواصل مع إدارة بوصلة لتفعيل بوابة جهتك.'}
            </p>
            <div className="flex justify-center gap-3">
              {!user ? (
                <Link href="/login">
                  <Button variant="primary">{isEn ? 'Sign In' : 'تسجيل الدخول'}</Button>
                </Link>
              ) : (
                <Link href="/contact">
                  <Button variant="primary">
                    {isEn ? 'Request Corporate Plan' : 'طلب اشتراك مؤسسي'}
                  </Button>
                </Link>
              )}
            </div>
          </Card>
        </section>
      </PublicPageLayout>
    );
  }

  const groupOrg = isEn ? 'Organization Management' : 'إدارة المؤسسة';
  const groupTraining = isEn ? 'Training & Contracts' : 'التدريب والعقود';

  const navItems: DashboardNavItem[] = [
    {
      id: 'overview',
      label: isEn ? 'Impact & Seats Report' : 'تقرير الأثر والمقاعد',
      group: groupOrg,
      icon: <LayoutDashboard className="h-4 w-4" />,
      active: tab === 'overview',
      onClick: () => setTab('overview'),
    },
    {
      id: 'members',
      label: isEn ? 'Learners & Bulk Enroll' : 'المتدربون والتسجيل الجماعي',
      group: groupOrg,
      icon: <Users className="h-4 w-4" />,
      active: tab === 'members',
      onClick: () => setTab('members'),
      badge: dashboard?.organization?.members?.length,
    },
    {
      id: 'cohorts',
      label: isEn ? 'Training Cohorts' : 'الدفعات التدريبية',
      group: groupTraining,
      icon: <GraduationCap className="h-4 w-4" />,
      active: tab === 'cohorts',
      onClick: () => setTab('cohorts'),
      badge: dashboard?.organization?.cohorts?.length,
    },
    {
      id: 'contracts',
      label: isEn ? 'Contracts & Quotations' : 'العقود وعروض الأسعار',
      group: groupTraining,
      icon: <FileText className="h-4 w-4" />,
      active: tab === 'contracts',
      onClick: () => setTab('contracts'),
      badge: dashboard?.organization?.contracts?.length,
    },
  ];

  const impact = dashboard?.impactReport || {};
  const org = dashboard?.organization;
  const currencyLabel = isEn ? 'EGP' : 'ج.م';

  return (
    <DashboardShell
      portalBadge={t('org.portalBadge')}
      portalTitle={org?.nameAr ? pick(org, 'name').text || org.nameAr : t('org.title')}
      portalSubtitle={
        isEn
          ? 'Manage corporate seats, bulk enrollment, cohorts, and team progress'
          : 'إدارة المقاعد والتدريب الجماعي ومتابعة تقدم فرق العمل'
      }
      navItems={navItems}
      sidebarCtaLabel={isEn ? 'Back to Academy' : 'العودة للأكاديمية'}
      sidebarCtaHref="/"
    >
      <div className="space-y-6">
        {orgs.length > 1 && (
          <Card className="p-4 flex items-center gap-3">
            <span className="text-xs font-bold text-bosla-muted">
              {isEn ? 'Select Organization:' : 'اختر المؤسسة:'}
            </span>
            <select
              className={inputClassName}
              value={selectedOrgId}
              onChange={(e) => setSelectedOrgId(e.target.value)}
            >
              {orgs.map((o) => (
                <option key={o.id} value={o.id}>
                  {pick(o, 'name').text || o.nameAr}
                </option>
              ))}
            </select>
          </Card>
        )}

        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <BentoKpiCard
                value={`${formatNumber(impact.usedSeats ?? 0)} / ${formatNumber(impact.seatCapacity ?? 0)}`}
                label={isEn ? 'Seat Usage' : 'استهلاك المقاعد'}
                delta={
                  isEn
                    ? `Available: ${formatNumber(impact.availableSeats ?? 0)} seats`
                    : `متاح: ${formatNumber(impact.availableSeats ?? 0)} مقعد`
                }
                icon={<Users className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={`${formatNumber(impact.averageLessonProgressPercent ?? 0)}%`}
                label={isEn ? 'Average Learner Progress' : 'متوسط تقدم المتدربين'}
                delta={
                  isEn
                    ? `${formatNumber(impact.completedLessonsCount ?? 0)} completed lessons`
                    : `${formatNumber(impact.completedLessonsCount ?? 0)} درس مكتمل`
                }
                deltaTone="info"
                icon={<GraduationCap className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={formatNumber(impact.issuedCertificatesCount ?? 0)}
                label={isEn ? 'Issued Certificates' : 'الشهادات الصادرة'}
                delta={isEn ? 'QR Verified' : 'موثقة برمز QR'}
                icon={<Award className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={formatNumber(impact.attendanceBreakdown?.PRESENT ?? 0)}
                label={isEn ? 'Verified Attendance Logs' : 'سجلات الحضور المؤكدة'}
                deltaTone="warning"
                icon={<Building2 className="h-5 w-5" />}
              />
            </div>

            {org && (
              <AlertBanner
                tone="info"
                title={isEn ? 'Tenant Isolation Guarantee' : 'بيانات العزل المؤسسي'}
              >
                {isEn
                  ? `This portal strictly displays data for (${pick(org, 'name').text || org.nameAr}) only — no cross-organization visibility is permitted.`
                  : `هذه اللوحة مخصصة لبيانات (${org.nameAr}) فقط — لا يمكن الاطلاع على بيانات أي مؤسسة أخرى.`}
              </AlertBanner>
            )}
          </div>
        )}

        {tab === 'members' && (
          <div className="space-y-6">
            <Card className="p-5 space-y-4">
              <h3 className="text-base font-extrabold text-bosla-ink flex items-center gap-2">
                <UserPlus className="h-4 w-4 text-[var(--bosla-accent)]" />
                {isEn ? 'Add Learner to Organization Seats' : 'إضافة متدرب إلى مقاعد المؤسسة'}
              </h3>
              <form onSubmit={handleAssignMember} className="grid gap-3 sm:grid-cols-3">
                <Field
                  label={
                    isEn
                      ? 'Email, Phone Number, or User ID'
                      : 'البريد الإلكتروني أو رقم الهاتف أو معرف المتدرب'
                  }
                >
                  <input
                    dir="ltr"
                    className={inputClassName}
                    required
                    value={newMemberUserId}
                    onChange={(e) => setNewMemberUserId(e.target.value)}
                    placeholder="learner@company.com / 010..."
                  />
                </Field>
                <Field label={isEn ? 'Department / Team' : 'القسم / الإدارة'}>
                  <input
                    className={inputClassName}
                    value={newMemberDept}
                    onChange={(e) => setNewMemberDept(e.target.value)}
                    placeholder={isEn ? 'Operations / QA' : 'الإنتاج / الجودة'}
                  />
                </Field>
                <div className="flex items-end">
                  <Button type="submit" variant="primary" disabled={busy}>
                    {isEn ? 'Add to Organization' : 'إضافة للمؤسسة'}
                  </Button>
                </div>
              </form>
            </Card>

            <Card className="p-5 space-y-4">
              <div className="flex flex-wrap items-end gap-3 justify-between">
                <div className="grid gap-3 sm:grid-cols-2 flex-1">
                  <Field label={isEn ? 'Bulk Enroll in Course' : 'تسجيل جماعي في كورس'}>
                    <select
                      className={inputClassName}
                      value={bulkCourseId}
                      onChange={(e) => setBulkCourseId(e.target.value)}
                    >
                      <option value="">{isEn ? 'Select course...' : 'اختر الكورس...'}</option>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>
                          {pick(c.publishedVersion || c, 'title').text || c.slug}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field
                    label={
                      isEn ? 'Link to Training Cohort (optional)' : 'ربط بدفعة تدريبية (اختياري)'
                    }
                  >
                    <select
                      className={inputClassName}
                      value={bulkCohortId}
                      onChange={(e) => setBulkCohortId(e.target.value)}
                    >
                      <option value="">{isEn ? 'No specific cohort' : 'بدون دفعة محددة'}</option>
                      {(org?.cohorts || []).map((co: any) => (
                        <option key={co.id} value={co.id}>
                          {co.titleAr}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <Button
                  variant="primary"
                  disabled={busy || !bulkCourseId || selectedMemberIds.length === 0}
                  onClick={handleBulkEnroll}
                >
                  {isEn
                    ? `Enroll Selected (${formatNumber(selectedMemberIds.length)})`
                    : `تسجيل المحددين (${formatNumber(selectedMemberIds.length)})`}
                </Button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-start">
                  <thead className="border-b border-bosla-line text-xs text-bosla-muted">
                    <tr>
                      <th className="py-2 px-3">{isEn ? 'Select' : 'اختيار'}</th>
                      <th className="py-2 px-3">{isEn ? 'Name' : 'الاسم'}</th>
                      <th className="py-2 px-3">{isEn ? 'Department' : 'القسم'}</th>
                      <th className="py-2 px-3">{isEn ? 'Role' : 'الدور'}</th>
                      <th className="py-2 px-3">{isEn ? 'Courses' : 'الكورسات'}</th>
                      <th className="py-2 px-3">{isEn ? 'Certificates' : 'الشهادات'}</th>
                      <th className="py-2 px-3">{isEn ? 'Action' : 'إجراء'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-bosla-line/60">
                    {(org?.members || []).map((m: any) => {
                      const checked = selectedMemberIds.includes(m.userId);
                      return (
                        <tr key={m.id}>
                          <td className="py-2.5 px-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setSelectedMemberIds((prev) =>
                                  e.target.checked
                                    ? [...prev, m.userId]
                                    : prev.filter((id) => id !== m.userId),
                                );
                              }}
                            />
                          </td>
                          <td className="py-2.5 px-3 font-bold text-bosla-ink">
                            <bdi>{m.user?.fullName}</bdi>
                          </td>
                          <td className="py-2.5 px-3 text-bosla-muted">
                            <bdi>{m.departmentAr || '—'}</bdi>
                          </td>
                          <td className="py-2.5 px-3">
                            <Badge tone={m.orgRole === 'ORG_ADMIN' ? 'purple' : 'info'}>
                              {m.orgRole === 'ORG_ADMIN'
                                ? isEn
                                  ? 'Org Admin'
                                  : 'مسؤول المؤسسة'
                                : isEn
                                  ? 'Learner'
                                  : 'متدرب'}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 tabular-nums">
                            {formatNumber(m.user?._count?.courseEnrollments ?? 0)}
                          </td>
                          <td className="py-2.5 px-3 tabular-nums">
                            {formatNumber(m.user?._count?.certificates ?? 0)}
                          </td>
                          <td className="py-2.5 px-3">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => void handleRevokeMember(m.userId)}
                            >
                              {isEn ? 'Revoke Seat' : 'سحب المقعد'}
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        )}

        {tab === 'cohorts' && (
          <div className="grid gap-4 md:grid-cols-2">
            {(org?.cohorts || []).map((co: any) => (
              <Card key={co.id} className="p-5 space-y-2">
                <h3 className="font-extrabold text-bosla-ink">
                  <bdi>{co.titleAr}</bdi>
                </h3>
                <p className="text-xs text-[var(--bosla-accent)]">
                  <bdi>{pick(co.course?.publishedVersion, 'title').text || co.course?.slug}</bdi>
                </p>
                <p className="text-xs tabular-nums text-bosla-muted">
                  {isEn
                    ? `From ${formatDate(co.startsAt)} to ${formatDate(co.endsAt)}`
                    : `من ${formatDate(co.startsAt)} إلى ${formatDate(co.endsAt)}`}
                </p>
                <div className="flex gap-2 pt-1 tabular-nums">
                  <Badge tone="info">
                    {isEn
                      ? `Enrolled: ${formatNumber(co._count?.enrollments ?? 0)} / ${formatNumber(co.maxSeats)}`
                      : `المسجلون: ${formatNumber(co._count?.enrollments ?? 0)} / ${formatNumber(co.maxSeats)}`}
                  </Badge>
                  <Badge tone="purple">
                    {isEn
                      ? `Sessions: ${formatNumber(co._count?.sessions ?? 0)}`
                      : `الجلسات: ${formatNumber(co._count?.sessions ?? 0)}`}
                  </Badge>
                </div>
              </Card>
            ))}
          </div>
        )}

        {tab === 'contracts' && (
          <div className="space-y-3">
            {(org?.contracts || []).map((ct: any) => (
              <Card key={ct.id} className="p-5 flex flex-wrap justify-between items-center gap-3">
                <div>
                  <p dir="ltr" className="text-xs font-mono text-[var(--bosla-accent)]">
                    {ct.contractNumber}
                  </p>
                  <h3 className="font-extrabold text-bosla-ink">
                    <bdi>{ct.titleAr}</bdi>
                  </h3>
                  <p className="text-xs tabular-nums text-bosla-muted">
                    {isEn
                      ? `Corporate Discount: ${formatNumber(Number(ct.discountPercent))}% — Value: ${formatNumber(Number(ct.quotationAmount))} ${currencyLabel}`
                      : `خصم مؤسسي: ${formatNumber(Number(ct.discountPercent))}% — القيمة: ${formatNumber(Number(ct.quotationAmount))} ${currencyLabel}`}
                  </p>
                </div>
                <Badge tone="success">{ct.status}</Badge>
              </Card>
            ))}
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
