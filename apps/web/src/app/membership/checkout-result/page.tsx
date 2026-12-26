'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Clock, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { AlertBanner, Button, Card } from '@/components/ui/primitives';

function CheckoutResultContent() {
  const searchParams = useSearchParams();
  const { isEn, pick, formatEgp, formatApiError } = useI18n();
  const merchantOrderId = searchParams.get('merchantOrderId') || '';

  const [tx, setTx] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [rechecking, setRechecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verifyStatus = useCallback(
    async (isManual = false) => {
      if (!merchantOrderId) return;
      if (isManual) setRechecking(true);
      try {
        const nextTx = await apiFetch<any>(
          `/memberships/transactions/${encodeURIComponent(merchantOrderId)}`,
        );
        setTx(nextTx);
        setError(null);
      } catch (err: any) {
        setError(
          formatApiError(
            err?.code,
            err?.message ||
              (isEn
                ? 'Failed to verify payment status from the server.'
                : 'تعذر التحقق من حالة المعاملة من الخادم.'),
          ),
        );
      } finally {
        setLoading(false);
        if (isManual) setRechecking(false);
      }
    },
    [merchantOrderId, formatApiError, isEn],
  );

  useEffect(() => {
    if (!merchantOrderId) {
      setError(isEn ? 'Order transaction ID is missing.' : 'لم يتم تحديد رقم المعاملة.');
      setLoading(false);
      return;
    }
    void verifyStatus(false);
  }, [merchantOrderId, verifyStatus, isEn]);

  const txStatus = tx?.status;
  useEffect(() => {
    if (txStatus !== 'PENDING' && txStatus !== 'INITIATED') return;
    const timer = window.setTimeout(() => {
      void verifyStatus(false);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [txStatus, verifyStatus]);

  const directProgramName =
    pick(tx?.course?.publishedVersion, 'title').text ||
    pick(tx?.learningPath, 'title').text ||
    pick(tx?.diploma, 'title').text ||
    (isEn ? 'BOSLA Program' : 'برنامج بوصلة');

  return (
    <PublicPageLayout>
      <section className="bg-bosla-deep border-b border-bosla-line pb-20 pt-10 text-bosla-ink">
        <div className="mx-auto max-w-xl px-4 text-center sm:px-6">
          <h1 className="text-2xl font-extrabold">
            {isEn ? 'Subscription Payment Status' : 'حالة معاملة الاشتراك'}
          </h1>
        </div>
      </section>
      <section className="relative z-10 mx-auto -mt-12 max-w-xl px-4 pb-16 sm:px-6">
        {loading ? (
          <Card className="p-8 text-center text-sm font-bold text-bosla-muted">
            {isEn
              ? 'Verifying transaction status with the database...'
              : 'جاري التحقق من حالة المعاملة من قاعدة البيانات...'}
          </Card>
        ) : error ? (
          <AlertBanner tone="danger">{error}</AlertBanner>
        ) : (
          <Card className="p-8 text-center space-y-5">
            {tx?.status === 'PAID' ? (
              tx?.targetType === 'OFFLINE_EVENT' ? (
                <>
                  <CheckCircle2 className="mx-auto h-14 w-14 text-bosla-success" />
                  <h1 className="text-2xl font-extrabold text-bosla-ink">
                    {isEn
                      ? 'Your Event Seat Booking is Confirmed!'
                      : 'تم تأكيد حجز مقعدك في الفعالية بنجاح!'}
                  </h1>
                  <p className="text-sm text-bosla-muted">
                    {isEn ? 'Event: ' : 'الفعالية: '}
                    <strong className="text-bosla-ink">
                      {pick(tx.event, 'title').text || tx.event?.titleAr}
                    </strong>{' '}
                    • {isEn ? 'Confirmed Amount: ' : 'المبلغ المؤكد: '}
                    <strong className="text-bosla-tealText">{formatEgp(tx.amountCents)}</strong>
                  </p>
                  {tx.eventRegistration?.ticketCode && (
                    <div className="mx-auto max-w-sm rounded-xl border border-[#77E2B5]/35 bg-bosla-deep p-3 text-xs space-y-1">
                      <p className="text-bosla-muted">
                        {isEn ? 'Official Check-In Ticket Code' : 'كود التذكرة المعتمد للحضور'}
                      </p>
                      <p dir="ltr" className="font-mono text-base font-extrabold text-bosla-success">
                        {tx.eventRegistration.ticketCode}
                      </p>
                      {tx.event?.cityAr && (
                        <p className="text-bosla-muted">
                          {pick(tx.event, 'city').text || tx.event.cityAr} —{' '}
                          {pick(tx.event, 'venueName').text || tx.event.venueNameAr}
                        </p>
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <Link href="/student">
                      <Button variant="primary" size="lg">
                        {isEn ? 'View My Tickets in Student Portal' : 'عرض تذاكري في لوحة التعلم'}
                      </Button>
                    </Link>
                    {tx.event?.slug && (
                      <Link href={`/events/${tx.event.slug}`}>
                        <Button variant="outline" size="lg">
                          {isEn ? 'Return to Event Page' : 'العودة لصفحة الفعالية'}
                        </Button>
                      </Link>
                    )}
                  </div>
                </>
              ) : tx?.targetType === 'COURSE' ||
                tx?.targetType === 'LEARNING_PATH' ||
                tx?.targetType === 'DIPLOMA' ? (
                <>
                  <CheckCircle2 className="mx-auto h-14 w-14 text-bosla-success" />
                  <h1 className="text-2xl font-extrabold text-bosla-ink">
                    {isEn
                      ? 'Your Program Access Is Now Active!'
                      : 'تم تفعيل اشتراكك في البرنامج بنجاح!'}
                  </h1>
                  <p className="text-sm text-bosla-muted">
                    {isEn ? 'Program: ' : 'البرنامج: '}
                    <strong className="text-bosla-ink">{directProgramName}</strong> •{' '}
                    {isEn ? 'Confirmed Amount: ' : 'المبلغ المؤكد: '}
                    <strong className="text-bosla-tealText">{formatEgp(tx.amountCents)}</strong>
                  </p>
                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    {tx.course?.slug ? (
                      <Link href={`/learn/${tx.course.slug}`}>
                        <Button variant="primary" size="lg">
                          {isEn ? 'Start Learning Now' : 'بدء دراسة الكورس الآن'}
                        </Button>
                      </Link>
                    ) : tx.learningPath?.slug ? (
                      <Link href={`/learning-paths/${tx.learningPath.slug}`}>
                        <Button variant="primary" size="lg">
                          {isEn ? 'Open Learning Path' : 'فتح المسار التعليمي الآن'}
                        </Button>
                      </Link>
                    ) : tx.diploma?.slug ? (
                      <Link href={`/diplomas/${tx.diploma.slug}`}>
                        <Button variant="primary" size="lg">
                          {isEn ? 'Open Diploma' : 'فتح الدبلومة الآن'}
                        </Button>
                      </Link>
                    ) : null}
                    <Link href="/student">
                      <Button variant="outline" size="lg">
                        {isEn ? 'Student Portal' : 'لوحة التعلم'}
                      </Button>
                    </Link>
                  </div>
                </>
              ) : (
                <>
                  <CheckCircle2 className="mx-auto h-14 w-14 text-bosla-success" />
                  <h1 className="text-2xl font-extrabold text-bosla-ink">
                    {isEn
                      ? 'Your BOSLA Membership Is Active!'
                      : 'تم تفعيل عضويتك في بوصلة بنجاح!'}
                  </h1>
                  <p className="text-sm text-bosla-muted">
                    {isEn ? 'Plan: ' : 'الباقة: '}
                    <strong>{pick(tx.plan, 'name').text || tx.plan?.nameAr}</strong> •{' '}
                    {isEn ? 'Confirmed Amount: ' : 'المبلغ المؤكد: '}
                    <strong>{formatEgp(tx.amountCents)}</strong>
                  </p>
                  <div className="flex flex-wrap justify-center gap-3 pt-2">
                    <Link href="/student">
                      <Button variant="primary" size="lg">
                        {isEn ? 'Go to Learning Dashboard' : 'الانتقال إلى لوحة التعلم'}
                      </Button>
                    </Link>
                    <Link href="/courses">
                      <Button variant="outline" size="lg">
                        {isEn ? 'Browse Unlocked Courses' : 'تصفح الكورسات المفتوحة'}
                      </Button>
                    </Link>
                  </div>
                </>
              )
            ) : tx?.status === 'PENDING' || tx?.status === 'INITIATED' ? (
              <>
                <Clock className="mx-auto h-14 w-14 text-bosla-warning" />
                <h1 className="text-2xl font-extrabold text-bosla-ink">
                  {isEn
                    ? 'Transaction Awaiting Payment Confirmation'
                    : 'المعاملة قيد انتظار تأكيد الدفع'}
                </h1>
                <p className="text-sm text-bosla-muted">
                  {isEn
                    ? 'Waiting for confirmation from the payment gateway. Click verify or refresh in a moment.'
                    : 'جاري انتظار تأكيد عملية الدفع من بوابة السداد والتحقق التلقائي من النتيجة...'}
                </p>
                <div className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={rechecking}
                    onClick={() => void verifyStatus(true)}
                  >
                    {rechecking
                      ? isEn
                        ? 'Checking status...'
                        : 'جاري التحقق الآن...'
                      : isEn
                        ? 'Re-verify Payment Status'
                        : 'تحقق من حالة الدفع الآن'}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <XCircle className="mx-auto h-14 w-14 text-bosla-danger" />
                <h1 className="text-2xl font-extrabold text-bosla-ink">
                  {isEn ? 'Payment Was Not Completed' : 'لم تكتمل عملية الدفع'}
                </h1>
                <p className="text-sm text-bosla-muted">
                  {isEn
                    ? 'No amount was charged. You can try again from the checkout page.'
                    : 'لم يتم خصم المبلغ. يمكنك إعادة المحاولة من صفحة الطلب.'}
                </p>
                <Link href={tx?.targetType === 'OFFLINE_EVENT' && tx?.event?.slug ? `/events/${tx.event.slug}` : '/pricing'}>
                  <Button variant="primary">
                    {tx?.targetType === 'OFFLINE_EVENT'
                      ? isEn
                        ? 'Return to Event Page'
                        : 'العودة إلى صفحة الفعالية'
                      : isEn
                        ? 'Return to Membership Plans'
                        : 'العودة إلى خطط العضوية'}
                  </Button>
                </Link>
              </>
            )}
          </Card>
        )}
      </section>
    </PublicPageLayout>
  );
}

function CheckoutResultFallback() {
  const { isEn } = useI18n();
  return (
    <PublicPageLayout>
      <div className="py-20 text-center text-sm font-bold text-bosla-muted">
        {isEn ? 'Verifying transaction...' : 'جاري التحقق...'}
      </div>
    </PublicPageLayout>
  );
}

export default function CheckoutResultPage() {
  return (
    <Suspense fallback={<CheckoutResultFallback />}>
      <CheckoutResultContent />
    </Suspense>
  );
}
