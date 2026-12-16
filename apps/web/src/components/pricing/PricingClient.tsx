'use client';

import { m, useReducedMotion } from 'motion/react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, ShieldCheck, Tag } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { AlertBanner, Badge, Button, Card, EmptyNotice, inputClassName } from '@/components/ui/primitives';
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

function coveredPrograms(plan: PublicPlan) {
  const content = plan.includedContent;
  if (!content) return [];
  return [...content.courses.map(item => 'course:' + item.id),
    ...content.learningPaths.map(item => 'path:' + item.id),
    ...content.diplomas.map(item => 'diploma:' + item.id)].sort();
}

function savings(plan: PublicPlan, plans: PublicPlan[]) {
  if (plan.interval !== 'ANNUAL') return 0;
  const programs = coveredPrograms(plan);
  if (!programs.length) return 0;
  const matches = plans.filter(other => other.interval === 'MONTHLY' && other.currency === plan.currency &&
    coveredPrograms(other).join('|') === programs.join('|'));
  if (!matches.length) return 0;
  return Math.max(0, Math.min(...matches.map(other => other.priceCents)) * 12 - plan.priceCents);
}

export function PricingClient({
  plans,
  highlightedSlug,
}: {
  plans: PublicPlan[];
  highlightedSlug?: string;
}) {
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  const { user, isLoading: authLoading, refreshSession, requiresPasskeyEnrollment, pushToast } =
    useAuth();
  const { isEn, t, formatEgp, formatApiError } = useI18n();
  const ArrowIcon = isEn ? ArrowRight : ArrowLeft;
  const [busyPlanId, setBusyPlanId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [interest, setInterest] = useState('');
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

      {plans.length === 0 ? (
        <EmptyNotice>{isEn ? 'No membership plans are available right now.' : 'لا توجد باقات عضوية متاحة حاليًا.'}</EmptyNotice>
      ) : (
        <div className="space-y-7">
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold">{isEn ? 'Compare memberships' : 'قارن باقات العضوية'}</h2>
            <DropdownMenu.Root dir={isEn ? 'ltr' : 'rtl'} modal={false}>
              <DropdownMenu.Trigger className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-bosla-controlBorder bg-bosla-surface px-3 text-sm font-semibold text-bosla-ink hover:bg-bosla-surfaceHover">
                {isEn ? 'On this page' : 'أقسام الصفحة'} <ChevronDown aria-hidden="true" className="h-4 w-4" />
              </DropdownMenu.Trigger>
              <DropdownMenu.Content asChild align="end" sideOffset={6}>
                <m.div
                  initial={reducedMotion ? false : { opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="z-50 min-w-44 rounded-xl border border-bosla-line bg-bosla-surface p-1 text-sm text-bosla-ink shadow-lg"
                >
                {[
                  { href: '#membership-plans', label: isEn ? 'Membership plans' : 'الباقات والأسعار' },
                  { href: '#membership-payment', label: isEn ? 'Payment and promo codes' : 'الدفع وكوبونات الخصم' },
                  { href: '#membership-faq', label: isEn ? 'Frequently asked questions' : 'الأسئلة الشائعة' },
                ].map(({ href, label }) => (
                  <DropdownMenu.Item asChild key={href}>
                    <a className="block cursor-pointer rounded-md px-3 py-2 data-[highlighted]:bg-bosla-surfaceHover" href={href}>{label}</a>
                  </DropdownMenu.Item>
                ))}
                </m.div>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
          </div>
      {plans.length > 1 && (
        <details className="mx-auto max-w-4xl rounded-2xl border border-bosla-line bg-bosla-surface p-4 text-bosla-ink sm:p-6">
          <summary className="cursor-pointer font-bold">{isEn ? 'Compare plans by program' : 'قارن الباقات حسب البرنامج اللي عايزه'}</summary>
          <input className={inputClassName + ' my-4'} type="search" value={interest} onChange={e => setInterest(e.target.value)}
            aria-label={isEn ? 'Program name' : 'اسم البرنامج'} placeholder={isEn ? 'Course, path or diploma name' : 'اسم كورس أو مسار أو دبلومة'} />
          <div className="overflow-x-auto">
            <table className="w-full text-start text-sm">
              <thead><tr>{[isEn ? 'Plan' : 'الباقة', isEn ? 'Price' : 'السعر', isEn ? 'Courses' : 'كورسات', isEn ? 'Paths' : 'مسارات', isEn ? 'Diplomas' : 'دبلومات'].map(title =>
                <th className="whitespace-nowrap p-3 text-start" key={title}>{title}</th>)}</tr></thead>
              <tbody>{plans.map(plan => {
                const items = plan.includedContent;
                const names = [...(items?.courses ?? []).map(c => c.publishedVersion), ...(items?.learningPaths ?? []), ...(items?.diplomas ?? [])];
                const match = names.some(item => [item?.titleAr, item?.titleEn].some(name => name?.toLowerCase().includes(interest.trim().toLowerCase())));
                return (
                  <tr key={plan.id} className="border-t border-bosla-line">
                    <th className="min-w-40 p-3 text-start">
                      <a className="text-bosla-tealText underline" href={`#plan-${plan.id}`}>{isEn ? plan.nameEn || plan.nameAr : plan.nameAr}</a>
                      {interest.trim() && <span className="mt-1 block text-xs text-bosla-muted">
                        {match ? (isEn ? 'Included' : 'البرنامج مشمول') : (isEn ? 'No match listed' : 'لا يوجد تطابق بالقائمة')}
                      </span>}
                    </th>
                    <td className="whitespace-nowrap p-3">{formatEgp(planPreviews[plan.id]?.finalAmountCents ?? plan.priceCents)}</td>
                    <td className="p-3">{items?.courses.length ?? '—'}</td><td className="p-3">{items?.learningPaths.length ?? '—'}</td><td className="p-3">{items?.diplomas.length ?? '—'}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        </details>
      )}
      <div id="membership-plans" className="scroll-mt-28 grid gap-5 md:grid-cols-2 max-w-4xl mx-auto">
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

          const annualSaving = !Object.keys(planPreviews).length ? savings(plan, plans) : 0;
          const planTitle = isEn ? plan.nameEn || plan.nameAr : plan.nameAr;
          const planDesc = isEn ? plan.descriptionEn || plan.descriptionAr : plan.descriptionAr;

          return (
            <div
              key={plan.id}
              id={`plan-${plan.id}`}
              data-testid={`pricing-card-${plan.id}`}
              data-highlighted={isHighlighted ? 'true' : 'false'}
              className={`flex scroll-mt-28 flex-col justify-between rounded-2xl p-7 ${
                isHighlighted
                  ? 'border-2 border-bosla-borderActive bg-bosla-surface text-bosla-ink'
                  : 'border border-bosla-line bg-bosla-surface text-bosla-ink'
              }`}
            >
              <div className="relative">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <Badge tone={plan.interval === 'ANNUAL' ? 'purple' : 'info'}>
                    {(isEn ? plan.discountLabelEn || plan.discountLabelAr : plan.discountLabelAr) ||
                      (plan.interval === 'ANNUAL'
                        ? isEn
                          ? 'Annual plan'
                          : 'خطة سنوية'
                        : isEn
                          ? 'Monthly Plan'
                          : 'خطة شهرية')}
                  </Badge>
                </div>

                <h2 className="text-2xl font-extrabold text-bosla-ink">{planTitle}</h2>
                <p className="mt-2 text-base leading-[1.7] text-bosla-muted">{planDesc}</p>

                {annualSaving > 0 && <p className="mt-3 text-sm font-bold text-bosla-tealText">
                  {isEn ? `Save ${formatEgp(annualSaving)} over 12 monthly payments for the same programs` :
                    `وفّر ${formatEgp(annualSaving)} مقارنة بدفع ١٢ شهر لنفس البرامج`}
                </p>}
                <div className="mt-6 flex flex-wrap items-baseline gap-2 border-y border-bosla-line py-4 tabular-nums">
                  <span className="text-4xl font-extrabold text-bosla-ink">
                    {formatEgp(planPreviews[plan.id]?.finalAmountCents ?? plan.priceCents)}
                  </span>
                  <span className="text-sm font-bold text-bosla-tealText">
                    / {plan.interval === 'ANNUAL' ? (isEn ? 'Full Year' : 'سنة كاملة') : isEn ? 'Month' : 'شهر'}
                  </span>
                  {planPreviews[plan.id] ? (
                    <span className="text-sm line-through ms-2 text-bosla-success">
                      {formatEgp(plan.priceCents)}
                    </span>
                  ) : plan.compareAtPriceCents && plan.compareAtPriceCents > plan.priceCents ? (
                    <span className="text-sm line-through ms-2 text-bosla-muted">
                      {formatEgp(plan.compareAtPriceCents)}
                    </span>
                  ) : null}
                </div>

                <ul className="mt-5 space-y-2.5 text-sm sm:text-base text-bosla-ink">
                  {features.map((feat, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-1 text-bosla-success" />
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
                  loading={busyPlanId === plan.id}
                  disabled={authLoading || (Boolean(user) && (Boolean(busyPlanId) || hasNoneAvailable))}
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
              </div>
            </div>
          );
        })}
      </div>

      <Card id="membership-payment" className="scroll-mt-28 max-w-4xl mx-auto p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-extrabold text-bosla-ink">
          <Tag className="h-4 w-4 text-bosla-tealText" />
          <span>{isEn ? 'Have a membership promo code?' : 'هل لديك كوبون خصم للعضوية؟'}</span>
        </div>
        <div className="flex items-center gap-2 flex-1 min-w-[220px]">
          <input
            aria-label={isEn ? 'Membership coupon' : 'كوبون خصم العضوية'}
            dir="ltr"
            data-testid="pricing-coupon-input"
            className={`${inputClassName} py-1.5 text-xs`}
            placeholder="PLAN20"
            value={couponCode}
            onChange={(e) => {
              setCouponCode(e.target.value);
              setPlanPreviews({});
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
          <p className="w-full text-xs font-extrabold text-bosla-success">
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

          <p className="mx-auto flex max-w-4xl items-center gap-2 text-sm text-bosla-muted">
            <ShieldCheck aria-hidden="true" className="h-4 w-4 shrink-0 text-bosla-tealText" />
            {isEn ? 'Your membership starts after payment is confirmed.' : 'عضويتك بتبدأ بعد تأكيد الدفع.'}
          </p>
        </div>
      )}

      {/* Included Content Preview */}
      {plans.map(plan => plan.includedContent && (
        <Card key={plan.id} className="scroll-reveal-up p-6 max-w-4xl mx-auto">
          <h3 className="text-base font-extrabold text-bosla-ink mb-4">
            {isEn ? `Included in ${plan.nameEn || plan.nameAr}` : `المحتوى المشمول في ${plan.nameAr}`}
          </h3>
          <div className="grid gap-4 sm:grid-cols-3 text-sm">
            <div className="rounded-xl border border-bosla-line bg-bosla-deep p-4">
              <p className="font-extrabold text-bosla-tealText mb-2">
                {t('nav.courses')} ({plan.includedContent.courses.length})
              </p>
              <ul className="space-y-1.5 text-bosla-muted">
                {plan.includedContent.courses.map((c) => (
                  <li key={c.id}>
                    <Link href={`/courses/${c.slug}`} className="hover:text-bosla-tealText hover:underline font-bold">
                      • {(isEn ? c.publishedVersion?.titleEn || c.publishedVersion?.titleAr : c.publishedVersion?.titleAr) || c.slug}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-bosla-line bg-bosla-deep p-4">
              <p className="font-extrabold text-bosla-tealText mb-2">
                {t('nav.learningPaths')} ({plan.includedContent.learningPaths.length})
              </p>
              <ul className="space-y-1.5 text-bosla-muted">
                {plan.includedContent.learningPaths.map((p) => (
                  <li key={p.id}>
                    <Link
                      href={`/learning-paths/${p.slug}`}
                      className="hover:text-bosla-tealText hover:underline font-bold"
                    >
                      • {isEn ? p.titleEn || p.titleAr : p.titleAr}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-bosla-line bg-bosla-deep p-4">
              <p className="font-extrabold text-bosla-tealText mb-2">
                {t('nav.diplomas')} ({plan.includedContent.diplomas.length})
              </p>
              <ul className="space-y-1.5 text-bosla-muted">
                {plan.includedContent.diplomas.map((d) => (
                  <li key={d.id}>
                    <Link href={`/diplomas/${d.slug}`} className="hover:text-bosla-tealText hover:underline font-bold">
                      • {isEn ? d.titleEn || d.titleAr : d.titleAr}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Card>
      ))}
      <section id="membership-faq" className="mx-auto max-w-4xl scroll-mt-28 space-y-3">
        <h2 className="text-xl font-bold">{isEn ? 'Membership FAQs' : 'أسئلة شائعة عن العضوية'}</h2>
        <details className="rounded-xl border border-bosla-line bg-bosla-surface p-4">
          <summary className="cursor-pointer font-semibold">{isEn ? 'Does membership include every course?' : 'هل العضوية بتشمل كل الكورسات؟'}</summary>
          <p className="mt-2 text-sm text-bosla-muted">{isEn ? 'Each plan unlocks the content listed as included. Courses marked for individual purchase are bought separately.' : 'كل باقة بتفتح المحتوى المشمول فيها. الكورس اللي عليه شراء منفرد بيتشترى بشكل منفصل.'}</p>
        </details>
        <details className="rounded-xl border border-bosla-line bg-bosla-surface p-4">
          <summary className="cursor-pointer font-semibold">{isEn ? 'When can I start learning?' : 'إمتى أقدر أبدأ التعلّم؟'}</summary>
          <p className="mt-2 text-sm text-bosla-muted">{isEn ? 'Once payment is confirmed, open your learner dashboard to find the content available to your account.' : 'بعد تأكيد الدفع، افتح لوحة المتدرب عشان تلاقي المحتوى المتاح لحسابك.'}</p>
        </details>
      </section>
    </div>
  );
}
