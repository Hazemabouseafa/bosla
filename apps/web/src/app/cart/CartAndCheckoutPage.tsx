'use client';

import { TextInput } from '@/components/ui/FormControls';
import { DataTable } from '@/components/ui/DataTable';
import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bookmark,
  CheckCircle2,
  CreditCard,
  FileText,
  Plus,
  Receipt,
  ShoppingCart,
  Tag,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { resolveLocalizedField } from '@bosla/shared';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import {
  addGuestCartItem,
  getGuestCartItems,
  getGuestWishlistItems,
  type GuestTargetRef,
  removeGuestCartItem,
  toggleGuestWishlistItem,
} from '@/lib/guest-commerce';
import { getOrderStatusMeta } from '@/lib/labels';
import { useI18n } from '@/i18n/I18nProvider';
import { PageHero } from '@/components/layout/PageHero';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  NativeModal,
  inputClassName,
} from '@/components/ui/primitives';
import { useAvailablePaymentGateways } from '@/components/checkout/PaymentGatewaySelector';

export function CartAndCheckoutPage({ market }: { market: 'eg' | 'international' }) {
  const usd = market === 'international';
  const { user, isLoading: loading, pushToast } = useAuth();
  const { locale, isEn, pick, formatNumber, formatEgp, formatDate, formatApiError } = useI18n();
  const formatMoney = (cents: number, currency = usd ? 'USD' : 'EGP') => currency === 'USD'
    ? new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
        maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
      }).format(cents / 100)
    : formatEgp(cents);
  const [cart, setCart] = useState<any>(null);
  const [wishlist, setWishlist] = useState<any[]>([]);
  const [guestCart, setGuestCart] = useState<GuestTargetRef[]>([]);
  const [guestWishlist, setGuestWishlist] = useState<GuestTargetRef[]>([]);
  const [catalogCourses, setCatalogCourses] = useState<any[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [couponCode, setCouponCode] = useState('');
  const [sellerCode, setSellerCode] = useState('');
  const [clearPrefill, setClearPrefill] = useState(false);
  const [hostedGateways, setHostedGateways] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    void apiFetch<string[]>('/commerce/hosted-course-gateways')
      .then((ids) => { if (active) setHostedGateways(ids); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const [paymentMethod, setPaymentMethod] = useState<string>(usd ? 'GEIDEA' : 'PAYMOB_CARD');
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [cartLoadError, setCartLoadError] = useState('');
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
  const {
    gateways: activeGateways,
    loading: gatewaysLoading,
  } = useAvailablePaymentGateways();

  const activeIds = new Set(activeGateways.map((g) => g.id));
  const hasPaymob = activeIds.has('PAYMOB');
  const hasKashier = activeIds.has('KASHIER');
  const hasSha7nawy = activeIds.has('SHA7NAWY');
  const hasEasykash = activeIds.has('EASYKASH');

  useEffect(() => {
    if (usd || gatewaysLoading || activeGateways.length === 0) return;
    setPaymentMethod((prev) => {
      if (prev === 'BANK_TRANSFER' || prev === 'OFFLINE_TRAINING') return prev;
      if ((prev === 'PAYMOB_CARD' || prev === 'PAYMOB_WALLET') && hasPaymob) return prev;
      if (prev === 'KASHIER' && hasKashier) return prev;
      if (prev === 'SHA7NAWY' && hasSha7nawy) return prev;
      if (prev === 'EASYKASH' && hasEasykash) return prev;
      if (hostedGateways.includes(prev)) return prev;
      return activeGateways[0].defaultCartPaymentMethod;
    });
  }, [gatewaysLoading, activeGateways, hasPaymob, hasKashier, hasSha7nawy, hasEasykash, hostedGateways, usd]);

  const refreshGuestStorage = useCallback(() => {
    setGuestCart(getGuestCartItems());
    setGuestWishlist(getGuestWishlistItems());
  }, []);

  const loadAll = useCallback(async () => {
    refreshGuestStorage();
    try {
      const cat = await apiFetch<any>('/catalog/courses?limit=24');
      setCatalogCourses(Array.isArray(cat?.items) ? cat.items : Array.isArray(cat) ? cat : []);
    } catch {
      // ignore
    }

    if (!user) return;
    try {
      const sp = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const returnOrder = sp?.get('order');
      if (returnOrder) {
        await apiFetch(`/commerce/orders/${encodeURIComponent(returnOrder)}/status`).catch(() => null);
      }
      const [c, myOrders, myWish] = await Promise.all([
        apiFetch<any>('/commerce/cart?market=' + market),
        apiFetch<any[]>('/commerce/orders/my'),
        apiFetch<any[]>('/commerce/wishlist').catch(() => []),
      ]);
      setCart(c);
      setCartLoadError('');
      setOrders(Array.isArray(myOrders) ? myOrders : []);
      setWishlist(Array.isArray(myWish) ? myWish : []);
      if (c?.prefilledSellerCode && !sellerCode && !clearPrefill) {
        setSellerCode(c.prefilledSellerCode);
      }
    } catch (err: any) {
      setCartLoadError(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to load cart data' : 'تعذر تحميل بيانات السلة')),
      );
    }
  }, [user, sellerCode, clearPrefill, refreshGuestStorage, formatApiError, isEn, market]);

  const handleRemoveWishlistItem = async (itemId: string) => {
    setBusy(true);
    try {
      await apiFetch(`/commerce/wishlist/${encodeURIComponent(itemId)}`, {
        method: 'DELETE',
      });
      pushToast(isEn ? 'Removed from wishlist' : 'تمت الإزالة من قائمة الرغبات', 'info');
      await loadAll();
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to remove wishlist item' : 'تعذر إزالة العنصر من المفضلة')),
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!loading) void loadAll();
  }, [loading, loadAll]);

  useEffect(() => {
    if (loading || window.location.hash !== '#wishlist') return;
    document.getElementById('wishlist')?.scrollIntoView({ block: 'start' });
  }, [loading, wishlist.length, guestWishlist.length]);

  const handleAddToCart = async (courseId: string) => {
    setBusy(true);
    setErrorMsg('');
    try {
      const updated = await apiFetch<any>('/commerce/cart/items', {
        method: 'POST',
        body: JSON.stringify({ courseId }),
      });
      setCart(usd ? await apiFetch('/commerce/cart?market=international') : updated);
      setPreview(null);
      setPreview(null);
      pushToast(isEn ? 'Course added to cart' : 'تمت إضافة الكورس إلى السلة', 'success');
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err?.code, err?.message || (isEn ? 'Unable to add course' : 'تعذر إضافة الكورس')),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveFromCart = async (courseId: string) => {
    setBusy(true);
    try {
      const updated = await apiFetch<any>(`/commerce/cart/items/${encodeURIComponent(courseId)}`, {
        method: 'DELETE',
      });
      setCart(usd ? await apiFetch('/commerce/cart?market=international') : updated);
      setPreview(null);
      setPreview(null);
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err?.code, err?.message || (isEn ? 'Unable to remove course' : 'تعذر حذف الكورس')),
      );
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    if (!cart?.items?.length) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const res = await apiFetch<any>('/commerce/orders/preview', {
        method: 'POST',
        body: JSON.stringify({
          market,
          courseIds: cart.items.map((i: any) => i.courseId),
          couponCode: usd ? null : couponCode.trim() || null,
          sellerCode: usd ? null : sellerCode.trim() || null,
          clearSellerPrefill: clearPrefill,
          paymentMethod,
        }),
      });
      setPreview(res);
      pushToast(
        isEn ? 'Order total and promo codes calculated' : 'تم احتساب إجمالي الطلب وتطبيق الأكواد بنجاح',
        'success',
      );
    } catch (err: any) {
      setPreview(null);
      setErrorMsg(
        formatApiError(
          err?.code,
          err?.message || (isEn ? 'Failed to verify code or preview order' : 'تعذر التحقق من الكود أو احتساب الطلب'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleCheckout = async () => {
    if (!cart?.items?.length) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const gatewayParam =
        paymentMethod === 'KASHIER'
          ? 'KASHIER'
          : paymentMethod === 'SHA7NAWY'
            ? 'SHA7NAWY'
            : paymentMethod === 'EASYKASH'
              ? 'EASYKASH'
              : paymentMethod === 'PAYMOB_CARD' || paymentMethod === 'PAYMOB_WALLET'
                ? 'PAYMOB'
                : undefined;
      const res = await apiFetch<any>('/commerce/orders', {
        method: 'POST',
        body: JSON.stringify({
          market,
          courseIds: cart.items.map((i: any) => i.courseId),
          couponCode: usd ? null : couponCode.trim() || null,
          sellerCode: usd ? null : sellerCode.trim() || null,
          clearSellerPrefill: clearPrefill,
          expectedTotalCents: usd ? cart.subtotalCents : undefined,
          paymentMethod,
          gateway: gatewayParam,
          locale: isEn ? 'en' : 'ar',
        }),
      });
      if (
        res?.checkoutUrl &&
        /^https?:\/\//i.test(res.checkoutUrl) &&
        !res.checkoutUrl.includes('/membership/sandbox-checkout')
      ) {
        window.location.assign(res.checkoutUrl);
        return;
      }
      pushToast(
        isEn
          ? `Order #${res.order.orderNumber} created successfully`
          : `تم إنشاء الطلب رقم ${res.order.orderNumber} بنجاح`,
        'success',
      );
      setPreview(null);
      setCouponCode('');
      await loadAll();
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err?.code, err?.message || (isEn ? 'Unable to create order' : 'تعذر إنشاء الطلب')),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSandboxConfirm = async (orderNumber: string) => {
    setBusy(true);
    setErrorMsg('');
    try {
      await apiFetch(`/commerce/orders/${encodeURIComponent(orderNumber)}/sandbox-confirm`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      pushToast(
        isEn
          ? 'Payment confirmed and course access activated'
          : 'تم تأكيد السداد الإلكتروني وتفعيل الوصول للكورسات فوراً',
        'success',
      );
      await loadAll();
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to confirm payment' : 'تعذر تأكيد الدفع التجريبي')),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleOpenInvoice = async (orderId: string) => {
    try {
      const inv = await apiFetch<any>(`/commerce/orders/${encodeURIComponent(orderId)}/invoice`);
      setSelectedInvoice(inv);
    } catch (err: any) {
      setErrorMsg(
        formatApiError(err?.code, err?.message || (isEn ? 'Failed to load invoice' : 'تعذر فتح الفاتورة')),
      );
    }
  };

  return (
    <PublicPageLayout>
      <PageHero
        badge={isEn ? 'Course Cart & Checkout' : 'سلة الدورات وإتمام الطلب'}
        title={isEn ? 'Course Checkout &' : 'شراء الدورات'}
        highlight={isEn ? 'Official Invoices' : 'وإصدار الفواتير'}
        subtitle={
          isEn
            ? 'Bundle one or more courses in a single order, apply discount coupons or referral codes, and manage your receipts.'
            : 'أضف كورساً واحداً أو عدة كورسات في طلب واحد، وطبّق كوبونات الخصم أو كود البائع، وتابع حالة مدفوعاتك وفواتيرك.'
        }
      />

      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 space-y-8">
        {loading ? (
          <p role="status" className="text-bosla-muted">
            {isEn ? 'Loading your cart…' : 'جاري تحميل السلة…'}
          </p>
        ) : !user ? (
          <div className="space-y-6">
            <Card className="p-8 text-center space-y-4">
              <ShoppingCart className="mx-auto h-10 w-10 text-bosla-tealText" />
              <h2 className="text-xl font-extrabold text-bosla-ink">
                {isEn
                  ? 'Guest Cart & Saved Wishlist Before Sign-In'
                  : 'السلة وقائمة المحفوظات قبل تسجيل الدخول'}
              </h2>
              <p className="text-sm text-bosla-muted">
                {isEn
                  ? 'Your selections are saved locally and automatically transferred to your account as soon as you sign in or register.'
                  : 'يتم حفظ اختياراتك محلياً ونقلها تلقائياً إلى حسابك فور تسجيل الدخول أو التسجيل لإتمام السداد الإلكتروني.'}
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href={'/login?next=' + encodeURIComponent('/cart')}>
                  <Button variant="primary">
                    {isEn ? 'Sign In to Complete Checkout' : 'تسجيل الدخول لإتمام الشراء'}
                  </Button>
                </Link>
                <Link href={'/register?next=' + encodeURIComponent('/cart')}>
                  <Button variant="outline">
                    {isEn ? 'Create New Account' : 'إنشاء حساب جديد'}
                  </Button>
                </Link>
              </div>
            </Card>

            <div className="grid gap-6 md:grid-cols-2">
              <Card className="p-6 space-y-4">
                <h3 className="text-base font-extrabold text-bosla-ink flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-bosla-tealText" />
                  {isEn
                    ? `Temporary Cart (${formatNumber(guestCart.length)})`
                    : `سلتك المؤقتة (${formatNumber(guestCart.length)})`}
                </h3>
                {guestCart.length === 0 ? (
                  <p className="text-xs text-bosla-muted">
                    {isEn
                      ? 'You have not added any courses to your temporary cart yet.'
                      : 'لم تضف دورات إلى السلة المؤقتة بعد.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {guestCart.map((gc) => (
                      <div
                        key={`${gc.targetType}:${gc.targetId}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-bosla-line bg-bosla-deep p-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-bosla-ink truncate">
                            {resolveLocalizedField(gc.titleAr, (gc as any).titleEn, locale).value || gc.slug}
                          </p>
                          {typeof gc.priceCents === 'number' && (
                            <p className="text-bosla-tealText tabular-nums">
                              {usd ? (isEn ? 'Price confirmed after signing in' : 'يتأكد السعر بعد تسجيل الدخول') : formatMoney(gc.priceCents)}
                            </p>
                          )}
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            removeGuestCartItem(gc.targetType, gc.targetId);
                            refreshGuestStorage();
                          }}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </Card>

              <Card id="wishlist" className="scroll-mt-24 p-4 sm:p-6 space-y-4">
                <h3 className="text-base font-extrabold text-bosla-ink flex items-center gap-2">
                  <Bookmark className="h-4 w-4 text-[#F5B94A]" />
                  {isEn
                    ? `Temporary Wishlist (${formatNumber(guestWishlist.length)})`
                    : `قائمة الرغبات المؤقتة (${formatNumber(guestWishlist.length)})`}
                </h3>
                {guestWishlist.length === 0 ? (
                  <p className="text-xs text-bosla-muted">
                    {isEn
                      ? 'You have not saved any courses or learning paths yet.'
                      : 'لم تحفظ أي كورسات أو مسارات في المفضلة بعد.'}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {guestWishlist.map((gw) => (
                      <div
                        key={`${gw.targetType}:${gw.targetId}`}
                        className="flex items-center justify-between gap-2 rounded-xl border border-bosla-line bg-bosla-deep p-3 text-xs"
                      >
                        <span className="font-bold text-bosla-ink truncate">
                          {resolveLocalizedField(gw.titleAr, (gw as any).titleEn, locale).value || gw.slug}
                        </span>
                        <div className="flex items-center gap-1.5">
                          {gw.targetType === 'COURSE' && (
                            <Button
                              size="sm"
                              variant="primary"
                              onClick={() => {
                                addGuestCartItem(gw);
                                refreshGuestStorage();
                                pushToast(
                                  isEn ? 'Moved to temporary cart' : 'تم النقل إلى السلة المؤقتة',
                                  'success',
                                );
                              }}
                            >
                              {isEn ? 'To Cart' : 'للسلة'}
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              toggleGuestWishlistItem(gw);
                              refreshGuestStorage();
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        ) : !cart ? (
          cartLoadError ? (
            <AlertBanner tone="danger">
              <p>{cartLoadError}</p>
              <Button type="button" variant="outline" className="mt-3" onClick={() => {
                setCartLoadError('');
                void loadAll();
              }}>
                {isEn ? 'Try again' : 'إعادة المحاولة'}
              </Button>
            </AlertBanner>
          ) : (
            <p role="status" className="text-bosla-muted">
              {isEn ? 'Loading your cart…' : 'جاري تحميل السلة…'}
            </p>
          )
        ) : (
          <>
            {cartLoadError && <AlertBanner tone="danger">{cartLoadError}</AlertBanner>}
            {errorMsg && (
              <AlertBanner tone="danger" title={isEn ? 'Notice' : 'تنبيه'}>
                {errorMsg}
              </AlertBanner>
            )}

            {cart?.itemCount > 0 && (
              <a href="#checkout-summary" className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-bosla-primary px-4 font-bold text-bosla-ctaInk lg:hidden">
                <CreditCard size={18} />{isEn ? 'Review order and pay' : 'مراجعة الطلب والدفع'}
              </a>
            )}
            <div className="grid gap-6 lg:grid-cols-3">
              {/* Cart Items & Quick Add */}
              <div className="lg:col-span-2 space-y-6">
                <Card className="p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <h2 className="text-lg font-extrabold text-bosla-ink flex items-center gap-2">
                      <ShoppingCart className="h-5 w-5 text-bosla-tealText" />
                      {isEn
                        ? `Courses in Your Cart (${formatNumber(cart?.itemCount ?? 0)})`
                        : `الكورسات في سلتك (${formatNumber(cart?.itemCount ?? 0)})`}
                    </h2>
                    <Link href="/courses">
                      <Button variant="outline" size="sm">
                        {isEn ? 'Browse More Courses' : 'استكشف المزيد من الكورسات'}
                      </Button>
                    </Link>
                  </div>

                  {!cart?.items?.length ? (
                    <div className="rounded-2xl border border-dashed border-bosla-line p-6 text-center space-y-2">
                      <p className="text-sm font-bold text-bosla-ink">
                        {isEn ? 'Your cart is currently empty' : 'السلة فارغة حالياً'}
                      </p>
                      <p className="text-xs text-bosla-muted">
                        {isEn
                          ? 'Add courses from the quick list below or from the courses catalog.'
                          : 'يمكنك إضافة الكورسات من القائمة أدناه أو من صفحة الكورسات.'}
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {cart.items.map((item: any, idx: number) => (
                        <div
                          key={item.courseId}
                          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-bosla-line bg-bosla-deep p-4"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="text-xs font-bold text-bosla-tealText">
                              {isEn ? `Item #${formatNumber(idx + 1)}` : `بند #${formatNumber(idx + 1)}`}
                            </p>
                            <Link
                              href={`/courses/${item.slug}`}
                              className="text-sm font-extrabold text-bosla-ink hover:text-bosla-tealText"
                            >
                              {pick(item, 'title').text || item.titleAr}
                            </Link>
                            <div className="flex items-center gap-2 text-xs text-bosla-muted">
                              <Badge tone="info">
                                {item.deliveryMode === 'OFFLINE'
                                  ? isEn
                                    ? 'In-Person'
                                    : 'حضوري'
                                  : item.deliveryMode === 'HYBRID'
                                    ? isEn
                                      ? 'Hybrid'
                                      : 'هجين'
                                    : isEn
                                      ? 'Online'
                                      : 'أونلاين'}
                              </Badge>
                              <span className="font-semibold tabular-nums text-bosla-ink">
                                {item.priceCents == null ? (isEn ? 'Price currently unavailable' : 'السعر غير متاح حاليًا') : formatMoney(item.priceCents)}
                              </span>
                            </div>
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy}
                            onClick={() => handleRemoveFromCart(item.courseId)}
                          >
                            <Trash2 className="h-4 w-4" />
                            {isEn ? 'Remove' : 'إزالة'}
                          </Button>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>

                {/* Saved Wishlist */}
                <Card id="wishlist" className="scroll-mt-24 p-4 sm:p-6 space-y-4">
                  <h3 className="text-base font-extrabold text-bosla-ink flex items-center gap-2">
                    <Bookmark className="h-4 w-4 text-[#F5B94A]" />
                    {isEn
                      ? `Wishlist & Saved Items (${formatNumber(wishlist.length)})`
                      : `قائمة الرغبات والمحفوظات (${formatNumber(wishlist.length)})`}
                  </h3>
                  {wishlist.length === 0 ? (
                    <p className="text-xs text-bosla-muted">
                      {isEn
                        ? 'Save any course, learning path, or diploma to your wishlist for quick access later.'
                        : 'احفظ أي كورس أو مسار أو دبلومة في المفضلة للوصول السريع لاحقاً.'}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {wishlist.map((item) => {
                        const title =
                          pick(item.course?.publishedVersion, 'title').text ||
                          pick(item.learningPath, 'title').text ||
                          pick(item.diploma, 'title').text ||
                          (isEn ? 'BOSLA Program' : 'برنامج بوصلة');
                        const slugHref = item.course?.slug
                          ? `/courses/${item.course.slug}`
                          : item.learningPath?.slug
                            ? `/learning-paths/${item.learningPath.slug}`
                            : item.diploma?.slug
                              ? `/diplomas/${item.diploma.slug}`
                              : '/courses';
                        return (
                          <div
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-bosla-line bg-bosla-deep p-3 text-xs"
                          >
                            <Link href={slugHref} className="font-bold text-bosla-ink hover:text-bosla-tealText truncate">
                              {title}
                            </Link>
                            <div className="flex items-center gap-2">
                              {item.courseId && (
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={busy}
                                  onClick={() => void handleAddToCart(item.courseId)}
                                >
                                  {isEn ? 'Add to Cart' : 'أضف للسلة'}
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void handleRemoveWishlistItem(item.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </Card>

                {/* Quick add available courses */}
                {catalogCourses.length > 0 && (
                  <Card className="p-6 space-y-4">
                    <h3 className="text-base font-extrabold text-bosla-ink">
                      {isEn ? 'Add More Courses to Your Order' : 'أضف كورسات أخرى لطلبك'}
                    </h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {catalogCourses
                        .filter((c) => c.allowIndividualPurchase !== false)
                        .slice(0, 6)
                        .map((c) => {
                          const inCart = cart?.items?.some((i: any) => i.courseId === c.id);
                          const cTitle =
                            pick(c, 'title').text ||
                            pick(c.publishedVersion, 'title').text ||
                            c.slug;
                          return (
                            <div
                              key={c.id}
                              className="flex items-center justify-between gap-3 rounded-xl border border-bosla-line bg-bosla-deep p-3"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-bosla-ink truncate">
                                  {cTitle}
                                </p>
                                <p className="text-xs font-semibold tabular-nums text-bosla-tealText">
                                  {usd ? (c.internationalPriceCents ? formatMoney(c.internationalPriceCents) : '—') : c.priceCents == null ? '—' : formatEgp(c.priceCents)}
                                </p>
                              </div>
                              <Button
                                size="sm"
                                variant={inCart ? 'outline' : 'primary'}
                                disabled={busy || inCart}
                                onClick={() => handleAddToCart(c.id)}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                {inCart ? (isEn ? 'In Cart' : 'بالسلة') : isEn ? 'Add' : 'أضف'}
                              </Button>
                            </div>
                          );
                        })}
                    </div>
                  </Card>
                )}
              </div>

              {/* Checkout Summary Sidebar */}
              <div id="checkout-summary" className="scroll-mt-24 space-y-4">
                <Card className="p-6 space-y-4 border border-[#34469E]">
                  <h2 className="text-lg font-extrabold text-bosla-ink flex items-center gap-2">
                    <CreditCard className="h-5 w-5 text-bosla-tealText" />
                    {isEn ? 'Order Summary & Payment' : 'ملخص الطلب والسداد'}
                  </h2>

                  {!usd && <><Field label={isEn ? 'Discount Coupon (Optional)' : 'كوبون خصم (اختياري)'}>
                    <div className="flex items-center gap-2">
                      <Tag className="h-4 w-4 text-bosla-muted shrink-0" />
                      <TextInput
                        dir="ltr"
                        placeholder="WELCOME10"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value)}
                      />
                    </div>
                  </Field>

                  <Field label={isEn ? 'Seller / Referral Code (Optional)' : 'كود البائع / الإحالة (اختياري)'}>
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <UserCheck className="h-4 w-4 text-bosla-muted shrink-0" />
                        <TextInput
                          dir="ltr"
                          placeholder="BOSLA2026"
                          value={sellerCode}
                          onChange={(e) => {
                            setSellerCode(e.target.value);
                            setClearPrefill(false);
                          }}
                        />
                      </div>
                      {sellerCode && (
                        <button
                          type="button"
                          className="text-xs font-bold text-bosla-muted hover:text-bosla-ink underline"
                          onClick={() => {
                            setSellerCode('');
                            setClearPrefill(true);
                            setPreview(null);
                          }}
                        >
                          {isEn ? 'Remove referral code from this order' : 'إزالة كود الإحالة من هذا الطلب'}
                        </button>
                      )}
                    </div>
                  </Field>

                  </>}
                  {usd && cart && !cart.usdCheckoutAvailable && <AlertBanner tone="info">
                    {isEn ? 'International checkout is currently unavailable.' : 'الدفع الدولي غير متاح حاليًا.'}
                  </AlertBanner>}
                  <Field label={isEn ? 'Payment Method' : 'وسيلة السداد'}>
                    <select
                      className={inputClassName}
                      data-testid="cart-payment-method-select"
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value)}
                    >
                      {usd ? <option value="GEIDEA">{isEn ? 'Geidea — International Card' : 'جيديا — البطاقة الدولية'}</option> : <>
                      {(hasPaymob || gatewaysLoading || activeGateways.length === 0) && (
                        <>
                          <option value="PAYMOB_CARD">
                            {isEn
                              ? 'Debit / Credit Card (Visa / Mastercard / Meeza)'
                              : 'بطاقة بنكية إلكترونية (فيزا / ماستركارد / ميزة)'}
                          </option>
                          <option value="PAYMOB_WALLET">
                            {isEn ? 'Mobile E-Wallet' : 'محفظة إلكترونية'}
                          </option>
                        </>
                      )}
                      {hasKashier && (
                        <option value="KASHIER">
                          {isEn
                            ? 'Kashier Online Checkout (Cards & Wallets)'
                            : 'كاشير — الدفع الإلكتروني بالبطاقة أو المحفظة (Kashier)'}
                        </option>
                      )}
                      {hasSha7nawy && (
                        <option value="SHA7NAWY">
                          {isEn
                            ? 'Sha7nawy E-Wallets (Vodafone / Orange / Etisalat Cash)'
                            : 'شحناوي — محافظ مصر (فودافون / أورانج / اتصالات كاش)'}
                        </option>
                      )}
                      {hostedGateways.includes('GEIDEA') && <option value="GEIDEA">{isEn ? 'Geidea' : 'جيديا'}</option>}
                      {(hasEasykash || hostedGateways.includes('EASYKASH')) && (
                        <option value="EASYKASH">
                          {isEn
                            ? 'EasyKash (Cards, Wallets, Fawry & Aman)'
                            : 'إيزي كاش — بطاقات / محافظ / فوري / أمان (EasyKash)'}
                        </option>
                      )}
                      <option value="BANK_TRANSFER">
                        {isEn ? 'Bank Transfer (Requires finance review)' : 'تحويل بنكي (يتطلب توثيق مالي)'}
                      </option>
                      <option value="OFFLINE_TRAINING">
                        {isEn ? 'Cash / On-Campus Payment' : 'سداد نقدي / تدريب حضوري بالأكاديمية'}
                      </option>
                    </>}
                    </select>
                  </Field>

                  <Button
                    variant="outline"
                    className="w-full"
                    disabled={busy || !cart?.items?.length}
                    onClick={handlePreview}
                  >
                    {isEn ? 'Calculate Total & Verify Codes' : 'احتساب السعر والتحقق من الأكواد'}
                  </Button>

                  <div className="rounded-2xl border border-bosla-line bg-bosla-deep p-4 space-y-2 text-sm">
                    <div className="flex justify-between text-bosla-muted">
                      <span>{isEn ? 'Subtotal' : 'المجموع الفرعي'}</span>
                      <span className="font-semibold tabular-nums text-bosla-ink">
                        {formatMoney(Math.round(Number(preview?.subtotalEgp ?? (cart?.subtotalCents ?? 0) / 100) * 100))}
                      </span>
                    </div>
                    {preview?.discountEgp > 0 && (
                      <div className="flex justify-between text-emerald-300">
                        <span>
                          {isEn ? 'Discount' : 'الخصم'} (<bdi>{preview.couponCode}</bdi>)
                        </span>
                        <span className="font-semibold tabular-nums">
                          - {formatEgp(Math.round(Number(preview.discountEgp) * 100))}
                        </span>
                      </div>
                    )}
                    {preview?.sellerCode && (
                      <div className="flex justify-between text-bosla-tealText text-xs">
                        <span>{isEn ? 'Applied Seller Code' : 'كود البائع المطبّق'}</span>
                        <span dir="ltr" className="font-mono font-bold">{preview.sellerCode}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-bosla-line pt-2 text-base font-semibold text-bosla-ink">
                      <span>{isEn ? 'Final Total' : 'الإجمالي النهائي'}</span>
                      <span className="tabular-nums">
                        {formatMoney(preview?.totalCents ?? cart?.subtotalCents ?? 0)}
                      </span>
                    </div>
                  </div>

                  <Button
                    variant="primary"
                    className="w-full"
                    disabled={busy || !cart?.items?.length || (usd && (!cart?.usdCheckoutAvailable || cart.items.some((item: any) => !item.priceCents)))}
                    onClick={handleCheckout}
                  >
                    {isEn ? 'Confirm & Place Order' : 'تأكيد وإنشاء الطلب الآن'}
                  </Button>
                </Card>
              </div>
            </div>

            {/* Order History & Invoices */}
            <Card className="p-6 space-y-4">
              <h2 className="text-lg font-extrabold text-bosla-ink flex items-center gap-2">
                <Receipt className="h-5 w-5 text-bosla-tealText" />
                {isEn
                  ? `My Orders & Receipts (${formatNumber(orders.length)})`
                  : `سجل طلباتي وفواتيري (${formatNumber(orders.length)})`}
              </h2>

              {orders.length === 0 ? (
                <p className="text-sm text-bosla-muted">
                  {isEn ? 'No orders found yet.' : 'لا توجد طلبات مسجلة حتى الآن.'}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <DataTable className="text-sm text-start">
                    <thead className="border-b border-bosla-line text-xs text-bosla-muted">
                      <tr>
                        <th className="py-2 px-3">{isEn ? 'Order #' : 'رقم الطلب'}</th>
                        <th className="py-2 px-3">{isEn ? 'Items' : 'البنود'}</th>
                        <th className="py-2 px-3">{isEn ? 'Total' : 'الإجمالي'}</th>
                        <th className="py-2 px-3">{isEn ? 'Paid' : 'المدفوع'}</th>
                        <th className="py-2 px-3">{isEn ? 'Status' : 'الحالة'}</th>
                        <th className="py-2 px-3">{isEn ? 'Actions' : 'إجراءات'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#22307A]/60">
                      {orders.map((ord) => {
                        const meta = getOrderStatusMeta(ord.status, locale);
                        return (
                          <tr key={ord.id}>
                            <td dir="ltr" className="py-3 px-3 font-mono font-bold text-bosla-tealText">
                              {ord.orderNumber}
                            </td>
                            <td className="py-3 px-3 text-bosla-ink">
                              {(ord.items || [])
                                .map((it: any) =>
                                  resolveLocalizedField(
                                    it.courseTitleSnapshotAr,
                                    it.courseTitleSnapshotEn,
                                    locale,
                                  ).value,
                                )
                                .join(' + ')}
                            </td>
                            <td className="py-3 px-3 font-semibold tabular-nums text-bosla-ink">
                              {formatMoney(Math.round(Number(ord.totalAmount) * 100), ord.currency || "EGP")}
                            </td>
                            <td className="py-3 px-3 font-semibold tabular-nums text-emerald-300">
                              {formatMoney(Math.round(Number(ord.paidAmount) * 100), ord.currency || "EGP")}
                            </td>
                            <td className="py-3 px-3">
                              <Badge tone={meta.tone}>{meta.label}</Badge>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap items-center gap-2">
                                <Button size="sm" variant="outline" onClick={() => handleOpenInvoice(ord.id)}>
                                  <FileText className="h-3.5 w-3.5" />
                                  {isEn ? 'Invoice' : 'الفاتورة'}
                                </Button>
                                {(ord.status === 'PENDING_PAYMENT' || ord.status === 'PARTIALLY_PAID') && (
                                  <Button
                                    size="sm"
                                    variant="primary"
                                    disabled={busy}
                                    onClick={() => handleSandboxConfirm(ord.orderNumber)}
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    {isEn ? 'Confirm Payment' : 'تأكيد السداد الإلكتروني'}
                                  </Button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </DataTable>
                </div>
              )}
            </Card>
          </>
        )}
      </section>

      <NativeModal
        open={Boolean(selectedInvoice)}
        onClose={() => setSelectedInvoice(null)}
        title={
          selectedInvoice
            ? isEn
              ? `Official Receipt — ${selectedInvoice.invoiceNumber}`
              : `فاتورة رسمية — ${selectedInvoice.invoiceNumber}`
            : isEn
              ? 'Receipt'
              : 'فاتورة'
        }
      >
        {selectedInvoice && (
          <div className="space-y-4 text-sm text-bosla-ink">
            <div className="rounded-xl border border-bosla-line bg-bosla-deep p-4 space-y-1">
              <p className="font-extrabold text-bosla-tealText">
                {resolveLocalizedField(
                  selectedInvoice.issuerAr,
                  selectedInvoice.issuerEn,
                  locale,
                ).value}
              </p>
              <p>
                {isEn ? 'Customer: ' : 'العميل: '}
                {selectedInvoice.customer?.fullName}
              </p>
              <p>
                {isEn ? 'Order #: ' : 'رقم الطلب: '}
                <span dir="ltr" className="font-mono">{selectedInvoice.orderNumber}</span>
              </p>
              <p>
                {isEn ? 'Issued At: ' : 'تاريخ الإصدار: '}
                {formatDate(selectedInvoice.issuedAt)}
              </p>
            </div>
            <div className="space-y-2">
              {selectedInvoice.items?.map((item: any) => (
                <div key={item.id} className="flex justify-between rounded-lg border border-bosla-line p-3">
                  <span>{pick(item, 'title').text || item.titleAr}</span>
                  <span className="font-semibold tabular-nums">
                    {formatMoney(Math.round(Number(item.finalPriceEgp) * 100), selectedInvoice.currency || "EGP")}
                  </span>
                </div>
              ))}
            </div>
            <div className="rounded-xl border border-bosla-line bg-bosla-deep p-4 space-y-1 tabular-nums">
              <div className="flex justify-between">
                <span>{isEn ? 'Total' : 'الإجمالي'}</span>
                <span className="font-semibold">
                  {formatMoney(Math.round(Number(selectedInvoice.totalEgp) * 100), selectedInvoice.currency || "EGP")}
                </span>
              </div>
              <div className="flex justify-between text-emerald-300">
                <span>{isEn ? 'Paid' : 'المدفوع'}</span>
                <span className="font-semibold">
                  {formatMoney(Math.round(Number(selectedInvoice.paidEgp) * 100), selectedInvoice.currency || "EGP")}
                </span>
              </div>
              <div className="flex justify-between text-amber-300">
                <span>{isEn ? 'Balance Due' : 'المتبقي'}</span>
                <span className="font-semibold">
                  {formatMoney(Math.round(Number(selectedInvoice.remainingEgp) * 100), selectedInvoice.currency || "EGP")}
                </span>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => window.print()}>
                {isEn ? 'Print Receipt' : 'طباعة الفاتورة'}
              </Button>
              <Button variant="primary" onClick={() => setSelectedInvoice(null)}>
                {isEn ? 'Close' : 'إغلاق'}
              </Button>
            </div>
          </div>
        )}
      </NativeModal>
    </PublicPageLayout>
  );
}
