'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, CreditCard, XCircle } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';
import { PublicPageLayout } from '@/components/layout/SiteShell';
import { AlertBanner, Badge, Button, Card } from '@/components/ui/primitives';

function SandboxCheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { isEn, pick, formatEgp, formatApiError } = useI18n();
  const merchantOrderId = searchParams.get('merchantOrderId') || '';
  const queryAmountCents = Number(searchParams.get('amountCents') || '0');
  const queryItemName = searchParams.get('planName') || '';

  const [txInfo, setTxInfo] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!merchantOrderId) return;
    apiFetch<any>(`/memberships/transactions/${encodeURIComponent(merchantOrderId)}`)
      .then(setTxInfo)
      .catch(() => {});
  }, [merchantOrderId]);

  const amountCents = Number(txInfo?.amountCents ?? queryAmountCents ?? 0);
  const isEvent = txInfo?.targetType === 'OFFLINE_EVENT' || merchantOrderId.startsWith('BOSLA-EVT-');
  const itemName =
    pick(txInfo?.plan, 'name').text ||
    pick(txInfo?.event, 'title').text ||
    queryItemName ||
    (isEvent
      ? isEn
        ? 'Offline Event / Workshop Ticket'
        : 'تذكرة فعالية / كورس أوفلاين'
      : isEn
        ? 'BOSLA Academy Membership'
        : 'عضوية أكاديمية بوصلة');

  const triggerOutcome = async (outcome: 'PAID' | 'FAILED') => {
    setError(null);
    setBusy(true);
    try {
      await apiFetch('/payments/paymob/sandbox-simulate', {
        method: 'POST',
        body: JSON.stringify({ merchantOrderId, outcome }),
      });
      router.push(
        `/membership/checkout-result?merchantOrderId=${encodeURIComponent(
          merchantOrderId,
        )}`,
      );
    } catch (err: any) {
      setError(
        formatApiError(
          err?.code,
          err?.message ||
            (isEn
              ? 'Unable to process sandbox payment gateway response.'
              : 'تعذر تأكيد استجابة بوابة الدفع التجريبية.'),
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <PublicPageLayout>
      <section className="bg-bosla-deep border-b border-bosla-line pb-20 pt-10 text-bosla-ink">
        <div className="mx-auto max-w-xl px-4 text-center sm:px-6 space-y-2">
          <Badge tone="warning">
            {isEn ? 'Sandbox Payment Gateway' : 'بوابة الدفع التجريبية'}
          </Badge>
          <h1 className="text-2xl font-extrabold sm:text-3xl">
            {isEn ? 'Confirm Sandbox Payment Transaction' : 'تأكيد معاملة الدفع التجريبية'}
          </h1>
        </div>
      </section>
      <section className="relative z-10 mx-auto -mt-12 max-w-xl px-4 pb-16 sm:px-6 space-y-6">
        <Card className="p-6 sm:p-8 space-y-5">
          <p className="text-sm leading-[1.7] text-[#A9B1E0]">
            {isEvent
              ? isEn
                ? 'Note: This is a local sandbox payment interface for testing offline event seat bookings without charging real funds.'
                : 'ملاحظة: هذه واجهة دفع إلكتروني تجريبية لاختبار حجز مقاعد الفعالية الأوفلاين وتأكيد التذكرة محلياً دون خصم أي مبالغ حقيقية.'
              : isEn
                ? 'Note: This is a local sandbox payment interface for testing membership activation without charging real funds.'
                : 'ملاحظة: هذه واجهة دفع تجريبية لاختبار خطوات تفعيل العضوية محلياً دون خصم أي مبالغ حقيقية.'}
          </p>

          {error && <AlertBanner tone="danger">{error}</AlertBanner>}

          <div className="rounded-2xl border border-[#22307A] bg-[#0B1440] p-4 space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <span className="text-[#A9B1E0]">
                {isEvent ? (isEn ? 'Event:' : 'الفعالية:') : isEn ? 'Plan:' : 'الباقة:'}
              </span>
              <span className="font-extrabold text-[#EEF0FF] text-end">{itemName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#A9B1E0]">
                {isEn ? 'Reference Order ID:' : 'رقم الطلب المرجعي:'}
              </span>
              <span dir="ltr" className="font-mono text-xs font-bold text-[#8CA2FF]">
                {merchantOrderId || '—'}
              </span>
            </div>
            <div className="flex justify-between border-t border-[#22307A] pt-2">
              <span className="text-[#A9B1E0]">{isEn ? 'Total:' : 'الإجمالي:'}</span>
              <span className="text-lg font-extrabold text-[#8CA2FF]">
                {formatEgp(amountCents)}
              </span>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 pt-2">
            <Button
              variant="success"
              size="lg"
              disabled={busy || !merchantOrderId}
              onClick={() => triggerOutcome('PAID')}
            >
              <CheckCircle2 className="h-5 w-5" />
              {isEn ? 'Simulate Successful Payment' : 'تأكيد دفع تجريبي ناجح'}
            </Button>
            <Button
              variant="outline"
              size="lg"
              disabled={busy || !merchantOrderId}
              onClick={() => triggerOutcome('FAILED')}
            >
              <XCircle className="h-5 w-5 text-[#FF9CAA]" />
              {isEn ? 'Simulate Failed Payment' : 'محاكاة فشل الدفع'}
            </Button>
          </div>
          <p className="text-center text-xs text-[#A9B1E0] flex items-center justify-center gap-1">
            <CreditCard className="h-3.5 w-3.5" />
            {isEn
              ? 'No payment card details are stored on the server'
              : 'لن تُحفظ أي بيانات بطاقة داخل الخادم'}
          </p>
        </Card>
      </section>
    </PublicPageLayout>
  );
}

function SandboxCheckoutFallback() {
  const { isEn } = useI18n();
  return (
    <PublicPageLayout>
      <div className="py-20 text-center text-sm font-bold text-[#A9B1E0]">
        {isEn ? 'Preparing checkout...' : 'جاري التجهيز...'}
      </div>
    </PublicPageLayout>
  );
}

export default function SandboxCheckoutPage() {
  return (
    <Suspense fallback={<SandboxCheckoutFallback />}>
      <SandboxCheckoutContent />
    </Suspense>
  );
}
