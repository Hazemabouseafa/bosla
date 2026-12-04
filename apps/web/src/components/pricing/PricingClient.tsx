'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, ShieldCheck, Tag } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { AlertBanner, Badge, Button, Card, inputClassName } from '@/components/ui/primitives';
import {
  PaymentGatewaySelector,
  useAvailablePaymentGateways,
} from '@/components/checkout/PaymentGatewaySelector';

export interface PublicPlan {
  id: string;
  slug: string;
  nameAr: string;
  nameEn?: string | null;
  descriptionAr: string;
  descriptionEn?: string | null;
  interval: 'MONTHLY' | 'ANNUAL';
  priceCents: number;
  compareAtPriceCents?: number | null;
  discountLabelAr?: string | null;
  discountLabelEn?: string | null;
  currency: string;
  includedContent?: {
    courses: Array<{
      id: string;
      slug: string;
      publishedVersion?: { titleAr: string; titleEn?: string | null } | null;
    }>;
    learningPaths: Array<{ id: string; slug: string; titleAr: string; titleEn?: string | null }>;
    diplomas: Array<{ id: string; slug: string; titleAr: string; titleEn?: string | null }>;
  };
}

export function PricingClient({
  plans,
  highlightedSlug,
}: {
  plans: PublicPlan[];
  highlightedSlug?: string;
}) {
  const router = useRouter();
  const { user, isLoading: authLoading, refreshSession, requiresPasskeyEnrollment, pushToast } =
    useAuth();
  const { isEn, t, formatEgp, formatApiError } = useI18n();
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [planPreviews, setPlanPreviews] = useState<
    Record<string, { discountCents: number; finalAmountCents: number; couponCode: string }>
  >({});
  const [previewBusy, setPreviewBusy] = useState(false);
  const {
    loading: gatewaysLoading,
    gateways: activeGateways,
    selectedGateway,
    setSelectedGateway,
    hasNoneAvailable,
  } = useAvailablePaymentGateways();

  const handlePreviewPlanCoupon = async () => {
    setError(null);
    if (!couponCode.trim()) {
      setPlanPreviews({});
      return;
    }
    const activeUser = user ?? (authLoading ? await refreshSession().catch(() => null) : null);
    if (!activeUser) {
      router.push('/login?next=/pricing');
      return;
    }
    setPreviewBusy(true);
    try {
      const nextMap: Record<string, any> = {};
      for (const p of plans) {
        try {
          const res = await apiFetch<any>('/memberships/checkout/preview', {
            method: 'POST',
            body: JSON.stringify({ planId: p.id, couponCode: couponCode.trim() }),
          });
          if (res?.discountCents > 0) {
            nextMap[p.id] = {
              discountCents: res.discountCents,
              finalAmountCents: res.finalAmountCents,
              couponCode: res.couponCode,
            };
          }
        } catch {
          // coupon might apply only to a specific plan
        }
      }
      if (Object.keys(nextMap).length === 0) {
        setError(
          isEn
            ? 'Invalid coupon code or not applicable to membership plans'
            : 'كوبون الخصم غير صالح أو لا ينطبق على خطط العضوية',
        );
        setPlanPreviews({});
      } else {
        setPlanPreviews(nextMap);
        pushToast(isEn ? 'Membership discount applied' : 'تم احتساب خصم العضوية بنجاح', 'success');
      }
    } finally {
      setPreviewBusy(false);
    }
  };

  const handleSubscribe = async (plan: PublicPlan) => {
    setError(null);
    const activeUser = user ?? (authLoading ? await refreshSession().catch(() => null) : null);
    if (!activeUser) {
      router.push(`/login?next=${encodeURIComponent(`/pricing?plan=${plan.slug}`)}`);
      return;
    }
    if (requiresPasskeyEnrollment) {
      router.push('/security/passkey-setup');
      return;
    }
    setBusyPlanId(plan.id);
    const planLabel = isEn ? plan.nameEn || plan.nameAr : plan.nameAr;
    try {
      const res = await apiFetch<{
        merchantOrderId: string;
        mode: string;
        checkoutUrl: string;
        amountCents: number;
      }>('/memberships/checkout', {
        method: 'POST',
        body: JSON.stringify({
          planId: plan.id,
          couponCode: couponCode.trim() || undefined,
          gateway: selectedGateway,
          locale: isEn ? 'en' : 'ar',
        }),
      });
      pushToast(isEn ? 'Payment session initialized' : 'تم تجهيز طلب الدفع الإلكتروني', 'info');
      if (res.mode === 'SANDBOX' || res.checkoutUrl?.startsWith('/')) {
        router.push(
          res.checkoutUrl ||
            `/membership/sandbox-checkout?merchantOrderId=${encodeURIComponent(
              res.merchantOrderId,
            )}&amountCents=${res.amountCents}&planName=${encodeURIComponent(planLabel)}`,
        );
      } else {
        window.location.href = res.checkoutUrl;
      }
    } catch (err: any) {
      setError(formatApiError(err?.code, err?.message));
    } finally {
      setBusyPlanId(null);
    }
  };

  return (
    <div className="space-y-8">
      {error && <AlertBanner tone="danger">{error}</AlertBanner>}

      <Card className="max-w-xl mx-auto p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-extrabold text-[#EEF0FF]">
          <Tag className="h-4 w-4 text-[#C084FC]" />
          <span>{isEn ? 'Have a membership promo code?' : 'هل لديك كوبون خصم للعضوية؟'}</span>
        </div>
        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
          <input
            dir="ltr"
            data-testid="pricing-coupon-input"
            className={`${inputClassName} py-1.5 text-xs`}
            placeholder="PLAN20"
            value={couponCode}
            onChange={(e) => {
              setCouponCode(e.target.value);
              if (!e.target.value.trim()) setPlanPreviews({});
            }}
          />
          <Button
            type="button"
            data-testid="pricing-coupon-apply-btn"
            variant="outline"
            size="sm"
            disabled={previewBusy || authLoading || !couponCode.trim()}
            onClick={() => void handlePreviewPlanCoupon()}
          >
            {previewBusy ? (isEn ? 'Checking...' : 'تحقق...') : t('common.apply')}
          </Button>
        </div>
        {Object.values(planPreviews)[0]?.couponCode && (
          <p className="w-full text-xs font-extrabold text-[#77E2B5]">
            {isEn
              ? `Coupon ${Object.values(planPreviews)[0]?.couponCode} applied — prices updated below.`
              : `تم تطبيق الكوبون ${Object.values(planPreviews)[0]?.couponCode} بنجاح — تم تحديث الأسعار أدناه.`}
          </p>
        )}
      </Card>

      {(activeGateways.length > 1 || hasNoneAvailable) && (
        <div className="max-w-xl mx-auto">
          <PaymentGatewaySelector
            gateways={activeGateways}
            selectedGateway={selectedGateway}
            onSelectGateway={setSelectedGateway}
            loading={gatewaysLoading}
          />
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2 max-w-4xl mx-auto">
        {plans.map((plan) => {
          const isHighlighted = highlightedSlug
            ? plan.slug === highlightedSlug ||
              plan.id === highlightedSlug ||
              (plan as any).code === highlightedSlug
            : plan.interval === 'ANNUAL';
          const includedCount =
            (plan.includedContent?.courses?.length ?? 0) +
            (plan.includedContent?.learningPaths?.length ?? 0) +
            (plan.includedContent?.diplomas?.length ?? 0);

          const features = isEn
            ? [
                includedCount > 0
                  ? `Automatically unlocks ${plan.includedContent?.courses?.length ?? 0} courses, ${plan.includedContent?.learningPaths?.length ?? 0} learning paths, and ${plan.includedContent?.diplomas?.length ?? 0} diplomas`
                  : 'Full access to all included courses and learning paths',
                'Downloadable PDF & Excel operational checklists',
                'Interactive quizzes & official QR-verified completion and competency certificates',
                'Access to subscriber Q&A community and course discussion spaces',
              ]
            : [
                includedCount > 0
                  ? `تفتح تلقائياً ${plan.includedContent?.courses?.length ?? 0} كورسات و${plan.includedContent?.learningPaths?.length ?? 0} مسار و${plan.includedContent?.diplomas?.length ?? 0} دبلومة`
                  : 'وصول كامل لجميع الكورسات والمسارات المشمولة بالعضوية',
                'تحميل المرفقات والملفات التشغيلية PDF و Excel',
                'الاختبارات التفاعلية والشهادات الرسمية (شهادة الحضور + طلب شهادة الكفاءة)',
                'وصول لمجتمع المشتركين العام للأسئلة والأجوبة بالإضافة لمجتمعات الكورسات',
              ];

          const planTitle = isEn ? plan.nameEn || plan.nameAr : plan.nameAr;
          const planDesc = isEn ? plan.descriptionEn || plan.descriptionAr : plan.descriptionAr;

          return (
            <div
              key={plan.id}
              data-testid={`pricing-card-${plan.id}`}
              data-highlighted={isHighlighted ? 'true' : 'false'}
              className={`scroll-reveal-zoom bosla-card-hover flex flex-col justify-between rounded-2xl p-7 ${
                isHighlighted
                  ? 'relative overflow-hidden border border-[#C084FC]/60 bg-[#18266E] text-[#EEF0FF]'
                  : 'border border-[#22307A] bg-[#0F1A4A] text-[#EEF0FF]'
              }`}
            >
              <div className="relative">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <Badge tone={plan.interval === 'ANNUAL' ? 'purple' : 'info'}>
                    {(isEn ? plan.discountLabelEn || plan.discountLabelAr : plan.discountLabelAr) ||
                      (plan.interval === 'ANNUAL'
                        ? isEn
                          ? 'Best Annual Value'
                          : 'أفضل قيمة سنوية'
                        : isEn
                          ? 'Monthly Plan'
                          : 'خطة شهرية')}
                  </Badge>
                  <span className="text-xs sm:text-sm font-bold text-[#C084FC]">
                    {isEn ? 'Secure Online Checkout' : 'دفع إلكتروني آمن'}
                  </span>
                </div>

                <h2 className="text-2xl font-extrabold text-[#EEF0FF]">{planTitle}</h2>
                <p className="mt-2 text-base leading-[1.7] text-[#A9B1E0]">{planDesc}</p>

                <div className="mt-6 flex items-baseline gap-2 border-y border-[#22307A] py-4 tabular-nums">
                  <span className="text-4xl font-extrabold text-[#EEF0FF]">
                    {formatEgp(planPreviews[plan.id]?.finalAmountCents ?? plan.priceCents)}
                  </span>
                  <span className="text-sm font-bold text-[#C084FC]">
                    / {plan.interval === 'ANNUAL' ? (isEn ? 'Full Year' : 'سنة كاملة') : isEn ? 'Month' : 'شهر'}
                  </span>
                  {planPreviews[plan.id] ? (
                    <span className="text-sm line-through ms-2 text-[#77E2B5]">
                      {formatEgp(plan.priceCents)}
                    </span>
                  ) : plan.compareAtPriceCents && plan.compareAtPriceCents > plan.priceCents ? (
                    <span className="text-sm line-through ms-2 text-[#A9B1E0]">
                      {formatEgp(plan.compareAtPriceCents)}
                    </span>
                  ) : null}
                </div>

                <ul className="mt-5 space-y-2.5 text-sm sm:text-base text-[#EEF0FF]">
                  {features.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-1 text-[#77E2B5]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="relative mt-8 space-y-3">
                <Button
                  variant={isHighlighted ? 'primary' : 'outline'}
                  size="lg"
                  className="w-full"
                  disabled={authLoading || busyPlanId === plan.id || hasNoneAvailable}
                  onClick={() => handleSubscribe(plan)}
                >
                  {busyPlanId === plan.id
                    ? isEn
                      ? 'Redirecting to checkout...'
                      : 'جاري تحويلك لبوابة الدفع...'
                    : `${isEn ? 'Subscribe to' : 'اشترك في'} ${planTitle} (${formatEgp(
                        planPreviews[plan.id]?.finalAmountCents ?? plan.priceCents,
                      )})`}
                  <ArrowIcon className="h-4 w-4" />
                </Button>
                <p className="text-center text-xs sm:text-sm flex items-center justify-center gap-1.5 text-[#A9B1E0]">
                  <ShieldCheck className="h-4 w-4 text-[#8CA2FF]" />
                  {isEn
                    ? 'Instant access activation after payment — manual renewal without surprise auto-charges'
                    : 'تفعيل فوري للصلاحية بعد السداد — تجديد يدوي عند انتهاء المدة دون خصم تلقائي'}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Included Content Preview */}
      {plans[0]?.includedContent && (
        <Card className="scroll-reveal-up p-6 max-w-4xl mx-auto">
          <h3 className="text-base font-extrabold text-[#EEF0FF] mb-4">
            {isEn ? 'Currently Included in Membership Plans' : 'المحتوى المشمول حالياً ضمن باقات العضوية'}
          </h3>
          <div className="grid gap-4 sm:grid-cols-3 text-sm">
            <div className="rounded-xl border border-[#22307A] bg-[#0B1440] p-4">
              <p className="font-extrabold text-[#8CA2FF] mb-2">
                {t('nav.courses')} ({plans[0].includedContent.courses.length})
              </p>
              <ul className="space-y-1.5 text-[#A9B1E0]">
                {plans[0].includedContent.courses.map((c) => (
                  <li key={c.id}>
                    <Link href={`/courses/${c.slug}`} className="hover:text-[#8CA2FF] hover:underline font-bold">
                      • {(isEn ? c.publishedVersion?.titleEn || c.publishedVersion?.titleAr : c.publishedVersion?.titleAr) || c.slug}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-[#22307A] bg-[#0B1440] p-4">
              <p className="font-extrabold text-[#8CA2FF] mb-2">
                {t('nav.learningPaths')} ({plans[0].includedContent.learningPaths.length})
              </p>
              <ul className="space-y-1.5 text-[#A9B1E0]">
                {plans[0].includedContent.learningPaths.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/learning-paths/${p.slug}`}
                      className="hover:text-[#8CA2FF] hover:underline font-bold"
                    >
                      • {isEn ? p.titleEn || p.titleAr : p.titleAr}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-[#22307A] bg-[#0B1440] p-4">
              <p className="font-extrabold text-[#8CA2FF] mb-2">
                {t('nav.diplomas')} ({plans[0].includedContent.diplomas.length})
              </p>
              <ul className="space-y-1.5 text-[#A9B1E0]">
                {plans[0].includedContent.diplomas.map((d) => (
                  <li key={d.id}>
                    <Link href={`/diplomas/${d.slug}`} className="hover:text-[#8CA2FF] hover:underline font-bold">
                      • {isEn ? d.titleEn || d.titleAr : d.titleAr}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
