'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Award, CheckCircle2, Star, Wallet } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  SkeletonDashboardGrid,
  StatCard,
} from '@/components/ui/primitives';

export function InstructorFinanceCompetencyPanel() {
  const { pushToast } = useAuth();
  const { isEn, formatDate, formatEgp, formatNumber, pick } = useI18n();
  const [dashboard, setDashboard] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>('/instructor/dashboard');
      setDashboard(res);
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn
            ? 'Failed to load financial statement and competency requests'
            : 'تعذر تحميل كشف الحساب وطلبات الكفاءة'),
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [pushToast, isEn]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleReviewCompetency = async (requestId: string, decision: 'APPROVE' | 'REJECT') => {
    if (busyId) return;
    setBusyId(requestId);
    try {
      await apiFetch(`/instructor/competency-requests/${encodeURIComponent(requestId)}/review`, {
        method: 'POST',
        body: JSON.stringify({
          decision,
          reviewNotesAr:
            decision === 'APPROVE'
              ? isEn
                ? 'Practical competency requirements verified successfully'
                : 'تم التحقق من استيفاء متطلبات الكفاءة العملية بنجاح'
              : isEn
                ? 'Practical requirements have not been met yet'
                : 'لم يتم استيفاء المتطلبات العملية بعد',
        }),
      });
      pushToast(
        decision === 'APPROVE'
          ? isEn
            ? 'Competency certificate approved successfully'
            : 'تم اعتماد شهادة الكفاءة بنجاح'
          : isEn
            ? 'Request status updated'
            : 'تم تحديث حالة الطلب',
        decision === 'APPROVE' ? 'success' : 'info',
      );
      await loadData();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to process review' : 'تعذر تنفيذ المراجعة'),
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return <SkeletonDashboardGrid />;
  }

  const account = dashboard?.financialStatement?.account;
  const usdAccount = dashboard?.financialStatement?.accounts?.find((row: { currency: string }) => row.currency === 'USD');
  const formatUsd = (cents: number) => new Intl.NumberFormat(isEn ? 'en' : 'ar', { style: 'currency', currency: 'USD' }).format(cents / 100);
  const assignments: any[] = dashboard?.financialStatement?.programAssignments ?? [];
  const entries: any[] = dashboard?.financialStatement?.entries ?? [];
  const competencyRequests: any[] = dashboard?.competencyRequests ?? [];
  const reviews: any[] = dashboard?.reviews ?? [];

  return (
    <div className="space-y-6" data-testid="instructor-finance-competency-panel">
      {/* Financial Statement */}
      <Card className="p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line pb-3">
          <div>
            <h2 className="text-lg font-extrabold text-bosla-ink">
              {isEn ? 'Instructor Independent Financial Statement' : 'كشف الحساب المالي المستقل للمدرب'}
            </h2>
            <p className="text-xs text-bosla-muted">
              {isEn ? 'Account Code:' : 'رمز الحساب:'}{' '}
              <span dir="ltr" className="font-mono">{account?.accountCode || '—'}</span>
            </p>
          </div>
          <Badge tone="info">EGP</Badge>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label={isEn ? 'Total Earned' : 'إجمالي الأرباح المستحقة'}
            value={formatEgp(Number(account?.totalEarnedCents ?? 0))}
            icon={<Wallet className="h-5 w-5" />}
          />
          <StatCard
            label={isEn ? 'Pending Payout Balance' : 'الرصيد المعلق للصرف'}
            value={formatEgp(Number(account?.pendingBalanceCents ?? 0))}
            icon={<Wallet className="h-5 w-5" />}
          />
          <StatCard
            label={isEn ? 'Total Paid Out' : 'إجمالي المنصرف'}
            value={formatEgp(Number(account?.totalPaidOutCents ?? 0))}
            icon={<CheckCircle2 className="h-5 w-5" />}
          />
        </div>

        {usdAccount && <div className="grid gap-3 sm:grid-cols-2" data-testid="instructor-usd-balances">
          <StatCard label={isEn ? 'USD earnings' : 'الأرباح بالدولار'} value={formatUsd(usdAccount.totalEarnedCents)} icon={<Wallet className="h-5 w-5" />} />
          <StatCard label={isEn ? 'USD balance' : 'الرصيد بالدولار'} value={formatUsd(usdAccount.pendingBalanceCents)} icon={<Wallet className="h-5 w-5" />} />
        </div>}
        {assignments.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-bold text-bosla-tealText">
              {isEn ? 'Approved Program Revenue Shares' : 'نسب المشاركة المعتمدة في البرامج'}
            </h3>
            <div className="grid gap-2 sm:grid-cols-2">
              {assignments.map((a: any) => (
                <div
                  key={a.id}
                  className="flex items-center justify-between rounded-xl border border-bosla-line bg-bosla-deep px-3.5 py-2.5 text-xs"
                >
                  <span className="font-semibold text-bosla-ink truncate">
                    {pick(a.course?.publishedVersion, 'title').text ||
                      pick(a.learningPath, 'title').text ||
                      pick(a.diploma, 'title').text || a.course?.slug ||
                      (isEn ? 'Training Program' : 'برنامج تدريبي')}
                  </span>
                  <Badge tone="purple">{a.isDefault && (isEn ? 'Default ' : 'افتراضي ')}<bdi>{Number(a.revenueSharePercent ?? a.sharePercent ?? 0)}%</bdi></Badge>
                </div>
              ))}
            </div>
          </div>
        )}

        {entries.length > 0 && (
          <div className="space-y-2 text-xs">
            <h3 className="font-bold text-bosla-tealText">
              {isEn ? 'Recent Financial Entries' : 'أحدث الحركات المالية'}
            </h3>
            {entries.slice(0, 10).map((entry: any) => (
              <div
                key={entry.id}
                className="flex items-center justify-between rounded-xl border border-bosla-line px-3 py-2"
              >
                <span className="text-bosla-muted">
                  {entry.type === 'DEBIT_INSTRUCTOR_SHARE' ? (
                    <>
                      <strong className="block text-bosla-ink">{entry.programTitleSnapshot}</strong>
                      <bdi>{Number(entry.sharePercent)}%</bdi>
                      {isEn ? ' of ' : ' من '}
                      {entry.account?.currency === 'USD' ? formatUsd(entry.grossAmountCents) : formatEgp(entry.grossAmountCents)}
                    </>
                  ) : pick(entry, 'description').text || entry.type}
                </span>
                <span className="font-bold text-bosla-tealText">
                  {entry.account?.currency === 'USD' ? formatUsd(entry.netAmountCents) : formatEgp(Number(entry.netAmountCents ?? 0))}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Competency Requests */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-bosla-line pb-3">
          <h2 className="text-lg font-extrabold text-bosla-ink">
            {isEn ? 'Professional Competency Certificate Requests' : 'طلبات شهادات الكفاءة المهنية'} (
            {formatNumber(competencyRequests.length)})
          </h2>
        </div>

        {competencyRequests.length === 0 ? (
          <EmptyState
            icon={<Award className="h-7 w-7 text-bosla-tealText" />}
            title={isEn ? 'No competency certificate requests yet' : 'لا توجد طلبات شهادات كفاءة حالياً'}
            description={
              isEn
                ? 'When a trainee completes 100% of a course and submits a competency request, it will appear here for review and approval.'
                : 'عند إتمام المتدرب 100% من الكورس وتقديم طلب الكفاءة سيظهر هنا للمراجعة والاعتماد.'
            }
          />
        ) : (
          <div className="space-y-3">
            {competencyRequests.map((req: any) => {
              const learnerNotes = pick(req, 'learnerNotes').text;
              return (
                <div
                  key={req.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line bg-bosla-deep p-4 text-xs"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-extrabold text-bosla-ink text-sm">
                        {req.user?.fullName || (isEn ? 'Trainee' : 'متدرب')}
                      </span>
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
                            : 'تم الاعتماد'
                          : req.status === 'REJECTED'
                            ? isEn
                              ? 'Rejected'
                              : 'مرفوض'
                            : isEn
                              ? 'Under Review'
                              : 'قيد المراجعة'}
                      </Badge>
                    </div>
                    <p className="text-bosla-muted">
                      {pick(req.course?.publishedVersion, 'title').text ||
                        pick(req.learningPath, 'title').text ||
                        pick(req.diploma, 'title').text}
                    </p>
                    {learnerNotes && (
                      <p className="text-bosla-muted">
                        {isEn ? 'Trainee note:' : 'ملاحظة المتدرب:'} {learnerNotes}
                      </p>
                    )}
                  </div>

                  {req.status === 'PENDING' && (
                    <div className="flex items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={busyId === req.id}
                        onClick={() => void handleReviewCompetency(req.id, 'APPROVE')}
                      >
                        {isEn ? 'Approve Competency Certificate' : 'اعتماد شهادة الكفاءة'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busyId === req.id}
                        onClick={() => void handleReviewCompetency(req.id, 'REJECT')}
                      >
                        {isEn ? 'Reject' : 'رفض'}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Dual Course & Instructor Reviews */}
      <Card className="p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-bosla-line pb-3">
          <h2 className="text-lg font-extrabold text-bosla-ink">
            {isEn
              ? 'Trainee Reviews Linked to You and Your Programs'
              : 'تقييمات المتدربين المرتبطة بك وبالبرامج'}{' '}
            ({formatNumber(reviews.length)})
          </h2>
        </div>

        {reviews.length === 0 ? (
          <AlertBanner tone="info">
            {isEn
              ? 'No trainee reviews have been recorded yet.'
              : 'لا توجد تقييمات مسجلة من المتدربين حتى الآن.'}
          </AlertBanner>
        ) : (
          <div className="space-y-2.5">
            {reviews.map((rev: any) => {
              const commentText = pick(rev, 'comment').text;
              const courseTitle = pick(rev.course?.publishedVersion, 'title').text;
              return (
                <div
                  key={rev.id}
                  className="rounded-xl border border-bosla-line bg-bosla-deep p-3.5 text-xs space-y-1.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-bosla-ink">
                      {rev.user?.fullName || (isEn ? 'Trainee' : 'متدرب')} — {courseTitle}
                    </span>
                    <span className="inline-flex items-center gap-1 text-bosla-tealText font-bold">
                      <Star className="h-3.5 w-3.5 fill-amber-300" />
                      {isEn ? 'Program' : 'البرنامج'} {formatNumber(rev.rating)}/{formatNumber(5)} •{' '}
                      {isEn ? 'Instructor' : 'المدرب'}{' '}
                      {formatNumber(rev.instructorRating ?? rev.rating)}/{formatNumber(5)}
                    </span>
                  </div>
                  {commentText && <p className="text-bosla-muted">{commentText}</p>}
                  <p className="text-[11px] text-bosla-muted">{formatDate(rev.createdAt)}</p>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
