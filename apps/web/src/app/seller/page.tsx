'use client';

import { EmptyNotice } from '@/components/ui/primitives';
import { TextInput } from '@/components/ui/FormControls';
import { DataTable } from '@/components/ui/DataTable';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  BadgeDollarSign,
  Bell,
  Clock,
  Copy,
  Download,
  FileText,
  LayoutDashboard,
  Megaphone,
  QrCode,
  ShoppingBag,
  Wallet,
} from 'lucide-react';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n, useI18nScopes } from '@/i18n/I18nProvider';
import {
  getCommissionStatusMeta,
  getOrderStatusMeta,
  getPayoutStatusMeta,
  getSellerStatusMeta,
} from '@/lib/labels';
import { DashboardShell, type DashboardNavItem } from '@/components/layout/DashboardShell';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { BentoKpiCard } from '@/components/dashboard/DashboardWidgets';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  NativeModal,
  inputClassName,
} from '@/components/ui/primitives';

type SellerTab =
  | 'overview'
  | 'codes'
  | 'orders'
  | 'commissions'
  | 'payouts'
  | 'materials'
  | 'notifications';

export default function SellerPortalPage() {
  const { user, isLoading: loading, pushToast } = useAuth();
  const { locale, isEn, t, pick, formatNumber, formatDate, formatApiError } = useI18n();
  useI18nScopes(['dashboard']);

  const [tab, setTab] = useState<SellerTab>('overview');
  const [data, setData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [portalError, setPortalError] = useState<string | null>(null);
  const [selectedPayout, setSelectedPayout] = useState<any>(null);

  const [form, setForm] = useState({
    fullName: '',
    phoneNumber: '',
    email: '',
    nationalIdNumber: '',
    idDocumentUrl: '/uploads/kyc-id-document.pdf',
    experienceSummaryAr: '',
    marketingChannelsAr: '',
    payoutMethodType: 'BANK_TRANSFER',
    payoutAccountName: '',
    payoutAccountDetails: '',
  });

  const loadPortal = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<any>('/sellers/portal');
      setPortalError(null);
      setData(res);
      if (!res?.hasSellerProfile) {
        setForm((prev) => ({
          ...prev,
          fullName: prev.fullName || user.fullName || '',
          phoneNumber: prev.phoneNumber || user.phoneE164 || '',
          email: prev.email || user.email || '',
        }));
      }
    } catch (err) {
      setPortalError(formatApiError(
        err instanceof ApiError ? err.code : undefined,
        isEn ? 'Unable to load seller portal' : 'تعذر تحميل بوابة البائع',
      ));
    }
  }, [user, isEn, formatApiError]);

  useEffect(() => {
    if (!loading && user) void loadPortal();
  }, [loading, user, loadPortal]);

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg('');
    try {
      await apiFetch('/sellers/apply', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      pushToast(
        isEn
          ? 'Your seller application has been submitted for admin review'
          : 'تم إرسال طلب الانضمام كبائع بنجاح وسيتم مراجعته من الإدارة',
        'success',
      );
      await loadPortal();
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err, isEn ? 'Please complete all required fields' : 'يرجى استكمال كافة البيانات المطلوبة'),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast(isEn ? `Copied ${label}` : `تم نسخ ${label}`, 'success');
    } catch {
      pushToast(isEn ? 'Unable to copy automatically' : 'تعذر النسخ التلقائي', 'error');
    }
  };

  const handleDownloadQr = (code: string, qrSvg: string) => {
    const blob = new Blob([qrSvg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bosla-seller-${code}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenPayoutDetail = async (payoutId: string) => {
    try {
      const detail = await apiFetch<any>(
        `/sellers/portal/payouts/${encodeURIComponent(payoutId)}`,
      );
      setSelectedPayout(detail);
    } catch (err: any) {
      pushToast(
        formatApiError(err, isEn ? 'Unable to load payout details' : 'تعذر عرض تفاصيل التسوية'),
        'error',
      );
    }
  };

  const currencyLabel = isEn ? 'EGP' : 'ج.م';

  if (loading || (user && (!data || portalError))) {
    return (
      <PublicPageLayout>
        <section className="bosla-site-container py-12">
          {portalError ? (
            <AlertBanner tone="danger">
              <p>{portalError}</p>
              <Button type="button" variant="outline" className="mt-3" onClick={() => void loadPortal()}>
                {isEn ? 'Try again' : 'إعادة المحاولة'}
              </Button>
            </AlertBanner>
          ) : (
            <p role="status" className="text-bosla-muted">
              {isEn ? 'Loading seller portal…' : 'جاري تحميل بوابة البائع…'}
            </p>
          )}
        </section>
      </PublicPageLayout>
    );
  }

  if (!user) {
    return (
      <PublicPageLayout>
        <section className="mx-auto max-w-xl px-4 py-16">
          <Card className="p-8 text-center space-y-4">
            <BadgeDollarSign className="mx-auto h-10 w-10 text-[#8CA2FF]" />
            <h1 className="text-2xl font-extrabold text-bosla-ink">
              {isEn ? 'Affiliate & Certified Sellers Portal' : 'بوابة البائعين والتسويق بالعمولة'}
            </h1>
            <p className="text-sm text-bosla-muted">
              {isEn
                ? 'Sign in to apply as an individual seller, receive your referral code and QR badge, and track monthly payouts.'
                : 'سجّل دخولك للتقديم كبائع فردي معتمد، الحصول على كود الإحالة ورمز QR، ومتابعة عمولاتك وتسوياتك الشهرية.'}
            </p>
            <Link href="/login?next=%2Fseller">
              <Button variant="primary">{isEn ? 'Sign In' : 'تسجيل الدخول'}</Button>
            </Link>
          </Card>
        </section>
      </PublicPageLayout>
    );
  }

  if (
    data &&
    (!data.hasSellerProfile || data.status === 'CHANGES_REQUESTED' || data.status === 'REJECTED')
  ) {
    return (
      <PublicPageLayout>
        <section className="mx-auto max-w-3xl px-4 py-12 space-y-6">
          <Card className="p-6 sm:p-8 space-y-6 border border-[#22307A] bg-[#0F1A4A]">
            <div className="space-y-2">
              <Badge tone="purple">
                {isEn ? 'Individual Seller Program — v1.2' : 'برنامج البائعين الأفراد — الإصدار 1.2'}
              </Badge>
              <h1 className="text-2xl font-extrabold text-[#EEF0FF]">
                {isEn
                  ? 'Apply as a Certified Seller at BOSLA Academy'
                  : 'التقديم كبائع معتمد في أكاديمية بوصلة'}
              </h1>
              <p className="text-sm text-[#A9B1E0]">
                {isEn
                  ? 'Receive a personal referral code, QR code, fixed commission rules per course sale, and transparent monthly statements.'
                  : 'احصل على كود إحالة خاص ورمز QR وعمولات ثابتة واضحة على كل كورس مباع عبرك مع لوحة متابعة وتسويات شهرية شفافة.'}
              </p>
            </div>

            {data.status === 'CHANGES_REQUESTED' && (
              <AlertBanner
                tone="warning"
                title={isEn ? 'Changes requested on your application' : 'مطلوب تعديلات على طلبك السابق'}
              >
                <bdi>
                  {data.seller?.applications?.[0]?.reviewNotesAr ||
                    (isEn ? 'Please update your information and resubmit.' : 'يرجى تحديث البيانات وإعادة الإرسال.')}
                </bdi>
              </AlertBanner>
            )}
            {data.status === 'REJECTED' && (
              <AlertBanner
                tone="danger"
                title={isEn ? 'Previous application was rejected' : 'تم رفض الطلب السابق'}
              >
                <bdi>
                  {data.seller?.applications?.[0]?.reviewNotesAr ||
                    (isEn ? 'You may update your details and reapply.' : 'يمكنك تعديل بياناتك وإعادة التقديم.')}
                </bdi>
              </AlertBanner>
            )}
            {errorMsg && (
              <AlertBanner tone="danger" title={isEn ? 'Error' : 'خطأ'}>
                {errorMsg}
              </AlertBanner>
            )}

            <form onSubmit={handleApply} className="grid gap-4 sm:grid-cols-2">
              <Field label={isEn ? 'Full Legal Name (per National ID)' : 'الاسم الكامل (كما في الهوية)'}>
                <TextInput
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                />
              </Field>
              <Field label={isEn ? 'Phone Number' : 'رقم الهاتف'}>
                <TextInput
                  dir="ltr"
                  required
                  value={form.phoneNumber}
                  onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })}
                />
              </Field>
              <Field label={isEn ? 'Email Address' : 'البريد الإلكتروني'}>
                <TextInput
                  dir="ltr"
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </Field>
              <Field label={isEn ? 'National ID Number' : 'رقم الهوية الوطنية'}>
                <TextInput
                  dir="ltr"
                  required
                  value={form.nationalIdNumber}
                  onChange={(e) => setForm({ ...form, nationalIdNumber: e.target.value })}
                />
              </Field>
              <Field label={isEn ? 'KYC ID Document URL' : 'رابط مستند إثبات الهوية (KYC)'}>
                <TextInput
                  dir="ltr"
                  required
                  value={form.idDocumentUrl}
                  onChange={(e) => setForm({ ...form, idDocumentUrl: e.target.value })}
                />
              </Field>
              <Field label={isEn ? 'Payout Method' : 'وسيلة استلام المستحقات'}>
                <select
                  className={inputClassName}
                  value={form.payoutMethodType}
                  onChange={(e) => setForm({ ...form, payoutMethodType: e.target.value })}
                >
                  <option value="BANK_TRANSFER">{isEn ? 'Bank Transfer' : 'تحويل بنكي'}</option>
                  <option value="INSTAPAY">InstaPay</option>
                  <option value="VODAFONE_CASH">{isEn ? 'Mobile Wallet' : 'محفظة إلكترونية'}</option>
                  <option value="WALLET">{isEn ? 'Other Digital Wallet' : 'محفظة رقمية أخرى'}</option>
                </select>
              </Field>
              <Field label={isEn ? 'Account Holder Name' : 'اسم صاحب حساب التحويل'}>
                <TextInput
                  required
                  value={form.payoutAccountName}
                  onChange={(e) => setForm({ ...form, payoutAccountName: e.target.value })}
                />
              </Field>
              <Field label={isEn ? 'Account Number / IBAN / Wallet' : 'رقم الحساب / IBAN / المحفظة'}>
                <TextInput
                  dir="ltr"
                  required
                  value={form.payoutAccountDetails}
                  onChange={(e) => setForm({ ...form, payoutAccountDetails: e.target.value })}
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label={isEn ? 'Marketing Channels (optional)' : 'قنواتك التسويقية (اختياري)'}>
                  <TextInput
                    value={form.marketingChannelsAr}
                    onChange={(e) => setForm({ ...form, marketingChannelsAr: e.target.value })}
                    placeholder={
                      isEn ? 'Facebook, LinkedIn, Vet/Agri groups...' : 'فيسبوك، لينكدإن، مجموعات متخصصة...'
                    }
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Field label={isEn ? 'Sales & Marketing Experience Summary' : 'نبذة عن خبرتك في التسويق أو المبيعات'}>
                  <textarea
                    rows={3}
                    required
                    className={inputClassName}
                    value={form.experienceSummaryAr}
                    onChange={(e) => setForm({ ...form, experienceSummaryAr: e.target.value })}
                  />
                </Field>
              </div>
              <div className="sm:col-span-2">
                <Button type="submit" variant="primary" disabled={busy}>
                  {busy
                    ? isEn
                      ? 'Submitting...'
                      : 'جاري الإرسال...'
                    : isEn
                      ? 'Submit Seller Application'
                      : 'إرسال طلب الانضمام كبائع'}
                </Button>
              </div>
            </form>
          </Card>
        </section>
      </PublicPageLayout>
    );
  }

  const groupPerf = isEn ? 'Performance & Marketing' : 'الأداء والتسويق';
  const groupSales = isEn ? 'Sales & Commissions' : 'المبيعات والعمولات';
  const groupAccount = isEn ? 'Account & Alerts' : 'الحساب والتنبيهات';

  const navItems: DashboardNavItem[] = [
    {
      id: 'overview',
      label: isEn ? 'Performance Overview' : 'ملخص الأداء',
      group: groupPerf,
      icon: <LayoutDashboard className="h-4 w-4" />,
      active: tab === 'overview',
      onClick: () => setTab('overview'),
    },
    {
      id: 'codes',
      label: isEn ? 'Codes, Links & QR' : 'الأكواد والروابط و QR',
      group: groupPerf,
      icon: <QrCode className="h-4 w-4" />,
      active: tab === 'codes',
      onClick: () => setTab('codes'),
      badge: data?.codes?.length,
    },
    {
      id: 'materials',
      label: isEn ? 'Marketing Materials' : 'المواد التسويقية',
      group: groupPerf,
      icon: <Megaphone className="h-4 w-4" />,
      active: tab === 'materials',
      onClick: () => setTab('materials'),
    },
    {
      id: 'orders',
      label: isEn ? 'Attributed Orders' : 'الطلبات المنسوبة',
      group: groupSales,
      icon: <ShoppingBag className="h-4 w-4" />,
      active: tab === 'orders',
      onClick: () => setTab('orders'),
      badge: data?.orders?.length,
    },
    {
      id: 'commissions',
      label: isEn ? 'Commissions Ledger' : 'سجل العمولات',
      group: groupSales,
      icon: <BadgeDollarSign className="h-4 w-4" />,
      active: tab === 'commissions',
      onClick: () => setTab('commissions'),
      badge: data?.commissions?.length,
    },
    {
      id: 'payouts',
      label: isEn ? 'Settlements & Payouts' : 'التسويات والصرف',
      group: groupSales,
      icon: <Wallet className="h-4 w-4" />,
      active: tab === 'payouts',
      onClick: () => setTab('payouts'),
      badge: data?.payouts?.length,
    },
    {
      id: 'notifications',
      label: isEn ? 'Notifications' : 'الإشعارات',
      group: groupAccount,
      icon: <Bell className="h-4 w-4" />,
      active: tab === 'notifications',
      onClick: () => setTab('notifications'),
    },
  ];

  const sellerMeta = getSellerStatusMeta(data?.status, locale);
  const summary = data?.summary || {};

  return (
    <DashboardShell
      portalBadge={t('seller.portalBadge')}
      portalTitle={t('seller.title')}
      portalSubtitle={
        isEn
          ? 'Real-time tracking of referral codes, attributed sales, commissions, and monthly payouts'
          : 'متابعة حصرية لبياناتك، أكوادك، مبيعاتك، عمولاتك، وتسوياتك الشهرية'
      }
      navItems={navItems}
      sidebarCtaLabel={isEn ? 'Back to Store' : 'العودة للمتجر'}
      sidebarCtaHref="/courses"
    >
      <div className="space-y-6">
        {data?.status === 'PENDING' && (
          <AlertBanner
            tone="warning"
            title={isEn ? 'Application Under Admin Review' : 'طلبك قيد المراجعة الإدارية'}
          >
            {isEn
              ? 'Your profile was received and referral codes will activate once verified and approved.'
              : 'تم استلام ملفك بنجاح وسيتم تفعيل أكواد الإحالة فور اعتماد الطلب والتحقق من بياناتك.'}
          </AlertBanner>
        )}
        {data?.status === 'SUSPENDED' && (
          <AlertBanner
            tone="danger"
            title={isEn ? 'Seller Account Temporarily Suspended' : 'حساب البائع موقوف مؤقتاً'}
          >
            <bdi>
              {data.seller?.suspensionReasonAr ||
                (isEn
                  ? 'Codes and payouts are paused pending admin review.'
                  : 'تم تجميد الأكواد والصرفيات لحين مراجعة الإدارة.')}
            </bdi>
          </AlertBanner>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-bosla-line bg-[var(--bosla-surface-card)] p-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-extrabold text-bosla-ink">
                <bdi>{data?.seller?.fullName}</bdi>
              </h2>
              <Badge tone={sellerMeta.tone}>{sellerMeta.label}</Badge>
            </div>
            <p className="text-xs text-bosla-muted">
              {isEn ? 'Payout Method: ' : 'وسيلة الصرف: '}
              {data?.seller?.payoutMethodType} — <bdi>{data?.seller?.payoutAccountName}</bdi> (
              {data?.seller?.kycVerified && data?.seller?.payoutVerified
                ? isEn
                  ? 'Verified for Payouts'
                  : 'موثّق للصرف'
                : isEn
                  ? 'Pending Verification'
                  : 'بانتظار التوثيق'}
              )
            </p>
          </div>
          <p className="text-xs font-bold text-[var(--bosla-accent)] tabular-nums">
            {isEn ? 'Monthly Payout Threshold: ' : 'الحد الأدنى للصرف الشهري: '}
            {formatNumber(data?.seller?.minPayoutAmount ?? 500)} {currencyLabel}
          </p>
        </div>

        {tab === 'overview' && (
          <div className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <BentoKpiCard
                value={`${formatNumber(summary.totalSalesEgp ?? 0)} ${currencyLabel}`}
                label={isEn ? 'Total Collected Sales' : 'إجمالي المبيعات المحصّلة'}
                delta={
                  isEn
                    ? `${formatNumber(summary.totalAttributedOrders ?? 0)} orders / ${formatNumber(summary.totalSoldCourses ?? 0)} courses`
                    : `${formatNumber(summary.totalAttributedOrders ?? 0)} طلبات / ${formatNumber(summary.totalSoldCourses ?? 0)} دورات`
                }
                icon={<ShoppingBag className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={`${formatNumber(summary.onHoldCommissionsEgp ?? 0)} ${currencyLabel}`}
                label={isEn ? 'On-Hold Commissions (14 days)' : 'عمولات قيد الانتظار (14 يوماً)'}
                deltaTone="warning"
                icon={<Clock className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={`${formatNumber((summary.eligibleCommissionsEgp ?? 0) + (summary.approvedCommissionsEgp ?? 0))} ${currencyLabel}`}
                label={isEn ? 'Eligible & Approved' : 'مؤهلة ومعتمدة للصرف'}
                delta={
                  isEn
                    ? `Approved: ${formatNumber(summary.approvedCommissionsEgp ?? 0)} ${currencyLabel}`
                    : `معتمدة: ${formatNumber(summary.approvedCommissionsEgp ?? 0)} ${currencyLabel}`
                }
                deltaTone="info"
                icon={<BadgeDollarSign className="h-5 w-5" />}
              />
              <BentoKpiCard
                value={`${formatNumber(summary.paidCommissionsEgp ?? 0)} ${currencyLabel}`}
                label={isEn ? 'Total Paid Commissions' : 'إجمالي العمولات المصروفة'}
                delta={
                  summary.openReversalDebitEgp > 0
                    ? isEn
                      ? `Reversal debit: ${formatNumber(summary.openReversalDebitEgp)} ${currencyLabel}`
                      : `مديونية عكس: ${formatNumber(summary.openReversalDebitEgp)} ${currencyLabel}`
                    : isEn
                      ? 'Healthy balance'
                      : 'رصيد سليم'
                }
                deltaTone={summary.openReversalDebitEgp > 0 ? 'danger' : 'success'}
                icon={<Wallet className="h-5 w-5" />}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <Card className="p-4">
                <p className="text-xs text-bosla-muted">
                  {isEn ? 'Eligible Commissions' : 'عمولات مؤهلة (ELIGIBLE)'}
                </p>
                <p className="text-xl font-semibold tabular-nums text-bosla-ink">
                  {formatNumber(summary.eligibleCommissionsEgp ?? 0)} {currencyLabel}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-bosla-muted">
                  {isEn ? 'Pending Settlements' : 'تسويات قيد الاعتماد / الصرف'}
                </p>
                <p className="text-xl font-semibold tabular-nums text-[var(--bosla-accent)]">
                  {formatNumber(summary.pendingPayoutsEgp ?? 0)} {currencyLabel}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-xs text-bosla-muted">
                  {isEn ? 'Reversed (Refunded)' : 'عمولات معكوسة (مستردة)'}
                </p>
                <p className="text-xl font-semibold tabular-nums text-[var(--bosla-status-danger)]">
                  {formatNumber(summary.reversedCommissionsEgp ?? 0)} {currencyLabel}
                </p>
              </Card>
            </div>
          </div>
        )}

        {tab === 'codes' && (
          <div className="grid gap-5 md:grid-cols-2">
            {(data?.codes || []).length === 0 ? (
              <EmptyNotice>
                {isEn ? 'No referral codes issued yet.' : 'لم تصدر لك أكواد إحالة بعد.'}
              </EmptyNotice>
            ) : (
              data.codes.map((c: any) => (
                <Card key={c.id} className="p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <span dir="ltr" className="text-xl font-mono font-extrabold text-[var(--bosla-accent)]">
                      {c.code}
                    </span>
                    <Badge tone={c.isActive ? 'success' : 'neutral'}>
                      {c.isActive ? (isEn ? 'Active' : 'نشط') : isEn ? 'Paused' : 'موقوف'}
                    </Badge>
                  </div>
                  <div
                    className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3 text-xs break-all text-bosla-ink"
                    dir="ltr"
                  >
                    {c.referralUrl}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={() => handleCopy(c.code, isEn ? 'code' : 'الكود')}
                    >
                      <Copy className="h-3.5 w-3.5" /> {isEn ? 'Copy Code' : 'نسخ الكود'}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopy(c.referralUrl, isEn ? 'referral link' : 'رابط الإحالة')}
                    >
                      <Copy className="h-3.5 w-3.5" /> {isEn ? 'Copy Link' : 'نسخ الرابط'}
                    </Button>
                    {c.qrSvg && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDownloadQr(c.code, c.qrSvg)}
                      >
                        <Download className="h-3.5 w-3.5" /> {isEn ? 'Download QR' : 'تحميل QR'}
                      </Button>
                    )}
                  </div>
                  {c.qrSvg && (
                    <div
                      className="inline-block rounded-xl border border-bosla-line bg-white p-2"
                      dangerouslySetInnerHTML={{ __html: c.qrSvg }}
                    />
                  )}
                  <p className="text-xs text-bosla-muted tabular-nums">
                    {isEn ? 'Uses: ' : 'مرات الاستخدام: '}
                    {formatNumber(c.usageCount ?? 0)}
                  </p>
                </Card>
              ))
            )}
          </div>
        )}

        {tab === 'orders' && (
          <Card className="p-5 overflow-x-auto">
            <h3 className="text-base font-extrabold text-bosla-ink mb-4">
              {isEn
                ? `Attributed Orders (${formatNumber(data?.orders?.length ?? 0)})`
                : `الطلبات المنسوبة لك (${formatNumber(data?.orders?.length ?? 0)})`}
            </h3>
            <DataTable className="text-sm text-start">
              <thead className="border-b border-bosla-line text-xs text-bosla-muted">
                <tr>
                  <th className="py-2 px-3">{isEn ? 'Order #' : 'رقم الطلب'}</th>
                  <th className="py-2 px-3">{isEn ? 'Code' : 'الكود'}</th>
                  <th className="py-2 px-3">{isEn ? 'Courses' : 'الكورسات'}</th>
                  <th className="py-2 px-3">{isEn ? 'Paid' : 'المحصّل'}</th>
                  <th className="py-2 px-3">{isEn ? 'Status' : 'الحالة'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-bosla-line/60">
                {(data?.orders || []).map((o: any) => {
                  const meta = getOrderStatusMeta(o.status, locale);
                  return (
                    <tr key={o.id}>
                      <td dir="ltr" className="py-3 px-3 font-mono text-[var(--bosla-accent)]">
                        {o.orderNumber}
                      </td>
                      <td dir="ltr" className="py-3 px-3 font-mono">
                        {o.sellerCodeSnapshot}
                      </td>
                      <td className="py-3 px-3">
                        <bdi>
                          {(o.items || [])
                            .map((i: any) =>
                              isEn && i.courseTitleSnapshotEn
                                ? i.courseTitleSnapshotEn
                                : i.courseTitleSnapshotAr,
                            )
                            .join(isEn ? ', ' : '، ')}
                        </bdi>
                      </td>
                      <td className="py-3 px-3 font-semibold tabular-nums">
                        {formatNumber(Number(o.paidAmount))} {currencyLabel}
                      </td>
                      <td className="py-3 px-3">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </Card>
        )}

        {tab === 'commissions' && (
          <Card className="p-5 overflow-x-auto">
            <h3 className="text-base font-extrabold text-bosla-ink mb-4">
              {isEn
                ? `Commissions Ledger (${formatNumber(data?.commissions?.length ?? 0)})`
                : `سجل العمولات التفصيلي (${formatNumber(data?.commissions?.length ?? 0)})`}
            </h3>
            <DataTable className="text-sm text-start">
              <thead className="border-b border-bosla-line text-xs text-bosla-muted">
                <tr>
                  <th className="py-2 px-3">{isEn ? 'Order' : 'الطلب'}</th>
                  <th className="py-2 px-3">{isEn ? 'Course' : 'الكورس'}</th>
                  <th className="py-2 px-3">{isEn ? 'Applied' : 'المطبّقة'}</th>
                  <th className="py-2 px-3">{isEn ? 'Reversed' : 'المعكوسة'}</th>
                  <th className="py-2 px-3">{isEn ? 'Net' : 'الصافي'}</th>
                  <th className="py-2 px-3">{isEn ? 'Eligible At (Cairo)' : 'الاستحقاق (القاهرة)'}</th>
                  <th className="py-2 px-3">{isEn ? 'Status' : 'الحالة'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-bosla-line/60">
                {(data?.commissions || []).map((c: any) => {
                  const meta = getCommissionStatusMeta(c.status, locale);
                  return (
                    <tr key={c.id}>
                      <td dir="ltr" className="py-3 px-3 font-mono text-[var(--bosla-accent)]">
                        {c.order?.orderNumber}
                      </td>
                      <td className="py-3 px-3">
                        <bdi>
                          {pick(c.course?.publishedVersion, 'title').text || c.course?.slug}
                        </bdi>
                      </td>
                      <td className="py-3 px-3 tabular-nums">
                        {formatNumber(Number(c.appliedAmount))} {currencyLabel}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-[var(--bosla-status-danger)]">
                        {formatNumber(Number(c.reversedAmount))} {currencyLabel}
                      </td>
                      <td className="py-3 px-3 font-semibold tabular-nums text-[var(--bosla-status-success)]">
                        {formatNumber(Number(c.netAmount))} {currencyLabel}
                      </td>
                      <td className="py-3 px-3 text-xs tabular-nums text-bosla-muted">
                        {formatDate(c.eligibleAt)}
                      </td>
                      <td className="py-3 px-3">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </Card>
        )}

        {tab === 'payouts' && (
          <Card className="p-5 overflow-x-auto">
            <h3 className="text-base font-extrabold text-bosla-ink mb-4">
              {isEn ? 'Monthly Settlement Statements & Payouts' : 'كشوف التسوية الشهرية وسجل الصرف'}
            </h3>
            <DataTable className="text-sm text-start">
              <thead className="border-b border-bosla-line text-xs text-bosla-muted">
                <tr>
                  <th className="py-2 px-3">{isEn ? 'Settlement #' : 'رقم التسوية'}</th>
                  <th className="py-2 px-3">{isEn ? 'Period' : 'الشهر'}</th>
                  <th className="py-2 px-3">{isEn ? 'Gross' : 'الإجمالي'}</th>
                  <th className="py-2 px-3">{isEn ? 'Reversal Deducted' : 'خصم عكس'}</th>
                  <th className="py-2 px-3">{isEn ? 'Net Payable' : 'صافي الصرف'}</th>
                  <th className="py-2 px-3">{isEn ? 'Status' : 'الحالة'}</th>
                  <th className="py-2 px-3">{isEn ? 'Details' : 'التفاصيل'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-bosla-line/60">
                {(data?.payouts || []).map((p: any) => {
                  const meta = getPayoutStatusMeta(p.status, locale);
                  return (
                    <tr key={p.id}>
                      <td dir="ltr" className="py-3 px-3 font-mono text-[var(--bosla-accent)]">
                        {p.settlementNumber}
                      </td>
                      <td dir="ltr" className="py-3 px-3 tabular-nums">
                        {p.periodYear}-{String(p.periodMonth).padStart(2, '0')}
                      </td>
                      <td className="py-3 px-3 tabular-nums">
                        {formatNumber(Number(p.grossCommissionAmount))} {currencyLabel}
                      </td>
                      <td className="py-3 px-3 tabular-nums text-[var(--bosla-status-danger)]">
                        {formatNumber(Number(p.reversalDebitDeducted))} {currencyLabel}
                      </td>
                      <td className="py-3 px-3 font-semibold tabular-nums text-[var(--bosla-status-success)]">
                        {formatNumber(Number(p.netPayableAmount))} {currencyLabel}
                      </td>
                      <td className="py-3 px-3">
                        <Badge tone={meta.tone}>{meta.label}</Badge>
                      </td>
                      <td className="py-3 px-3">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenPayoutDetail(p.id)}
                        >
                          <FileText className="h-3.5 w-3.5" /> {isEn ? 'Statement' : 'الكشف'}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </DataTable>
          </Card>
        )}

        {tab === 'materials' && (
          <div className="grid gap-4 md:grid-cols-2">
            {(data?.materials || []).map((m: any) => (
              <Card key={m.id} className="p-5 space-y-3">
                <Badge tone="info">{m.assetType}</Badge>
                <h3 className="font-extrabold text-bosla-ink">
                  <bdi>{pick(m, 'title').text || m.titleAr}</bdi>
                </h3>
                {m.descriptionAr && (
                  <p className="text-xs text-bosla-muted">
                    <bdi>{pick(m, 'description').text || m.descriptionAr}</bdi>
                  </p>
                )}
                {m.copyTextAr && (
                  <div className="rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-3 text-xs text-bosla-ink space-y-2">
                    <p>
                      <bdi>{m.copyTextAr}</bdi>
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleCopy(m.copyTextAr, isEn ? 'marketing copy' : 'النص التسويقي')}
                    >
                      <Copy className="h-3.5 w-3.5" /> {isEn ? 'Copy Text' : 'نسخ النص'}
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </div>
        )}

        {tab === 'notifications' && (
          <div className="space-y-3">
            {(data?.notifications || []).length === 0 ? (
              <EmptyNotice>
                {isEn ? 'No notifications right now.' : 'لا توجد إشعارات حالياً.'}
              </EmptyNotice>
            ) : (
              data.notifications.map((n: any) => (
                <Card key={n.id} className="p-4 flex justify-between items-start gap-3">
                  <div>
                    <p className="font-bold text-bosla-ink">
                      <bdi>{pick(n, 'title').text || n.titleAr}</bdi>
                    </p>
                    <p className="text-xs text-bosla-muted">
                      <bdi>{pick(n, 'body').text || n.bodyAr}</bdi>
                    </p>
                  </div>
                  <span className="text-[11px] tabular-nums text-bosla-muted shrink-0">
                    {formatDate(n.createdAt)}
                  </span>
                </Card>
              ))
            )}
          </div>
        )}
      </div>

      <NativeModal
        open={Boolean(selectedPayout)}
        onClose={() => setSelectedPayout(null)}
        title={
          selectedPayout
            ? isEn
              ? `Settlement Statement — ${selectedPayout.settlementNumber}`
              : `كشف تسوية — ${selectedPayout.settlementNumber}`
            : isEn
              ? 'Settlement Statement'
              : 'كشف التسوية'
        }
      >
        {selectedPayout && (
          <div className="space-y-4 text-sm text-bosla-ink">
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-bosla-line bg-[var(--bosla-surface-raised)] p-4 tabular-nums">
              <div>
                <p className="text-xs text-bosla-muted">
                  {isEn ? 'Gross Commissions' : 'إجمالي العمولات'}
                </p>
                <p className="font-semibold">
                  {formatNumber(Number(selectedPayout.grossCommissionAmount))} {currencyLabel}
                </p>
              </div>
              <div>
                <p className="text-xs text-bosla-muted">
                  {isEn ? 'Reversal Deduction' : 'خصم عكس العمولات'}
                </p>
                <p className="font-semibold text-[var(--bosla-status-danger)]">
                  {formatNumber(Number(selectedPayout.reversalDebitDeducted))} {currencyLabel}
                </p>
              </div>
              <div>
                <p className="text-xs text-bosla-muted">{isEn ? 'Net Payable' : 'صافي الصرف'}</p>
                <p className="font-semibold text-[var(--bosla-status-success)]">
                  {formatNumber(Number(selectedPayout.netPayableAmount))} {currencyLabel}
                </p>
              </div>
              <div>
                <p className="text-xs text-bosla-muted">
                  {isEn ? 'Transfer Reference' : 'مرجع التحويل'}
                </p>
                <p dir="ltr" className="font-mono">
                  {selectedPayout.transferReference || '—'}
                </p>
              </div>
            </div>
            {selectedPayout.notesAr && (
              <p className="text-xs text-bosla-muted">
                <bdi>{selectedPayout.notesAr}</bdi>
              </p>
            )}
            <div className="space-y-2">
              <p className="font-bold tabular-nums">
                {isEn
                  ? `Included Items (${formatNumber(selectedPayout.items?.length ?? 0)})`
                  : `البنود المدرجة (${formatNumber(selectedPayout.items?.length ?? 0)})`}
              </p>
              {selectedPayout.items?.map((it: any) => (
                <div
                  key={it.id}
                  className="flex justify-between rounded-lg border border-bosla-line p-2.5 text-xs"
                >
                  <span>
                    <span dir="ltr">{it.commission?.order?.orderNumber}</span> —{' '}
                    <bdi>
                      {pick(it.commission?.course?.publishedVersion, 'title').text ||
                        it.commission?.course?.slug}
                    </bdi>
                  </span>
                  <span className="font-semibold tabular-nums">
                    {formatNumber(Number(it.amount))} {currencyLabel}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </NativeModal>
    </DashboardShell>
  );
}
