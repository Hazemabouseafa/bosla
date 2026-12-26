'use client';

import { TextInput } from '@/components/ui/FormControls';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  DollarSign,
  FileSpreadsheet,
  History,
  Percent,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  inputClassName,
} from '@/components/ui/primitives';

interface AssignmentDraft {
  instructorId: string;
  roleTitleAr: string;
  revenueSharePercent: number;
  isPrimary: boolean;
}

export function AdminFinanceProgramsPanel({
  courses,
  paths,
  diplomas,
  users,
  onReload,
}: {
  courses: any[];
  paths: any[];
  diplomas: any[];
  users: any[];
  onReload: () => Promise<void> | void;
}) {
  const { pushToast } = useAuth();
  const { isEn, pick, formatDateTime, formatEgp, formatNumber } = useI18n();
  const isEnRef = useRef(isEn);
  isEnRef.current = isEn;

  const [subTab, setSubTab] = useState<
    'programs_shares' | 'instructor_statements' | 'payment_records' | 'competency' | 'audit'
  >('programs_shares');
  const [loading, setLoading] = useState(true);
  const [financeData, setFinanceData] = useState<any | null>(null);
  const [competencyRequests, setCompetencyRequests] = useState<any[]>([]);

  // Program multi-instructor & percentage editor
  const [targetType, setTargetType] = useState<'COURSE' | 'LEARNING_PATH' | 'DIPLOMA'>('COURSE');
  const [targetId, setTargetId] = useState('');
  const [assignmentRows, setAssignmentRows] = useState<AssignmentDraft[]>([]);
  const [savingShares, setSavingShares] = useState(false);

  // Payout form state
  const [payoutInstructorId, setPayoutInstructorId] = useState('');
  const [payoutAmountEgp, setPayoutAmountEgp] = useState('500');
  const [payoutMethod, setPayoutMethod] = useState(() =>
    isEn ? 'Bank Transfer' : 'تحويل بنكي',
  );
  const [payoutNotes, setPayoutNotes] = useState('');
  const [savingPayout, setSavingPayout] = useState(false);

  const instructors = users.filter((u) => u.role === 'INSTRUCTOR' || u.role === 'ADMIN');

  const loadFinance = useCallback(async () => {
    setLoading(true);
    try {
      const [fin, comp] = await Promise.all([
        apiFetch<any>('/admin/finance/overview'),
        apiFetch<any[]>('/admin/competency-requests'),
      ]);
      setFinanceData(fin);
      setCompetencyRequests(Array.isArray(comp) ? comp : []);
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEnRef.current
            ? 'Unable to load financial overview and competency requests'
            : 'تعذر تحميل البيانات المالية وطلبات الكفاءة'),
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    void loadFinance();
  }, [loadFinance]);

  const currentTargets =
    targetType === 'COURSE' ? courses : targetType === 'LEARNING_PATH' ? paths : diplomas;

  useEffect(() => {
    if (!targetId && currentTargets.length > 0) {
      setTargetId(currentTargets[0].id);
    }
  }, [targetType, targetId, currentTargets]);

  useEffect(() => {
    if (!targetId) return;
    const matched = currentTargets.find((t) => t.id === targetId);
    const existing = matched?.instructorAssignments ?? [];
    if (existing.length > 0) {
      setAssignmentRows(
        existing.map((a: any) => ({
          instructorId: a.instructorId,
          roleTitleAr: a.roleTitleAr || (isEnRef.current ? 'Co-Instructor' : 'مدرب مشارك'),
          revenueSharePercent: Number(a.revenueSharePercent ?? 0),
          isPrimary: Boolean(a.isPrimary),
        })),
      );
    } else if (targetType === 'COURSE' && matched?.instructorId) {
      setAssignmentRows([
        {
          instructorId: matched.instructorId,
          roleTitleAr: isEnRef.current ? 'Lead Instructor' : 'مدرب رئيسي',
          revenueSharePercent: 35,
          isPrimary: true,
        },
      ]);
    } else if (instructors[0]) {
      setAssignmentRows([
        {
          instructorId: instructors[0].id,
          roleTitleAr: isEnRef.current ? 'Lead Instructor' : 'مدرب رئيسي',
          revenueSharePercent: 30,
          isPrimary: true,
        },
      ]);
    } else {
      setAssignmentRows([]);
    }
  }, [targetType, targetId, courses, paths, diplomas]);

  const totalSharePercent = assignmentRows.reduce(
    (s, r) => s + Math.round((Number(r.revenueSharePercent) || 0) * 100),
    0,
  ) / 100;

  const handleSaveProgramInstructors = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetId) return;
    if (new Set(assignmentRows.map(r => r.instructorId)).size !== assignmentRows.length) {
      pushToast(isEn ? 'Choose each instructor only once' : 'لا تكرر المدرب في توزيع النسب', 'error');
      return;
    }
    if (!assignmentRows.length && targetType === 'COURSE' && !window.confirm(isEn
      ? 'Reset to the default 35% for the course owner?' : 'سيعود نصيب مسؤول الكورس إلى النسبة الافتراضية ٣٥٪. هل تريد المتابعة؟')) return;
    if (totalSharePercent > 100) {
      pushToast(
        isEn
          ? 'Total instructor revenue shares cannot exceed 100%'
          : 'مجموع نسب المدربين لا يمكن أن يتجاوز 100%',
        'error',
      );
      return;
    }
    setSavingShares(true);
    try {
      await apiFetch(`/admin/programs/${targetType}/${targetId}/instructors`, {
        method: 'PUT',
        body: JSON.stringify({ assignments: assignmentRows }),
      });
      pushToast(
        isEn
          ? 'Instructor assignments and revenue shares saved and logged'
          : 'تم حفظ توزيع المدربين والنسب المئوية وتسجيله في السجل الإداري',
        'success',
      );
      await Promise.all([loadFinance(), Promise.resolve(onReload())]);
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to save instructor shares' : 'تعذر حفظ نسب المدربين'),
        'error',
      );
    } finally {
      setSavingShares(false);
    }
  };

  const handleRecordPayout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payoutInstructorId) return;
    const cents = Math.round((Number(payoutAmountEgp) || 0) * 100);
    if (cents <= 0) {
      pushToast(
        isEn ? 'Please enter an amount greater than zero' : 'أدخل مبلغاً أكبر من صفر',
        'error',
      );
      return;
    }
    setSavingPayout(true);
    try {
      await apiFetch(`/admin/finance/instructors/${payoutInstructorId}/payout`, {
        method: 'POST',
        body: JSON.stringify({
          amountCents: cents,
          paymentMethodAr: payoutMethod.trim() || (isEn ? 'Bank Transfer' : 'تحويل بنكي'),
          notesAr: payoutNotes.trim() || undefined,
        }),
      });
      pushToast(
        isEn
          ? 'Instructor payout recorded and statement updated'
          : 'تم تسجيل صرف مستحقات المدرب وتحديث كشف حسابه المستقل',
        'success',
      );
      setPayoutNotes('');
      await loadFinance();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to record financial payout' : 'تعذر تسجيل الدفعة المالية'),
        'error',
      );
    } finally {
      setSavingPayout(false);
    }
  };

  const handleReviewCompetency = async (requestId: string, decision: 'APPROVE' | 'REJECT') => {
    try {
      await apiFetch(`/admin/competency-requests/${requestId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reviewNotesAr:
            decision === 'APPROVE'
              ? 'تم اعتماد شهادة الكفاءة المهنية من إدارة الأكاديمية'
              : 'يرجى استكمال المتطلبات العملية وإعادة التقديم',
        }),
      });
      pushToast(
        decision === 'APPROVE'
          ? isEn
            ? 'Competency certificate approved and issued successfully'
            : 'تم اعتماد وإصدار شهادة الكفاءة المهنية بنجاح'
          : isEn
            ? 'Request rejected with review notes'
            : 'تم تسجيل رفض الطلب مع ملاحظة المراجعة',
        'success',
      );
      await loadFinance();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Unable to submit review' : 'تعذر تنفيذ المراجعة'),
        'error',
      );
    }
  };

  const programAccounts: any[] = financeData?.programAccounts ?? [];
  const instructorAccounts: any[] = financeData?.instructorAccounts ?? [];
  const paymentRecords: any[] = financeData?.paymentRecords ?? [];
  const auditLogs: any[] = financeData?.financialAuditLogs ?? [];

  const totalProgramRevenueCents = programAccounts.reduce(
    (s, a) => s + Number(a.totalGrossRevenueCents || 0),
    0,
  );
  const totalInstructorsPendingCents = instructorAccounts.reduce(
    (s, a) => s + Number(a.pendingBalanceCents || 0),
    0,
  );
  const pendingCompetencyCount = competencyRequests.filter((r) => r.status === 'PENDING').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-bosla-ink flex items-center gap-2">
            <Wallet className="h-5 w-5 text-bosla-tealText" />
            {isEn
              ? 'Finance, Instructor Shares & Competency Certificates'
              : 'الإدارة المالية وتوزيع المدربين وشهادات الكفاءة'}
          </h2>
          <p className="text-xs sm:text-sm text-bosla-muted mt-0.5">
            {isEn
              ? 'Manage multi-instructor revenue sharing per program, monitor independent program and instructor financial accounts, and track separate payment records.'
              : 'إدارة اشتراك أكثر من مدرب في كل برنامج بنسبة مئوية محددة، متابعة الحساب المستقل لكل برنامج ولكل مدرب، وسجل الدفعات المنفصلة.'}
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={() => void loadFinance()} disabled={loading}>
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          {isEn ? 'Refresh Financial Ledger' : 'تحديث السجل المالي'}
        </Button>
      </div>

      {/* Top Financial KPIs */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-4 tabular-nums">
          <p className="text-xs font-bold text-bosla-muted">
            {isEn ? 'Independent Program Accounts' : 'حسابات البرامج المستقلة'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-bosla-tealText">
            {formatNumber(programAccounts.length)}
          </p>
          <p className="text-xs text-bosla-success mt-1">
            {isEn
              ? `Total revenue: ${formatEgp(totalProgramRevenueCents)}`
              : `إجمالي الإيرادات: ${formatEgp(totalProgramRevenueCents)}`}
          </p>
        </Card>
        <Card className="p-4 tabular-nums">
          <p className="text-xs font-bold text-bosla-muted">
            {isEn ? 'Independent Instructor Accounts' : 'حسابات المدربين المستقلة'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-bosla-ink">
            {formatNumber(instructorAccounts.length)}
          </p>
          <p className="text-xs text-bosla-warning mt-1">
            {isEn
              ? `Pending instructor balance: ${formatEgp(totalInstructorsPendingCents)}`
              : `رصيد معلق للمدربين: ${formatEgp(totalInstructorsPendingCents)}`}
          </p>
        </Card>
        <Card className="p-4 tabular-nums">
          <p className="text-xs font-bold text-bosla-muted">
            {isEn ? 'Separate Payment Records' : 'سجلات الدفعات المنفصلة'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-bosla-success">
            {formatNumber(paymentRecords.length)}
          </p>
          <p className="text-xs text-bosla-muted mt-1">
            {isEn ? 'Verified standalone entries' : 'دفعة موثقة مستقلة'}
          </p>
        </Card>
        <Card className="p-4 tabular-nums">
          <p className="text-xs font-bold text-bosla-muted">
            {isEn ? 'Competency Certificate Requests' : 'طلبات شهادة الكفاءة'}
          </p>
          <p className="mt-1.5 text-2xl font-bold text-bosla-warning">
            {formatNumber(competencyRequests.length)}
          </p>
          <p className="text-xs text-bosla-muted mt-1">
            {isEn
              ? `Pending: ${formatNumber(pendingCompetencyCount)}`
              : `قيد الانتظار: ${pendingCompetencyCount}`}
          </p>
        </Card>
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-2 gap-2 border-b border-bosla-line pb-4 md:flex md:flex-wrap">
        {(
          [
            {
              id: 'programs_shares',
              label: isEn
                ? 'Instructor shares'
                : 'نسب المدربين',
              icon: <Percent className="h-4 w-4" />,
            },
            {
              id: 'instructor_statements',
              label: isEn
                ? 'Instructor Statements & Payouts'
                : 'الكشوف والمستحقات',
              icon: <FileSpreadsheet className="h-4 w-4" />,
            },
            {
              id: 'payment_records',
              label: isEn ? 'Separate Payment Records' : 'سجل الدفعات',
              icon: <DollarSign className="h-4 w-4" />,
            },
            {
              id: 'competency',
              label: isEn
                ? `Competency Requests (${formatNumber(pendingCompetencyCount)})`
                : `طلبات شهادات الكفاءة (${pendingCompetencyCount})`,
              icon: <Award className="h-4 w-4" />,
            },
            {
              id: 'audit',
              label: isEn ? 'Admin & Financial Audit Log' : 'سجل التغييرات',
              icon: <History className="h-4 w-4" />,
            },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={subTab === item.id}
            onClick={() => setSubTab(item.id)}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
              subTab === item.id
                ? 'border-bosla-borderActive bg-bosla-surfaceHover text-bosla-tealText'
                : 'border-bosla-line bg-bosla-surface text-bosla-muted hover:border-bosla-borderActive hover:text-bosla-ink'
            }`}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </div>

      {/* SUBTAB 1: MULTI-INSTRUCTOR + % SHARES + PROGRAM FINANCIAL ACCOUNTS */}
      {subTab === 'programs_shares' && (
        <div className="grid gap-6 xl:grid-cols-12 items-start">
          {/* Multi-instructor Percentage Assignment Form */}
          <Card className="p-6 space-y-4 xl:col-span-6">
            <h3 className="text-base font-extrabold text-bosla-ink flex items-center gap-2">
              <Users className="h-5 w-5 text-bosla-tealText" />
              {isEn
                ? 'Assign Instructors & Revenue Share per Course / Program'
                : 'تعيين المدربين ونسبة كل مدرب في الدورة / البرنامج'}
            </h3>
            <p className="text-xs text-bosla-muted">
              {isEn
                ? 'An instructor can teach multiple programs, and each program can include multiple instructors with custom revenue share percentages.'
                : 'يمكن للمدرب تقديم عدة برامج، ويمكن للبرنامج أن يشترك فيه أكثر من مدرب مع تحديد النسبة المئوية لكل مدرب.'}
            </p>

            <form onSubmit={handleSaveProgramInstructors} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field id="fin-target-type" label={isEn ? 'Program Type' : 'نوع البرنامج'}>
                  <select
                    id="fin-target-type"
                    className={inputClassName}
                    value={targetType}
                    onChange={(e) => {
                      setTargetType(e.target.value as any);
                      setTargetId('');
                    }}
                  >
                    <option value="COURSE">
                      {isEn ? 'Training Course' : 'دورة / كورس تدريبي'}
                    </option>
                    <option value="LEARNING_PATH">
                      {isEn ? 'Learning Path' : 'مسار تعليمي'}
                    </option>
                    <option value="DIPLOMA">
                      {isEn ? 'Applied Diploma' : 'دبلومة تطبيقية'}
                    </option>
                  </select>
                </Field>
                <Field id="fin-target-id" label={isEn ? 'Select Program' : 'اختر البرنامج'}>
                  <select
                    id="fin-target-id"
                    className={inputClassName}
                    value={targetId}
                    onChange={(e) => setTargetId(e.target.value)}
                  >
                    {currentTargets.map((item) => (
                      <option key={item.id} value={item.id}>
                        {isEn
                          ? pick(item.publishedVersion || item.draftVersion || item, 'title').text ||
                            item.publishedVersion?.titleAr ||
                            item.draftVersion?.titleAr ||
                            item.titleAr ||
                            item.slug
                          : item.publishedVersion?.titleAr ||
                            item.draftVersion?.titleAr ||
                            item.titleAr ||
                            item.slug}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-extrabold">
                  <span className="text-bosla-ink">
                    {isEn ? 'Assigned Instructors:' : 'المدربون المشاركون في البرنامج:'}
                  </span>
                  <span className={totalSharePercent > 100 ? 'text-bosla-danger' : 'text-bosla-success'}>
                    {isEn ? 'Total instructor shares: ' : 'إجمالي نسب المدربين: '}
                    <span dir="ltr" className="inline-block tabular-nums">{totalSharePercent}%</span>{' '}
                    ({isEn ? 'Academy: ' : 'الأكاديمية: '}
                    <span dir="ltr" className="inline-block tabular-nums">{Math.max(0, Math.round(10000 - totalSharePercent * 100) / 100)}%</span>)
                  </span>
                </div>

                {assignmentRows.map((row, idx) => (
                  <div
                    key={idx}
                    className="space-y-2.5 rounded-xl border border-bosla-line bg-bosla-deep p-3 text-xs"
                  >
                    <div className="grid gap-2 sm:grid-cols-2">
                      <select
                        className={inputClassName}
                        aria-label={isEn ? 'Instructor' : 'المدرب'}
                        value={row.instructorId}
                        onChange={(e) =>
                          setAssignmentRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, instructorId: e.target.value } : r)),
                          )
                        }
                      >
                        {instructors.map((inst) => (
                          <option key={inst.id} value={inst.id}>
                            {inst.fullName}
                          </option>
                        ))}
                      </select>
                      <TextInput
                        placeholder={isEn ? 'Role (Co-Instructor)' : 'الدور (مدرب مشارك)'}
                        value={row.roleTitleAr}
                        onChange={(e) =>
                          setAssignmentRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, roleTitleAr: e.target.value } : r)),
                          )
                        }
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-bosla-muted">
                          {isEn ? 'Share %' : 'النسبة %'}
                        </span>
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step="0.01"
                          dir="ltr"
                          aria-label={isEn ? 'Share percentage' : 'النسبة المئوية'}
                          className={`${inputClassName} !w-24 text-center`}
                          value={row.revenueSharePercent}
                          onChange={(e) =>
                            setAssignmentRows((prev) =>
                              prev.map((r, i) =>
                                i === idx ? { ...r, revenueSharePercent: Number(e.target.value) } : r,
                              ),
                            )
                          }
                        />
                      </div>
                      <div className="flex items-center gap-3">
                        <label
                          className="flex items-center gap-1.5 font-bold text-bosla-ink cursor-pointer"
                          title={isEn ? 'Primary' : 'رئيسي'}
                        >
                          <input
                            type="radio"
                            name="primary-instructor"
                            checked={row.isPrimary}
                            onChange={(e) =>
                              setAssignmentRows((prev) =>
                                prev.map((r, i) => ({
                                  ...r,
                                  isPrimary: i === idx && e.target.checked,
                                })),
                              )
                            }
                          />
                          <span>{isEn ? 'Primary' : 'رئيسي'}</span>
                        </label>
                        <button
                          type="button"
                          onClick={() =>
                            setAssignmentRows(prev => {
                              const next = prev.filter((_, i) => i !== idx);
                              if (next.length && row.isPrimary) next[0] = { ...next[0], isPrimary: true };
                              return next;
                            })
                          }
                          aria-label={isEn ? 'Remove instructor' : 'حذف المدرب'}
                          className="p-2 text-bosla-danger hover:bg-bosla-surfaceHover rounded-lg cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={instructors.every(inst => assignmentRows.some(row => row.instructorId === inst.id))}
                  onClick={() => {
                    if (instructors[0]) {
                      const nextInstructor =
                        instructors.find((inst) => !assignmentRows.some((r) => r.instructorId === inst.id));
                      if (!nextInstructor) return;
                      setAssignmentRows((prev) => [
                        ...prev,
                        {
                          instructorId: nextInstructor.id,
                          roleTitleAr: isEn ? 'Co-Instructor' : 'مدرب مشارك',
                          revenueSharePercent: 15,
                          isPrimary: prev.length === 0,
                        },
                      ]);
                    }
                  }}
                >
                  <Plus className="h-4 w-4" />
                  {isEn ? 'Add Another Instructor' : 'إضافة مدرب آخر للبرنامج'}
                </Button>
              </div>

              <Button
                id="save-program-instructors-btn"
                type="submit"
                variant="primary"
                className="w-full"
                disabled={savingShares}
              >
                {savingShares
                  ? isEn
                    ? 'Saving...'
                    : 'جاري الحفظ...'
                  : isEn
                    ? 'Approve Instructors & Revenue Shares'
                    : 'اعتماد توزيع المدربين والنسب المئوية'}
              </Button>
            </form>
          </Card>

          {/* Independent Program Financial Accounts */}
          <Card className="p-6 space-y-4 xl:col-span-6">
            <h3 className="text-base font-extrabold text-bosla-ink flex items-center gap-2">
              <BookOpen className="h-5 w-5 text-bosla-success" />
              {isEn
                ? `Independent Program Financial Accounts (${formatNumber(programAccounts.length)})`
                : `الحساب المالي المستقل لكل برنامج (${programAccounts.length})`}
            </h3>
            <div className="space-y-3 max-h-[540px] overflow-y-auto pe-1">
              {programAccounts.map((acc) => {
                const title = isEn
                  ? pick(
                      acc.course?.publishedVersion ||
                        acc.course?.draftVersion ||
                        acc.learningPath ||
                        acc.diploma,
                      'title',
                    ).text ||
                    acc.course?.publishedVersion?.titleAr ||
                    acc.course?.draftVersion?.titleAr ||
                    acc.learningPath?.titleAr ||
                    acc.diploma?.titleAr ||
                    acc.accountCode
                  : acc.course?.publishedVersion?.titleAr ||
                    acc.course?.draftVersion?.titleAr ||
                    acc.learningPath?.titleAr ||
                    acc.diploma?.titleAr ||
                    acc.accountCode;
                const priceCents =
                  acc.course?.priceCents ??
                  acc.learningPath?.priceCents ??
                  acc.diploma?.priceCents ??
                  0;
                const included =
                  acc.course?.includedInMembership ??
                  acc.learningPath?.includedInMembership ??
                  acc.diploma?.includedInMembership ??
                  true;
                return (
                  <div
                    key={acc.id}
                    className="rounded-xl border border-bosla-line bg-bosla-deep p-4 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-bosla-ink">{title}</p>
                        <p dir="ltr" className="font-mono text-[11px] text-bosla-tealText">
                          {acc.accountCode}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge tone={included ? 'info' : 'warning'}>
                          {included
                            ? isEn
                              ? 'Included in Membership'
                              : 'شامل بالعضوية'
                            : isEn
                              ? 'Excluded — Standalone Only'
                              : 'مستثنى — بيع مستقل فقط'}
                        </Badge>
                        <Badge tone="neutral">{formatEgp(priceCents)}</Badge>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 rounded-lg border border-bosla-line/70 bg-bosla-surface p-2.5 text-center">
                      <div>
                        <p className="text-[11px] text-bosla-muted">
                          {isEn ? 'Gross Sales' : 'إجمالي المبيعات'}
                        </p>
                        <p className="font-extrabold text-bosla-ink">
                          {formatEgp(acc.totalGrossRevenueCents)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-bosla-muted">
                          {isEn ? 'Instructor Shares' : 'حصص المدربين'}
                        </p>
                        <p className="font-extrabold text-bosla-warning">
                          {formatEgp(acc.totalInstructorShareCents)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-bosla-muted">
                          {isEn ? 'Program Net Balance' : 'صافي حساب البرنامج'}
                        </p>
                        <p className="font-extrabold text-bosla-success">
                          {formatEgp(acc.netBalanceCents)}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      )}

      {/* SUBTAB 2: INSTRUCTOR STATEMENTS & PAYOUT */}
      {subTab === 'instructor_statements' && (
        <div className="grid gap-6 xl:grid-cols-12 items-start">
          <Card className="p-6 space-y-4 xl:col-span-4">
            <h3 className="text-base font-extrabold text-bosla-ink">
              {isEn ? 'Record Instructor Payout' : 'صرف دفعة من مستحقات مدرب'}
            </h3>
            <form onSubmit={handleRecordPayout} className="space-y-3">
              <Field id="po-inst" label={isEn ? 'Select Instructor' : 'اختر المدرب'}>
                <select
                  id="po-inst"
                  className={inputClassName}
                  value={payoutInstructorId}
                  onChange={(e) => setPayoutInstructorId(e.target.value)}
                  required
                >
                  <option value="">{isEn ? '— Select an instructor —' : '— اختر مدرباً —'}</option>
                  {instructors.map((inst) => (
                    <option key={inst.id} value={inst.id}>
                      {inst.fullName}
                    </option>
                  ))}
                </select>
              </Field>
              <Field
                id="po-amt"
                label={isEn ? 'Amount in Egyptian Pounds (EGP)' : 'المبلغ بالجنيه المصري (ج.م)'}
                required
              >
                <TextInput
                  id="po-amt"
                  type="number"
                  min={1}
                  dir="ltr"
                  value={payoutAmountEgp}
                  onChange={(e) => setPayoutAmountEgp(e.target.value)}
                  required
                />
              </Field>
              <Field id="po-method" label={isEn ? 'Payment Method' : 'وسيلة الصرف'}>
                <TextInput
                  id="po-method"
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value)}
                />
              </Field>
              <Field id="po-notes" label={isEn ? 'Ledger Notes' : 'ملاحظات القيد المالي'}>
                <TextInput
                  id="po-notes"
                  value={payoutNotes}
                  onChange={(e) => setPayoutNotes(e.target.value)}
                  placeholder={isEn ? 'e.g. Q4 revenue settlement' : 'مثال: تسوية عوائد الربع الحالي'}
                />
              </Field>
              <Button type="submit" variant="primary" className="w-full" disabled={savingPayout}>
                {savingPayout
                  ? isEn
                    ? 'Recording...'
                    : 'جاري التسجيل...'
                  : isEn
                    ? 'Record Payout in Instructor Ledger'
                    : 'تسجيل دفعة الصرف في كشف المدرب'}
              </Button>
            </form>
          </Card>

          <Card className="p-6 space-y-4 xl:col-span-8">
            <h3 className="text-base font-extrabold text-bosla-ink">
              {isEn
                ? `Independent Statements for All Instructors (${formatNumber(instructorAccounts.length)})`
                : `كشوف الحسابات المستقلة لجميع المدربين (${instructorAccounts.length})`}
            </h3>
            <div className="space-y-4 max-h-[560px] overflow-y-auto pe-1">
              {instructorAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="rounded-xl border border-bosla-line bg-bosla-deep p-4 space-y-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-extrabold text-bosla-ink">
                        {acc.instructor?.fullName}
                      </p>
                      <p dir="ltr" className="font-mono text-bosla-tealText">
                        {acc.accountCode} • {acc.instructor?.phoneE164}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Badge tone="success">
                        {isEn
                          ? `Earned: ${formatEgp(acc.totalEarnedCents)}`
                          : `مكتسب: ${formatEgp(acc.totalEarnedCents)}`}
                      </Badge>
                      <Badge tone="info">
                        {isEn
                          ? `Paid Out: ${formatEgp(acc.totalPaidOutCents)}`
                          : `منصرف: ${formatEgp(acc.totalPaidOutCents)}`}
                      </Badge>
                      <Badge tone="warning">
                        {isEn
                          ? `Pending: ${formatEgp(acc.pendingBalanceCents)}`
                          : `معلق: ${formatEgp(acc.pendingBalanceCents)}`}
                      </Badge>
                    </div>
                  </div>
                  {acc.entries?.length > 0 && (
                    <div className="space-y-1.5 border-t border-bosla-line pt-2.5">
                      {acc.entries.slice(0, 5).map((e: any) => (
                        <div key={e.id} className="flex items-center justify-between text-bosla-muted">
                          <span className="truncate max-w-[70%]">
                            {isEn ? pick(e, 'description').text || e.descriptionAr : e.descriptionAr}
                          </span>
                          <strong className={e.netAmountCents >= 0 ? 'text-bosla-success' : 'text-bosla-warning'}>
                            {e.netAmountCents >= 0 ? '+' : ''}
                            {formatEgp(e.netAmountCents)}
                          </strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Card>
        </div>
      )}

      {/* SUBTAB 3: SEPARATE FINANCIAL PAYMENT RECORDS */}
      {subTab === 'payment_records' && (
        <Card className="p-6 space-y-4">
          <h3 className="text-base font-extrabold text-bosla-ink">
            {isEn
              ? `Separate Financial Payment Records (${formatNumber(paymentRecords.length)})`
              : `سجل الدفعات المالية المنفصلة (${paymentRecords.length})`}
          </h3>
          {paymentRecords.length === 0 ? (
            <AlertBanner tone="info">
              {isEn
                ? 'No separate program payment records found yet. Each program purchase or instructor payout will appear here as an independent entry.'
                : 'لا توجد دفعات برامج مستقلة مسجلة حتى الآن. ستظهر هنا كل دفعة شراء برنامج أو صرف مدرب بسجل منفصل.'}
            </AlertBanner>
          ) : (
            <div className="space-y-2.5">
              {paymentRecords.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line bg-bosla-deep p-3.5 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <code dir="ltr" className="font-mono font-extrabold text-bosla-tealText">
                        {rec.referenceCode}
                      </code>
                      <Badge tone={rec.direction === 'OUTBOUND' ? 'warning' : 'success'}>
                        {rec.direction === 'OUTBOUND'
                          ? isEn
                            ? 'Instructor Payout'
                            : 'صرف لمدرب'
                          : isEn
                            ? 'Program Collection'
                            : 'تحصيل برنامج'}
                      </Badge>
                    </div>
                    <p className="font-bold text-bosla-ink">
                      {rec.programTitleSnapshot || rec.notesAr || rec.paymentMethodAr}
                    </p>
                    <p className="text-bosla-muted">
                      {rec.payer
                        ? isEn
                          ? `Payer: ${rec.payer.fullName}`
                          : `الدافع: ${rec.payer.fullName}`
                        : ''}
                      {rec.payeeInstructor
                        ? isEn
                          ? `Payee: ${rec.payeeInstructor.fullName}`
                          : `المستفيد: ${rec.payeeInstructor.fullName}`
                        : ''}
                      {' • '}
                      {formatDateTime(rec.createdAt)}
                    </p>
                  </div>
                  <div className="text-end space-y-1">
                    <p className="text-sm font-extrabold text-bosla-ink">
                      {formatEgp(rec.grossAmountCents)}
                    </p>
                    {rec.direction === 'INBOUND' && (
                      <p className="text-bosla-muted">
                        {isEn
                          ? `Instructor share: ${formatEgp(rec.instructorShareCents)} • Platform: ${formatEgp(rec.platformShareCents)}`
                          : `حصة المدربين: ${formatEgp(rec.instructorShareCents)} • المنصة: ${formatEgp(rec.platformShareCents)}`}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* SUBTAB 4: COMPETENCY CERTIFICATE REQUESTS */}
      {subTab === 'competency' && (
        <Card className="p-6 space-y-4">
          <h3 className="text-base font-extrabold text-bosla-ink">
            {isEn
              ? `Professional Competency Certificate Requests (${formatNumber(competencyRequests.length)})`
              : `طلبات شهادات الكفاءة المهنية (${competencyRequests.length})`}
          </h3>
          {competencyRequests.length === 0 ? (
            <AlertBanner tone="info">
              {isEn
                ? 'No competency certificate requests yet. Once a learner completes 100% of a course and submits a request, it will appear here and for the assigned instructor.'
                : 'لا توجد طلبات شهادة كفاءة حالياً. عند إنهاء المتدرب للدورة بنسبة 100% وتقديم الطلب سيظهر هنا ولدى المدرب المعيّن.'}
            </AlertBanner>
          ) : (
            <div className="space-y-3">
              {competencyRequests.map((req) => (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line bg-bosla-deep p-4 text-xs"
                >
                  <div className="space-y-1 max-w-xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="text-sm text-bosla-ink">{req.user?.fullName}</strong>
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
                              ? 'Returned with Notes'
                              : 'مُعادة بملاحظات'
                            : isEn
                              ? 'Under Review'
                              : 'قيد المراجعة'}
                      </Badge>
                    </div>
                    <p className="font-bold text-bosla-tealText">
                      {isEn
                        ? pick(
                            req.course?.publishedVersion || req.learningPath || req.diploma,
                            'title',
                          ).text ||
                          req.course?.publishedVersion?.titleAr ||
                          req.learningPath?.titleAr ||
                          req.diploma?.titleAr ||
                          'Program'
                        : req.course?.publishedVersion?.titleAr ||
                          req.learningPath?.titleAr ||
                          req.diploma?.titleAr ||
                          'برنامج'}
                    </p>
                    {req.studentNotesAr && (
                      <p className="text-bosla-muted">
                        {isEn
                          ? `Learner note: ${req.studentNotesAr}`
                          : `ملاحظة الطالب: ${req.studentNotesAr}`}
                      </p>
                    )}
                    {req.certificate?.certificateCode && (
                      <p dir="ltr" className="font-mono text-bosla-success">
                        {req.certificate.certificateCode}
                      </p>
                    )}
                  </div>

                  {req.status === 'PENDING' && (
                    <div className="flex flex-wrap gap-2">
                      <Button
                        id={`admin-approve-comp-${req.id}`}
                        type="button"
                        variant="success"
                        size="sm"
                        onClick={() => void handleReviewCompetency(req.id, 'APPROVE')}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {isEn ? 'Approve & Issue Certificate' : 'اعتماد وإصدار الشهادة'}
                      </Button>
                      <Button
                        type="button"
                        variant="danger"
                        size="sm"
                        onClick={() => void handleReviewCompetency(req.id, 'REJECT')}
                      >
                        <XCircle className="h-4 w-4" />
                        {isEn ? 'Return with Notes' : 'إرجاع بملاحظات'}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}

      {/* SUBTAB 5: AUDIT TRAIL OF FINANCIAL & ADMIN CHANGES (Rule 7) */}
      {subTab === 'audit' && (
        <Card className="p-6 space-y-4">
          <h3 className="text-base font-extrabold text-bosla-ink flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-bosla-tealText" />
            {isEn
              ? `Critical Admin & Financial Audit Trail (${formatNumber(auditLogs.length)})`
              : `سجل التغييرات الإدارية والمالية الهامة (${auditLogs.length})`}
          </h3>
          <div className="space-y-2">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bosla-line bg-bosla-deep p-3 text-xs"
              >
                <div>
                  <span className="font-mono font-extrabold text-bosla-tealText" dir="ltr">
                    {log.action}
                  </span>
                  <p className="text-bosla-muted mt-0.5">
                    {isEn
                      ? `Actor: ${log.actor?.fullName || 'System'} (${log.actorRole || 'SYSTEM'}) • Entity: ${log.entityType}`
                      : `المنفّذ: ${log.actor?.fullName || 'النظام'} (${log.actorRole || 'SYSTEM'}) • الكيان: ${log.entityType}`}
                  </p>
                </div>
                <span className="text-bosla-muted tabular-nums">
                  {formatDateTime(log.createdAt)}
                </span>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
