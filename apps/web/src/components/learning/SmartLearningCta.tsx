'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Award,
  Bookmark,
  CheckCircle2,
  CreditCard,
  Lock,
  PlayCircle,
  ShoppingCart,
  Tag,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  addGuestCartItem,
  isInGuestWishlist,
  toggleGuestWishlistItem,
} from '@/lib/guest-commerce';
import { Button, inputClassName } from '@/components/ui/primitives';
import {
  PaymentGatewaySelector,
  useAvailablePaymentGateways,
} from '@/components/checkout/PaymentGatewaySelector';

export function SmartLearningCta({
  kind,
  targetId,
  slug,
  titleAr,
  titleEn,
  thumbnailUrl,
  isFree,
  priceCents = 0,
  compareAtPriceCents,
  includedInMembership = true,
  allowIndividualPurchase = true,
  firstCourseSlug,
  communityEnabled = true,
  market = 'eg',
}: {
  kind: 'course' | 'path' | 'diploma';
  targetId: string;
  slug: string;
  titleAr?: string;
  titleEn?: string | null;
  thumbnailUrl?: string | null;
  isFree?: boolean;
  priceCents?: number;
  compareAtPriceCents?: number | null;
  includedInMembership?: boolean;
  allowIndividualPurchase?: boolean;
  firstCourseSlug?: string | null;
  communityEnabled?: boolean;
  market?: 'eg' | 'international';
}) {
  const router = useRouter();
  const { user, isLoading: authLoading, pushToast } = useAuth();
  const { isEn, formatEgp, formatApiError, t } = useI18n();
  const {
    loading: gatewaysLoading,
    gateways: activeGateways,
    selectedGateway,
    setSelectedGateway,
    hasNoneAvailable,
  } = useAvailablePaymentGateways();
  const [activeSubscriber, setActiveSubscriber] = useState<string | null>(null);
  const [hasAccess, setHasAccess] = useState(Boolean(isFree));
  const [buying, setBuying] = useState(false);
  const [addingCart, setAddingCart] = useState(false);
  const [inWishlist, setInWishlist] = useState(false);
  const [togglingWish, setTogglingWish] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [couponPreview, setCouponPreview] = useState<{
    discountCents: number;
    finalAmountCents: number;
    couponCode: string;
  } | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);

  useEffect(() => {
    if (isFree) {
      setHasAccess(true);
      return;
    }
    if (!user) {
      setHasAccess(false);
      return;
    }
    if (user.role === 'ADMIN' || user.role === 'INSTRUCTOR') {
      setHasAccess(true);
      return;
    }
    let cancelled = false;
    apiFetch<any>('/memberships/me')
      .then((res) => {
        if (cancelled) return;
        setActiveSubscriber(res?.activeSubscription ? user.id : null);
        const directMatched =
          kind === 'course'
            ? res?.directPurchases?.some((p: any) => p.courseId === targetId) ||
              res?.entitledCourseIds?.includes(targetId)
            : kind === 'path'
              ? res?.entitledPathIds?.includes(targetId)
              : res?.entitledDiplomaIds?.includes(targetId);
        if (!includedInMembership) {
          const boughtDirect = (res?.directPurchases ?? []).some((p: any) =>
            kind === 'course'
              ? p.courseId === targetId
              : kind === 'path'
                ? p.learningPathId === targetId
                : p.diplomaId === targetId,
          );
          setHasAccess(Boolean(boughtDirect || directMatched));
          return;
        }
        setHasAccess(Boolean(directMatched));
      })
      .catch(() => {
        if (!cancelled) setHasAccess(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.role, kind, targetId, isFree, includedInMembership]);

  const targetType =
    kind === 'course' ? 'COURSE' : kind === 'path' ? 'LEARNING_PATH' : 'DIPLOMA';

  useEffect(() => {
    if (!user) {
      setInWishlist(isInGuestWishlist(targetType, targetId));
      return;
    }
    apiFetch<any[]>('/commerce/wishlist')
      .then((list) => {
        if (!Array.isArray(list)) return;
        const found = list.some(
          (w) =>
            w.targetType === targetType &&
            (w.courseId === targetId || w.learningPathId === targetId || w.diplomaId === targetId),
        );
        setInWishlist(found);
      })
      .catch(() => {});
  }, [user, targetType, targetId]);

  const handleToggleWishlist = async () => {
    if (!user) {
      const added = toggleGuestWishlistItem({
        targetType,
        targetId,
        titleAr: titleAr || slug,
        titleEn: titleEn || undefined,
        slug,
        priceCents,
        thumbnailUrl,
      });
      setInWishlist(added);
      pushToast(
        added
          ? isEn
            ? 'Saved to temporary wishlist'
            : 'تم الحفظ في قائمة الرغبات المؤقتة'
          : isEn
            ? 'Removed from wishlist'
            : 'تمت الإزالة من قائمة الرغبات',
        'info',
      );
      return;
    }
    setTogglingWish(true);
    try {
      const res = await apiFetch<any>('/commerce/wishlist/toggle', {
        method: 'POST',
        body: JSON.stringify({ targetType, targetId }),
      });
      const added = Boolean(res?.saved ?? res?.inWishlist ?? !inWishlist);
      setInWishlist(added);
      pushToast(
        added
          ? isEn
            ? 'Saved to wishlist'
            : 'تم الحفظ في المفضلة'
          : isEn
            ? 'Removed from wishlist'
            : 'تمت الإزالة من المفضلة',
        'success',
      );
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Failed to update wishlist' : 'تعذر تحديث قائمة الرغبات'),
        ),
        'error',
      );
    } finally {
      setTogglingWish(false);
    }
  };

  const handleApplyCoupon = async () => {
    if (!couponCode.trim()) {
      setCouponPreview(null);
      return;
    }
    if (!user) {
      const nextUrl =
        kind === 'course'
          ? `/courses/${slug}`
          : kind === 'path'
            ? `/learning-paths/${slug}`
            : `/diplomas/${slug}`;
      router.push(`/login?next=${encodeURIComponent(nextUrl)}`);
      return;
    }
    setCheckingCoupon(true);
    try {
      const res = await apiFetch<any>('/memberships/checkout-item/preview', {
        method: 'POST',
        body: JSON.stringify({
          targetType,
          targetId,
          couponCode: couponCode.trim(),
        }),
      });
      if (res?.discountCents > 0) {
        setCouponPreview({
          discountCents: res.discountCents,
          finalAmountCents: res.finalAmountCents,
          couponCode: res.couponCode || couponCode.trim(),
        });
        pushToast(
          isEn ? 'Discount coupon applied successfully' : 'تم تطبيق كوبون الخصم بنجاح',
          'success',
        );
      } else {
        setCouponPreview(null);
      }
    } catch (err: any) {
      setCouponPreview(null);
      pushToast(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn ? 'Coupon is not valid for this item' : 'كوبون الخصم غير صالح لهذا المحتوى'),
        ),
        'error',
      );
    } finally {
      setCheckingCoupon(false);
    }
  };

  const internationalCourse = kind === 'course' && market === 'international';

  const handleDirectPurchase = async () => {
    if (buying || authLoading) return;
    if (!user) {
      const nextUrl =
        kind === 'course'
          ? `/courses/${slug}`
          : kind === 'path'
            ? `/learning-paths/${slug}`
            : `/diplomas/${slug}`;
      router.push(`/login?next=${encodeURIComponent(nextUrl)}`);
      return;
    }
    setBuying(true);
    try {
      const res = await apiFetch<{ checkoutUrl: string }>(internationalCourse ? '/commerce/orders' : '/memberships/checkout-item', {
        method: 'POST',
        body: JSON.stringify(internationalCourse ? {
          market: 'international',
          courseIds: [targetId],
          paymentMethod: 'GEIDEA',
          expectedTotalCents: priceCents,
          locale: isEn ? 'en' : 'ar',
        } : {
          targetType,
          targetId,
          couponCode: couponCode.trim() || undefined,
          gateway: selectedGateway,
          locale: isEn ? 'en' : 'ar',
        }),
      });
      if (!res?.checkoutUrl) {
        throw new Error(isEn ? 'Checkout link unavailable.' : 'تعذّر الحصول على رابط الدفع.');
      }
      if (res.checkoutUrl.startsWith('/')) {
        router.push(res.checkoutUrl);
      } else {
        window.location.assign(res.checkoutUrl);
      }
    } catch (err: any) {
      pushToast(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Failed to start checkout' : 'تعذر بدء عملية الدفع الإلكتروني'),
        ),
        'error',
      );
    } finally {
      setBuying(false);
    }
  };

  const handleAddToCart = async () => {
    if (!user) {
      addGuestCartItem({
        targetType: 'COURSE',
        targetId,
        titleAr: titleAr || slug,
        titleEn: titleEn || undefined,
        slug,
        priceCents,
        thumbnailUrl,
      });
      pushToast(
        isEn
          ? 'Saved to temporary cart — sign in to complete purchase'
          : 'تم حفظ الكورس في سلتك المؤقتة — سجّل دخولك عند إتمام الشراء',
        'success',
      );
      router.push('/cart');
      return;
    }
    setAddingCart(true);
    try {
      await apiFetch('/commerce/cart/items', {
        method: 'POST',
        body: JSON.stringify({ courseId: targetId }),
      });
      pushToast(
        isEn ? 'Course added to shopping cart' : 'تمت إضافة الكورس إلى سلة المشتريات',
        'success',
      );
      router.push('/cart');
    } catch (err: any) {
      pushToast(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to add to cart' : 'تعذر الإضافة للسلة')),
        'error',
      );
    } finally {
      setAddingCart(false);
    }
  };

  const canBuyStandalone = !isFree && allowIndividualPurchase && Number(priceCents) > 0;
  const effectivePriceCents = couponPreview?.finalAmountCents ?? priceCents;

  const couponBar = canBuyStandalone && !hasAccess && (
    <div className="flex flex-wrap items-center gap-2 pt-1 max-w-md">
      <div className="relative min-w-0 basis-full">
        <input
          dir="ltr"
          data-testid={`direct-coupon-input-${kind}`}
          className={`${inputClassName} py-1.5 text-xs`}
          placeholder={isEn ? 'Coupon code (optional)' : 'كود خصم (اختياري)'}
          value={couponCode}
          onChange={(e) => {
            setCouponCode(e.target.value);
            setCouponPreview(null);
          }}
        />
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={checkingCoupon || !couponCode.trim()}
        onClick={() => void handleApplyCoupon()}
      >
        <Tag className="h-3.5 w-3.5" />
        {checkingCoupon ? (isEn ? 'Checking...' : 'تحقق...') : isEn ? 'Apply Code' : 'تطبيق الكود'}
      </Button>
      {couponPreview && (
        <span className="text-xs font-extrabold text-[#77E2B5]">
          {isEn
            ? `Saved ${formatEgp(couponPreview.discountCents)} — Total: ${formatEgp(couponPreview.finalAmountCents)}`
            : `خصم ${formatEgp(couponPreview.discountCents)} — الإجمالي: ${formatEgp(couponPreview.finalAmountCents)}`}
        </span>
      )}
    </div>
  );

  const [pastPurchase,setPastPurchase]=useState(false);
  useEffect(()=>{
    const target=document.getElementById('course-purchase-options');
    if(!target || typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(([entry])=>setPastPurchase(Boolean(entry && entry.boundingClientRect.bottom<0)));
    observer.observe(target);return ()=>observer.disconnect();
  },[kind,slug,hasAccess,canBuyStandalone]);
  if (kind === 'course') {
    const showPurchase = !hasAccess && canBuyStandalone;
    const showPlans = !hasAccess && includedInMembership;
    const playerHref = `/learn/${slug}`;
    const primaryLinkClass = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-bosla-primary px-5 font-semibold text-bosla-ctaInk hover:bg-bosla-primaryHover';

    return (
      <div id="course-purchase-options" className="scroll-mt-28 space-y-3">
        {pastPurchase && (showPurchase||showPlans) && <a href="#course-purchase-options"
          className="fixed inset-x-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-20 flex min-h-12 items-center justify-center rounded-xl bg-bosla-primary px-4 font-bold text-bosla-ctaInk shadow-xl lg:hidden [body:has(.student-dock)_&]:bottom-[calc(5rem+env(safe-area-inset-bottom))]">
          {showPurchase?(isEn?'View purchase options':'خيارات شراء الكورس'):(isEn?'View plans':'عرض العضويات')}
        </a>}
        <div className="flex flex-col gap-2 [&>a]:w-full [&>button]:w-full">
          {showPurchase && showPlans && <p className="pb-1 text-sm leading-relaxed text-bosla-muted">{isEn?'Buy this course separately or choose a plan that includes it for the membership period.':'اشترِ الكورس لوحده أو اختار باقة بتشمله طول فترة العضوية.'}</p>}
          {showPurchase && (
            <>
              <Button id="direct-buy-course-btn" type="button" variant="primary"
                className="min-h-12 flex-auto whitespace-nowrap px-3" loading={buying}
                disabled={authLoading || addingCart || (!internationalCourse && (gatewaysLoading || hasNoneAvailable))}
                onClick={() => void handleDirectPurchase()}>
                <CreditCard aria-hidden="true" className="h-4 w-4" />
                {buying ? (isEn ? 'Preparing checkout…' : 'جاري تجهيز الدفع…') : (
                  <span data-bosla-i18n-key="courses.directBuy">{t('courses.directBuy')}</span>
                )}
              </Button>
              <Button type="button" variant="outline" className="min-h-12 flex-auto whitespace-nowrap px-3"
                loading={addingCart} disabled={authLoading || buying} onClick={() => void handleAddToCart()}>
                <ShoppingCart aria-hidden="true" className="h-4 w-4" />
                <span data-bosla-i18n-key={!addingCart ? 'courses.addToCart' : undefined}>
                  {addingCart ? (isEn ? 'Adding…' : 'جاري الإضافة…') : t('courses.addToCart')}
                </span>
              </Button>
            </>
          )}
          {showPlans && (
            <Button asChild variant={showPurchase ? 'secondary' : 'primary'} className="min-h-12 flex-auto px-3">
              <Link href="/pricing">
                <Award aria-hidden="true" className="h-4 w-4 shrink-0" />
                {activeSubscriber && activeSubscriber === user?.id
                  ? (isEn ? 'Compare membership plans' : 'قارن باقات العضوية')
                  : (isEn ? 'Join Bosla membership' : 'اشترك في عضوية بوصلة')}
              </Link>
            </Button>
          )}
          {!showPurchase && !showPlans && (
            <Link href={playerHref} className={primaryLinkClass}>
              <PlayCircle aria-hidden="true" className="h-5 w-5" />
              {hasAccess ? (isEn ? 'Open course' : 'افتح الكورس') : (isEn ? 'View lessons' : 'شوف الدروس')}
            </Link>
          )}
          {hasAccess && (
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-bosla-success">
              <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
              {isEn ? 'You have access' : 'الكورس متاح لك'}
            </span>
          )}
        </div>

        {showPurchase && !internationalCourse && (activeGateways.length > 1 || hasNoneAvailable) && (
          <PaymentGatewaySelector gateways={activeGateways} selectedGateway={selectedGateway} onSelectGateway={setSelectedGateway} loading={gatewaysLoading} />
        )}
        <details className="rounded-xl border border-bosla-line bg-bosla-surface text-bosla-ink">
          <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
            {showPurchase && !internationalCourse ? (isEn ? 'Coupon and course options' : 'كود الخصم وخيارات الكورس') : (isEn ? 'More course options' : 'خيارات الكورس')}
          </summary>
          <div className="space-y-4 border-t border-bosla-line p-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm font-semibold text-bosla-tealText">
              {(showPurchase || showPlans) && <Link className="underline underline-offset-4" href={playerHref}>{isEn ? 'View lessons' : 'شوف الدروس'}</Link>}
              {communityEnabled && <Link className="underline underline-offset-4" href={`/courses/${slug}/community`}>{isEn ? 'Course community' : 'مجتمع الكورس'}</Link>}
              <button type="button" className="inline-flex cursor-pointer items-center gap-1.5 underline underline-offset-4 disabled:opacity-60" aria-pressed={inWishlist} disabled={togglingWish} onClick={() => void handleToggleWishlist()}>
                <Bookmark aria-hidden="true" className={`h-4 w-4 ${inWishlist ? 'fill-current' : ''}`} />
                {inWishlist ? (isEn ? 'Saved to wishlist' : 'محفوظ في المفضلة') : (isEn ? 'Save to wishlist' : 'حفظ للمفضلة')}
              </button>
            </div>
            {showPurchase && market !== 'international' && (
              <>
                {couponBar}
                {compareAtPriceCents != null && compareAtPriceCents > priceCents && (
                  <p className="text-sm text-bosla-muted"><s>{formatEgp(compareAtPriceCents)}</s> → {formatEgp(effectivePriceCents)}</p>
                )}
              </>
            )}
          </div>
        </details>
      </div>
    );
  }

  const startSlug = firstCourseSlug;
  return (
    <div className="space-y-3 pt-2">
      <div className="flex flex-wrap items-center gap-3">
        {startSlug && hasAccess && (
          <Link href={`/learn/${startSlug}`}>
            <Button variant="primary" size="lg">
              <PlayCircle className="h-5 w-5" />
              {kind === 'path'
                ? isEn
                  ? 'Start with the first available course'
                  : 'ابدأ بأول كورس متاح'
                : isEn
                  ? 'Start Studying Diploma'
                  : 'ابدأ دراسة الدبلومة الآن'}
            </Button>
          </Link>
        )}
        {hasAccess ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#77E2B5]/40 bg-[#77E2B5]/15 px-4 py-2 text-xs font-extrabold text-[#77E2B5]">
            <CheckCircle2 className="h-4 w-4 text-[#77E2B5]" />
            {isEn ? 'Active in Your Account' : 'مفعّل في حسابك'}
          </span>
        ) : (
          <>
            {canBuyStandalone && (
              <Button
                id={`direct-buy-${kind}-btn`}
                type="button"
                variant="gold"
                size="lg"
                disabled={buying || hasNoneAvailable}
                onClick={() => void handleDirectPurchase()}
              >
                <CreditCard className="h-4 w-4" />
                {buying
                  ? isEn
                    ? 'Preparing checkout...'
                    : 'جاري تجهيز الدفع...'
                  : kind === 'path'
                    ? isEn
                      ? `Buy Full Path (${formatEgp(effectivePriceCents)})`
                      : `شراء المسار كاملاً (${formatEgp(effectivePriceCents)})`
                    : isEn
                      ? `Buy Program / Diploma (${formatEgp(effectivePriceCents)})`
                      : `شراء البرنامج / الدبلومة (${formatEgp(effectivePriceCents)})`}
              </Button>
            )}
            {includedInMembership ? (
              <Link href="/pricing">
                <Button variant={startSlug ? 'outline' : 'primary'} size="lg">
                  <Award className="h-4 w-4" />
                  {kind === 'path'
                    ? isEn
                      ? 'Or Subscribe to Full Membership'
                      : 'أو اشترك في العضوية الشاملة'
                    : isEn
                      ? 'Or Join via Membership Plans'
                      : 'أو اشترك عبر باقات العضوية'}
                </Button>
              </Link>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#C084FC]/40 bg-[#6B21A8]/18 px-3.5 py-2 text-xs font-bold text-[#E9D5FF]">
                <Lock className="h-3.5 w-3.5 text-[#C084FC]" />
                {isEn
                  ? 'Standalone program excluded from monthly/annual plans'
                  : 'برنامج خاص غير مشمول في العضوية الشهرية أو السنوية'}
              </span>
            )}
          </>
        )}
      </div>
      {couponBar}
      {canBuyStandalone && !hasAccess && (activeGateways.length > 1 || hasNoneAvailable) && (
        <div className="max-w-md pt-1">
          <PaymentGatewaySelector
            gateways={activeGateways}
            selectedGateway={selectedGateway}
            onSelectGateway={setSelectedGateway}
            loading={gatewaysLoading}
          />
        </div>
      )}
    </div>
  );
}
