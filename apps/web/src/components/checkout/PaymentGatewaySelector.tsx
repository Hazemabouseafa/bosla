'use client';

import React, { useEffect, useId, useState } from 'react';
import { CreditCard, ShieldCheck, Wallet } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useI18n } from '@/i18n/I18nProvider';

export type CheckoutGatewayId = 'PAYMOB' | 'KASHIER' | 'SHA7NAWY' | 'EASYKASH';

export interface ActiveCheckoutGatewayOption {
  id: CheckoutGatewayId;
  nameAr: string;
  nameEn: string;
  subtitleAr: string;
  subtitleEn: string;
  mode: 'TEST' | 'LIVE';
  currency: string;
  methods: Array<{ code: string; labelAr: string; labelEn: string }>;
  defaultCartPaymentMethod: 'PAYMOB_CARD' | 'KASHIER' | 'SHA7NAWY' | 'EASYKASH';
}

export function useAvailablePaymentGateways() {
  const [loading, setLoading] = useState(true);
  const [gateways, setGateways] = useState<ActiveCheckoutGatewayOption[]>([]);
  const [selectedGateway, setSelectedGateway] = useState<CheckoutGatewayId | undefined>(undefined);

  useEffect(() => {
    let active = true;
    apiFetch<{ activeGateways?: ActiveCheckoutGatewayOption[] }>('/payments/config')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.activeGateways) ? res.activeGateways : [];
        setGateways(list);
        if (list.length > 0) {
          setSelectedGateway((prev) => (prev && list.some((g) => g.id === prev) ? prev : list[0].id));
        }
      })
      .catch(() => {
        if (active) setGateways([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return {
    loading,
    gateways,
    selectedGateway,
    setSelectedGateway,
    hasNoneAvailable: !loading && gateways.length === 0,
    isSingleGateway: !loading && gateways.length === 1,
    hasMultipleGateways: !loading && gateways.length > 1,
  };
}

export function PaymentGatewaySelector({
  gateways,
  selectedGateway,
  onSelectGateway,
  loading,
}: {
  gateways: ActiveCheckoutGatewayOption[];
  selectedGateway: CheckoutGatewayId | undefined;
  onSelectGateway: (gw: CheckoutGatewayId) => void;
  loading?: boolean;
}) {
  const { isEn } = useI18n();
  const groupId = useId();

  if (loading) return null;

  if (gateways.length === 0) {
    return (
      <div
        role="status"
        data-testid="no-payment-gateway-notice"
        className="rounded-xl border border-bosla-warning/35 bg-bosla-warning/10 px-3.5 py-2.5 text-xs font-bold text-bosla-warning"
      >
        {isEn
          ? 'No online payment gateway is currently active. Please contact support.'
          : 'لا توجد بوابة دفع إلكتروني مفعّلة حالياً من إعدادات المنصة.'}
      </div>
    );
  }

  // If exactly 1 active gateway, route directly with zero extra choice friction
  if (gateways.length === 1) {
    return null;
  }

  return (
    <fieldset
      data-testid="payment-gateway-selector"
      className="space-y-2 rounded-2xl border border-[#22307A] bg-[#0B1440]/85 p-3.5 text-start"
    >
      <legend className="px-2 text-xs font-extrabold text-[#EEF0FF] flex items-center gap-1.5">
        <ShieldCheck className="h-3.5 w-3.5 text-[#C084FC]" aria-hidden="true" />
        <span>{isEn ? 'Choose Payment Gateway' : 'اختر بوابة الدفع الإلكتروني'}</span>
      </legend>

      <div className="space-y-2">
        {gateways.map((gw) => {
          const checked = selectedGateway === gw.id;
          const Icon = gw.id === 'SHA7NAWY' ? Wallet : CreditCard;
          return (
            <label
              key={gw.id}
              data-testid={`checkout-gateway-option-${gw.id.toLowerCase()}`}
              className={`flex items-start gap-2.5 rounded-xl border p-2.5 cursor-pointer transition-colors ${
                checked
                  ? 'border-[#C084FC] bg-[#1D2B78]'
                  : 'border-[#22307A] bg-[#0F1A4A]/70 hover:border-[#5E22DC]'
              }`}
            >
              <input
                type="radio"
                name={`bosla-gateway-${groupId}`}
                value={gw.id}
                checked={checked}
                onChange={() => onSelectGateway(gw.id)}
                className="mt-1 h-4 w-4 accent-[#C084FC]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-[#EEF0FF]">
                  <Icon className="h-3.5 w-3.5 text-[#C084FC]" aria-hidden="true" />
                  <span>{isEn ? gw.nameEn : gw.nameAr}</span>
                </div>
                <p className="text-[11px] text-[#A9B1E0] mt-0.5">
                  {isEn ? gw.subtitleEn : gw.subtitleAr}
                </p>
              </div>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
