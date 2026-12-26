'use client';

import { TextInput } from '@/components/ui/FormControls';
import { LoadingIcon } from '@/components/ui/LoadingIcon';
import React, { useCallback, useEffect, useId, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  RefreshCw,
  Save,
  ShieldCheck,
  Wallet,
  CreditCard,
  AlertTriangle,
} from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import { AdminPaymobSettingsPanel } from '@/components/admin/AdminPaymobSettingsPanel';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  Field,
  inputClassName,
} from '@/components/ui/primitives';

interface MaskedSecretFieldProps {
  id: string;
  label: string;
  hint?: string;
  hasStored: boolean;
  maskedPreview?: string;
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  testId?: string;
}

function MaskedSecretField({
  id,
  label,
  hint,
  hasStored,
  maskedPreview,
  value,
  onChange,
  placeholder,
  testId,
}: MaskedSecretFieldProps) {
  const { isEn } = useI18n();
  const [replacing, setReplacing] = useState(!hasStored);
  const [revealed, setRevealed] = useState(false);
  const prevHasStored = React.useRef(hasStored);
  const prevValue = React.useRef(value);

  useEffect(() => {
    if (!hasStored) {
      setReplacing(true);
    } else if ((!prevHasStored.current && !value) || (prevValue.current && !value)) {
      setReplacing(false);
      setRevealed(false);
    }
    prevHasStored.current = hasStored;
    prevValue.current = value;
  }, [hasStored, value]);

  return (
    <div className="space-y-1.5 rounded-xl border border-bosla-line bg-bosla-abyss/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-extrabold text-bosla-ink flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5 text-bosla-primary" aria-hidden="true" />
          <span>{label}</span>
        </label>
        <div className="flex items-center gap-2">
          {hasStored ? (
            <Badge tone="success">
              {isEn ? `Configured (${maskedPreview || '••••'})` : `تم الإعداد (${maskedPreview || '••••'})`}
            </Badge>
          ) : (
            <Badge tone="neutral">{isEn ? 'Not set' : 'غير مُعد'}</Badge>
          )}
          {hasStored && (
            <button
              type="button"
              onClick={() => {
                setReplacing((prev) => !prev);
                if (replacing) onChange('');
              }}
              className="rounded-lg border border-bosla-line px-2 py-0.5 text-[11px] font-bold text-bosla-ink hover:bg-bosla-surface focus-visible:outline-2 focus-visible:outline-bosla-primary"
            >
              {replacing
                ? isEn
                  ? 'Keep saved'
                  : 'إبقاء القيمة المحفوظة'
                : isEn
                  ? 'Replace secret'
                  : 'استبدال القيمة'}
            </button>
          )}
        </div>
      </div>

      {hint && <p className="text-[11px] text-bosla-muted leading-relaxed">{hint}</p>}

      {replacing ? (
        <div dir="ltr" className="relative flex items-center">
          <input
            id={id}
            data-testid={testId}
            dir="ltr"
            type={revealed ? 'text' : 'password'}
            autoComplete="new-password"
            spellCheck={false}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={`${inputClassName} pr-10 text-left font-mono text-xs`}
          />
          <button
            type="button"
            aria-label={isEn ? 'Toggle secret visibility' : 'إظهار أو إخفاء القيمة السرية'}
            aria-pressed={revealed}
            onClick={() => setRevealed((r) => !r)}
            className="absolute inset-y-0 right-2 flex items-center px-1.5 text-bosla-muted hover:text-bosla-ink focus-visible:outline-2 focus-visible:outline-bosla-primary"
          >
            {revealed ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      ) : (
        <p className="text-[11px] text-bosla-muted font-mono" dir="ltr">
          {maskedPreview || '••••••••'} — {isEn ? 'Encrypted AES-256-GCM (leave blank on save to keep)' : 'مشفّر AES-256-GCM (يُحتفظ به تلقائياً عند الحفظ)'}
        </p>
      )}
    </div>
  );
}

function CopyableUrlRow({
  label,
  url,
  copiedKey,
  onCopy,
}: {
  label: string;
  url: string;
  copiedKey: string | null;
  onCopy: (label: string, val: string) => void;
}) {
  const { isEn } = useI18n();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-bosla-line bg-bosla-abyss/60 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] font-bold text-bosla-muted">{label}</p>
        <p dir="ltr" className="truncate font-mono text-xs text-bosla-ink">
          {url}
        </p>
      </div>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => onCopy(label, url)}
      >
        {copiedKey === label ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
        <span>{copiedKey === label ? (isEn ? 'Copied' : 'تم النسخ') : isEn ? 'Copy' : 'نسخ'}</span>
      </Button>
    </div>
  );
}

export function AdminPaymentGatewaysPanel() {
  const { pushToast } = useAuth();
  const { isEn } = useI18n();
  const uid = useId();

  const [loading, setLoading] = useState(true);
  const [gatewaysData, setGatewaysData] = useState<any | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Kashier state
  const [kashierEnabled, setKashierEnabled] = useState(false);
  const [kashierMode, setKashierMode] = useState<'TEST' | 'LIVE'>('TEST');
  const [kashierCurrency, setKashierCurrency] = useState('EGP');
  const [kashierAllowedMethods, setKashierAllowedMethods] = useState('card,wallet');
  const [kashierTestMid, setKashierTestMid] = useState('');
  const [kashierTestApiKey, setKashierTestApiKey] = useState('');
  const [kashierTestSecretKey, setKashierTestSecretKey] = useState('');
  const [kashierLiveMid, setKashierLiveMid] = useState('');
  const [kashierLiveApiKey, setKashierLiveApiKey] = useState('');
  const [kashierLiveSecretKey, setKashierLiveSecretKey] = useState('');
  const [kashierSaving, setKashierSaving] = useState(false);
  const [kashierVerifying, setKashierVerifying] = useState(false);
  const [kashierStatusMsg, setKashierStatusMsg] = useState<string | null>(null);

  // Sha7nawy state
  const [shaEnabled, setShaEnabled] = useState(false);
  const [shaAppName, setShaAppName] = useState('BOSLA Academy');
  const [shaCurrency, setShaCurrency] = useState('EGP');
  const [shaMethods, setShaMethods] = useState<string[]>(['vf_cash', 'or_cash', 'et_cash']);
  const [shaPublicKey, setShaPublicKey] = useState('');
  const [shaSecretKey, setShaSecretKey] = useState('');
  const [shaSaving, setShaSaving] = useState(false);
  const [shaVerifying, setShaVerifying] = useState(false);
  const [shaStatusMsg, setShaStatusMsg] = useState<string | null>(null);

  // EasyKash state
  const [easyEnabled, setEasyEnabled] = useState(false);
  const [easyCurrency, setEasyCurrency] = useState('EGP');
  const [easyPaymentOptionsText, setEasyPaymentOptionsText] = useState('2, 3, 4, 5, 6');
  const [easyCashExpiry, setEasyCashExpiry] = useState('3');
  const [easyApiKey, setEasyApiKey] = useState('');
  const [easyHmacSecret, setEasyHmacSecret] = useState('');
  const [easySaving, setEasySaving] = useState(false);
  const [easyVerifying, setEasyVerifying] = useState(false);
  const [easyStatusMsg, setEasyStatusMsg] = useState<string | null>(null);

  const hydrateFromServer = useCallback((res: any) => {
    setGatewaysData(res);
    const k = res?.kashier;
    if (k) {
      setKashierEnabled(Boolean(k.isEnabled));
      setKashierMode(k.mode === 'LIVE' ? 'LIVE' : 'TEST');
      setKashierCurrency(k.currency || 'EGP');
      setKashierAllowedMethods(k.allowedMethods || 'card,wallet');
      setKashierTestMid(k.testMerchantId || '');
      setKashierLiveMid(k.liveMerchantId || '');
      setKashierTestApiKey('');
      setKashierTestSecretKey('');
      setKashierLiveApiKey('');
      setKashierLiveSecretKey('');
    }
    const s = res?.sha7nawy;
    if (s) {
      setShaEnabled(Boolean(s.isEnabled));
      setShaAppName(s.appName || 'BOSLA Academy');
      setShaCurrency(s.currency || 'EGP');
      setShaMethods(Array.isArray(s.methods) && s.methods.length > 0 ? s.methods : ['vf_cash', 'or_cash', 'et_cash']);
      setShaPublicKey('');
      setShaSecretKey('');
    }
    const ek = res?.easykash;
    if (ek) {
      setEasyEnabled(Boolean(ek.isEnabled));
      setEasyCurrency(ek.currency || 'EGP');
      const opts = Array.isArray(ek.paymentOptions) && ek.paymentOptions.length > 0 ? ek.paymentOptions : [2, 3, 4, 5, 6];
      setEasyPaymentOptionsText(opts.join(', '));
      setEasyCashExpiry(String(ek.cashExpiry || 3));
      setEasyApiKey('');
      setEasyHmacSecret('');
    }
  }, []);

  const loadGateways = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<any>('/admin/payments/gateways');
      hydrateFromServer(res);
    } catch {
      // Paymob card below also loads its own state cleanly if needed
    } finally {
      setLoading(false);
    }
  }, [hydrateFromServer]);

  useEffect(() => {
    void loadGateways();
  }, [loadGateways]);

  const handleCopy = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedKey(label);
      setTimeout(() => setCopiedKey(null), 2000);
      pushToast(isEn ? `Copied ${label}` : `تم نسخ ${label}`, 'success');
    } catch {
      pushToast(isEn ? 'Copy failed' : 'تعذر النسخ التلقائي', 'error');
    }
  };

  const handleSaveKashier = async (e: React.FormEvent) => {
    e.preventDefault();
    setKashierSaving(true);
    setKashierStatusMsg(null);
    try {
      const updated = await apiFetch<any>('/admin/payments/gateways/kashier', {
        method: 'PUT',
        body: JSON.stringify({
          isEnabled: kashierEnabled,
          mode: kashierMode,
          currency: kashierCurrency,
          allowedMethods: kashierAllowedMethods,
          testMerchantId: kashierTestMid,
          testApiKey: kashierTestApiKey || undefined,
          testSecretKey: kashierTestSecretKey || undefined,
          liveMerchantId: kashierLiveMid,
          liveApiKey: kashierLiveApiKey || undefined,
          liveSecretKey: kashierLiveSecretKey || undefined,
        }),
      });
      setGatewaysData((prev: any) => ({ ...(prev || {}), kashier: updated }));
      await loadGateways();
      setKashierTestApiKey('');
      setKashierTestSecretKey('');
      setKashierLiveApiKey('');
      setKashierLiveSecretKey('');
      setKashierStatusMsg(
        isEn
          ? 'Kashier settings saved & encrypted. Run "Test Connection" to verify live connectivity.'
          : 'تم حفظ بيانات Kashier وتشفير المفاتيح بنجاح — اضغط «اختبار الاتصال» للتحقق.',
      );
      pushToast(isEn ? 'Kashier settings saved' : 'تم حفظ إعدادات Kashier', 'success');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Save failed' : 'تعذر حفظ إعدادات Kashier'), 'error');
    } finally {
      setKashierSaving(false);
    }
  };

  const handleVerifyKashier = async () => {
    setKashierVerifying(true);
    try {
      const res = await apiFetch<any>('/admin/payments/gateways/kashier/verify', {
        method: 'POST',
      });
      setKashierStatusMsg(res?.messageAr || '');
      await loadGateways();
      pushToast(
        res?.connectionVerified
          ? isEn
            ? 'Kashier connection verified!'
            : 'تم التحقق من الاتصال ببوابة Kashier بنجاح'
          : res?.messageAr || 'لم تكتمل جاهزية الاتصال',
        res?.connectionVerified ? 'success' : 'info',
      );
    } catch (err: any) {
      pushToast(err?.message || 'تعذر اختبار الاتصال مع Kashier', 'error');
    } finally {
      setKashierVerifying(false);
    }
  };

  const handleSaveSha7nawy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (shaMethods.length === 0) {
      pushToast(isEn ? 'Select at least one wallet method' : 'اختر وسيلة محفظة واحدة على الأقل', 'error');
      return;
    }
    setShaSaving(true);
    setShaStatusMsg(null);
    try {
      const updated = await apiFetch<any>('/admin/payments/gateways/sha7nawy', {
        method: 'PUT',
        body: JSON.stringify({
          isEnabled: shaEnabled,
          mode: 'LIVE',
          currency: shaCurrency,
          appName: shaAppName,
          methods: shaMethods,
          publicKey: shaPublicKey || undefined,
          secretKey: shaSecretKey || undefined,
        }),
      });
      setGatewaysData((prev: any) => ({ ...(prev || {}), sha7nawy: updated }));
      await loadGateways();
      setShaPublicKey('');
      setShaSecretKey('');
      setShaStatusMsg(
        isEn
          ? 'Sha7nawy credentials saved & encrypted. Run "Test Connection" to confirm connectivity.'
          : 'تم حفظ بيانات شحناوي وتشفيرها بنجاح — اضغط «اختبار الاتصال» للتحقق.',
      );
      pushToast(isEn ? 'Sha7nawy settings saved' : 'تم حفظ إعدادات شحناوي', 'success');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Save failed' : 'تعذر حفظ إعدادات شحناوي'), 'error');
    } finally {
      setShaSaving(false);
    }
  };

  const handleVerifySha7nawy = async () => {
    setShaVerifying(true);
    try {
      const res = await apiFetch<any>('/admin/payments/gateways/sha7nawy/verify', {
        method: 'POST',
      });
      setShaStatusMsg(res?.messageAr || '');
      await loadGateways();
      pushToast(
        res?.connectionVerified
          ? isEn
            ? 'Sha7nawy connection verified!'
            : 'تم التحقق من الاتصال بشحناوي بنجاح'
          : res?.messageAr || 'تعذر التحقق من الاتصال',
        res?.connectionVerified ? 'success' : 'info',
      );
    } catch (err: any) {
      pushToast(err?.message || 'تعذر اختبار الاتصال بشحناوي', 'error');
    } finally {
      setShaVerifying(false);
    }
  };

  const handleSaveEasykash = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedOptions = Array.from(
      new Set(
        easyPaymentOptionsText
          .split(/[,\s]+/)
          .map((token) => Number(token.trim()))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 99),
      ),
    );
    if (parsedOptions.length === 0) {
      pushToast(
        isEn ? 'Enter at least one valid numeric EasyKash payment option ID' : 'أدخل رقم قناة دفع صالحاً واحداً على الأقل لبوابة EasyKash',
        'error',
      );
      return;
    }
    const expiryHours = Math.min(168, Math.max(1, Number(easyCashExpiry) || 3));
    setEasySaving(true);
    setEasyStatusMsg(null);
    try {
      const updated = await apiFetch<any>('/admin/payments/gateways/easykash', {
        method: 'PUT',
        body: JSON.stringify({
          isEnabled: easyEnabled,
          mode: 'LIVE',
          currency: easyCurrency,
          paymentOptions: parsedOptions,
          cashExpiry: expiryHours,
          apiKey: easyApiKey || undefined,
          hmacSecret: easyHmacSecret || undefined,
        }),
      });
      setGatewaysData((prev: any) => ({ ...(prev || {}), easykash: updated }));
      await loadGateways();
      setEasyApiKey('');
      setEasyHmacSecret('');
      setEasyStatusMsg(
        isEn
          ? 'EasyKash credentials saved & encrypted. Run "Test Connection" to confirm connectivity.'
          : 'تم حفظ بيانات EasyKash وتشفير المفاتيح بنجاح — اضغط «اختبار الاتصال» للتحقق.',
      );
      pushToast(isEn ? 'EasyKash settings saved' : 'تم حفظ إعدادات EasyKash', 'success');
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Save failed' : 'تعذر حفظ إعدادات EasyKash'), 'error');
    } finally {
      setEasySaving(false);
    }
  };

  const handleVerifyEasykash = async () => {
    setEasyVerifying(true);
    try {
      const res = await apiFetch<any>('/admin/payments/gateways/easykash/verify', {
        method: 'POST',
      });
      setEasyStatusMsg(res?.messageAr || '');
      await loadGateways();
      pushToast(
        res?.connectionVerified
          ? isEn
            ? 'EasyKash connection verified!'
            : 'تم التحقق من الاتصال ببوابة EasyKash بنجاح'
          : res?.messageAr || 'لم تكتمل جاهزية الاتصال',
        res?.connectionVerified ? 'success' : 'info',
      );
    } catch (err: any) {
      pushToast(err?.message || 'تعذر اختبار الاتصال مع EasyKash', 'error');
    } finally {
      setEasyVerifying(false);
    }
  };

  const kashier = gatewaysData?.kashier;
  const sha7nawy = gatewaysData?.sha7nawy;
  const easykash = gatewaysData?.easykash;
  const paymob = gatewaysData?.paymob;

  const kashierHooks = gatewaysData?.webhooks?.kashier || kashier?.webhooks;
  const shaHooks = gatewaysData?.webhooks?.sha7nawy || sha7nawy?.webhooks;
  const easyHooks = gatewaysData?.webhooks?.easykash || easykash?.webhooks;

  const renderConnectionBadge = (cfg: any) => {
    if (!cfg) return <Badge tone="neutral">{isEn ? 'Loading' : 'جاري التحميل'}</Badge>;
    if (cfg.lastVerifyStatus === 'READY' || cfg.connectionVerified) {
      return <Badge tone="success">{isEn ? 'Connection Verified' : 'تم التحقق من الاتصال'}</Badge>;
    }
    if (cfg.lastVerifyStatus === 'AUTH_FAILED') {
      return <Badge tone="danger">{isEn ? 'Auth Rejected' : 'بيانات الربط مرفوضة'}</Badge>;
    }
    if (cfg.lastVerifyStatus === 'NO_TRANSACTION') {
      return <Badge tone="warning">{isEn ? 'No previous transaction' : 'لا توجد عملية سابقة للتحقق'}</Badge>;
    }
    if (['REFERENCE_MISMATCH', 'INQUIRY_FAILED', 'SERVER_ERROR', 'UNREACHABLE'].includes(cfg.lastVerifyStatus)) {
      return <Badge tone="danger">{isEn ? 'Verification failed' : 'تعذر التحقق'}</Badge>;
    }
    if (cfg.savedCredentialsPresent) {
      return <Badge tone="warning">{isEn ? 'Saved (Not Tested)' : 'البيانات محفوظة (غير مختبرة)'}</Badge>;
    }
    return <Badge tone="neutral">{isEn ? 'Credentials Missing' : 'بيانات غير مكتملة'}</Badge>;
  };

  const WALLET_OPTIONS: Array<{ id: string; labelAr: string; labelEn: string }> = [
    { id: 'vf_cash', labelAr: 'فودافون كاش (vf_cash)', labelEn: 'Vodafone Cash (vf_cash)' },
    { id: 'or_cash', labelAr: 'أورانج كاش (or_cash)', labelEn: 'Orange Cash (or_cash)' },
    { id: 'et_cash', labelAr: 'اتصالات كاش (et_cash)', labelEn: 'Etisalat Cash (et_cash)' },
  ];

  return (
    <div className="space-y-8" data-testid="admin-payment-gateways-panel">
      {/* Unified Payment Gateways Overview Banner */}
      <Card className="p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-black text-bosla-ink flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-bosla-primary" aria-hidden="true" />
              <span>{isEn ? 'Payment Settings (Paymob, Kashier, Sha7nawy & EasyKash)' : 'إعدادات الدفع (Paymob • Kashier • شحناوي • EasyKash)'}</span>
            </h2>
            <p className="text-xs text-bosla-muted max-w-3xl leading-relaxed">
              {isEn
                ? 'Configure academy merchant credentials, active environments (Test/Live), and gateway activation toggles in one place without touching code or redeploying. When 1 electronic gateway is active, checkout routes directly; when multiple are active, students choose cleanly.'
                : 'أدخل بيانات حساب الأكاديمية لكل بوابة وفعّل أو عطّل أي بوابة في أي وقت بدون تعديل كود أو إعادة نشر. عند تفعيل بوابة واحدة يتم التحويل لها مباشرة في الدفع، وعند تفعيل أكثر من بوابة تظهر البوابات المفعّلة للمتدرب للاختيار.'}
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void loadGateways()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{isEn ? 'Refresh Status' : 'تحديث الحالة'}</span>
          </Button>
        </div>

        {/* 4 Gateway Overview Cards */}
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              key: 'PAYMOB',
              title: 'Paymob Accept مصر',
              subtitle: isEn ? 'Cards, wallets & iFrame / Unified Intention' : 'البطاقات البنكية والمحافظ',
              cfg: paymob,
              icon: <CreditCard className="h-4 w-4 text-bosla-primary" />,
            },
            {
              key: 'KASHIER',
              title: 'Kashier (كاشير)',
              subtitle: isEn ? 'Hosted Payment Sessions v3 (Test / Live)' : 'جلسات الدفع المستضافة v3 (تجريبي / فعلي)',
              cfg: kashier,
              icon: <CreditCard className="h-4 w-4 text-bosla-primary" />,
            },
            {
              key: 'SHA7NAWY',
              title: isEn ? 'Sha7nawy Gate' : 'شحناوي (Sha7nawy)',
              subtitle: isEn ? 'Egyptian Wallets Payment Link v2' : 'روابط دفع المحافظ الإلكترونية v2',
              cfg: sha7nawy,
              icon: <Wallet className="h-4 w-4 text-bosla-primary" />,
            },
            {
              key: 'EASYKASH',
              title: 'EasyKash (إيزي كاش)',
              subtitle: isEn ? 'DirectPayV1 (Cards, Wallets, Fawry & Aman)' : 'الدفع المباشر v1 (بطاقات، محافظ، فوري، أمان)',
              cfg: easykash,
              icon: <CreditCard className="h-4 w-4 text-bosla-primary" />,
            },
          ].map((item) => (
            <div
              key={item.key}
              data-testid={`gateway-summary-${item.key.toLowerCase()}`}
              className="rounded-xl border border-bosla-line bg-bosla-abyss/45 p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-bosla-ink flex items-center gap-1.5">
                  {item.icon}
                  {item.title}
                </span>
                <Badge tone={gatewaysData?.checkoutGatewayIds?.includes(item.key) ? 'success' : 'neutral'}>
                  {gatewaysData?.checkoutGatewayIds?.includes(item.key)
                    ? (isEn ? 'Available at checkout' : 'متاحة للدفع')
                    : item.cfg?.isEnabled ? (isEn ? 'Enabled, unavailable' : 'مفعّلة وغير متاحة للدفع') : isEn ? 'Disabled' : 'معطلة'}
                </Badge>
              </div>
              <p className="text-[11px] text-bosla-muted">{item.subtitle}</p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge tone={item.cfg?.mode === 'LIVE' ? 'purple' : 'warning'}>
                  {item.cfg?.mode === 'LIVE' ? 'LIVE' : 'TEST'}
                </Badge>
                {renderConnectionBadge(item.cfg)}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* 1. KASHIER CONFIGURATION */}
      <Card className="p-6 space-y-5" data-testid="admin-kashier-settings-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bosla-line pb-4">
          <div>
            <h3 className="text-lg font-extrabold text-bosla-ink">
              {isEn ? 'Kashier Payment Gateway (v3)' : 'بوابة كاشير (Kashier v3)'}
            </h3>
            <p className="text-xs text-bosla-muted">
              {isEn
                ? 'Connect Test (test-api.kashier.io) and Live (api.kashier.io) merchant credentials with HMAC-SHA256 webhook verification.'
                : 'ربط بيئة الاختبار والبيئة الفعلية عبر جلسات كاشير v3 والتحقق بتوقيع HMAC-SHA256.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {renderConnectionBadge(kashier)}
            <Badge tone={kashierEnabled ? 'success' : 'neutral'}>
              {kashierEnabled ? (isEn ? 'Active' : 'مفعّلة للدفع') : isEn ? 'Disabled' : 'معطلة'}
            </Badge>
          </div>
        </div>

        <form onSubmit={handleSaveKashier} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="flex items-center gap-2.5 rounded-xl border border-bosla-line bg-bosla-abyss/50 px-3.5 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                data-testid="kashier-enable-toggle"
                checked={kashierEnabled}
                onChange={(e) => setKashierEnabled(e.target.checked)}
                className="h-4 w-4 accent-bosla-primary"
              />
              <span className="text-xs font-extrabold text-bosla-ink">
                {isEn ? 'Enable Kashier in checkout' : 'تفعيل Kashier في الدفع'}
              </span>
            </label>

            <fieldset className="rounded-xl border border-bosla-line bg-bosla-abyss/50 px-3.5 py-2">
              <legend className="text-[11px] font-bold text-bosla-muted px-1">
                {isEn ? 'Operating Mode' : 'وضع التشغيل'}
              </legend>
              <div className="flex items-center gap-4 pt-1">
                <label className="flex items-center gap-1.5 text-xs font-bold text-bosla-ink cursor-pointer">
                  <input
                    type="radio"
                    name={`${uid}-kashier-mode`}
                    value="TEST"
                    checked={kashierMode === 'TEST'}
                    onChange={() => setKashierMode('TEST')}
                  />
                  <span>{isEn ? 'Test (Sandbox)' : 'اختبار (Test)'}</span>
                </label>
                <label className="flex items-center gap-1.5 text-xs font-bold text-bosla-ink cursor-pointer">
                  <input
                    type="radio"
                    name={`${uid}-kashier-mode`}
                    value="LIVE"
                    checked={kashierMode === 'LIVE'}
                    onChange={() => setKashierMode('LIVE')}
                  />
                  <span>{isEn ? 'Live Production' : 'فعلي (Live)'}</span>
                </label>
              </div>
            </fieldset>

            <Field id={`${uid}-kashier-methods`} label={isEn ? 'Allowed Methods' : 'وسائل الدفع المسموحة'}>
              <select
                id={`${uid}-kashier-methods`}
                value={kashierAllowedMethods}
                onChange={(e) => setKashierAllowedMethods(e.target.value)}
                className={inputClassName}
              >
                <option value="card,wallet">{isEn ? 'Cards & Wallets (card,wallet)' : 'بطاقات ومحافظ إلكترونية'}</option>
                <option value="card">{isEn ? 'Cards Only (card)' : 'البطاقات البنكية فقط'}</option>
                <option value="wallet">{isEn ? 'Wallets Only (wallet)' : 'المحافظ الإلكترونية فقط'}</option>
              </select>
            </Field>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            {/* Test Environment */}
            <fieldset className="space-y-3 rounded-2xl border border-bosla-line p-4">
              <legend className="px-2 text-xs font-extrabold text-bosla-ink">
                {isEn ? 'Test Credentials (test-api.kashier.io)' : 'بيانات بيئة الاختبار (Test)'}
              </legend>
              <Field
                id={`${uid}-k-test-mid`}
                label="Merchant ID (MID-...)"
                hint={
                  isEn
                    ? 'Kashier Dashboard -> Profile / API Keys (starts with MID-)'
                    : 'من لوحة تحكم Kashier ← API Keys (يبدأ غالباً بـ MID-)'
                }
              >
                <input
                  id={`${uid}-k-test-mid`}
                  data-testid="kashier-input-test-merchantId"
                  dir="ltr"
                  value={kashierTestMid}
                  onChange={(e) => setKashierTestMid(e.target.value)}
                  placeholder="MID-XXXX-XXX"
                  className={`${inputClassName} font-mono text-xs`}
                />
              </Field>
              <MaskedSecretField
                id={`${uid}-k-test-apikey`}
                testId="kashier-input-test-apiKey"
                label="Payment API Key (Test)"
                hint={
                  isEn
                    ? 'Sent in `api-key` header and used to verify `x-kashier-signature`.'
                    : 'يُنسخ من API Keys ويُستخدم في الترويسة والتحقق من توقيع الويبهوك.'
                }
                hasStored={Boolean(kashier?.hasTestApiKey)}
                maskedPreview={kashier?.testApiKeyMasked}
                value={kashierTestApiKey}
                onChange={setKashierTestApiKey}
                placeholder="Payment API Key..."
              />
              <MaskedSecretField
                id={`${uid}-k-test-secret`}
                testId="kashier-input-test-secretKey"
                label="Secret Key (Test)"
                hint={
                  isEn
                    ? 'From Secret Keys (e.g. ksk_test_...). Sent in Authorization header.'
                    : 'من Secret Keys في لوحة Kashier (يبدأ غالباً بـ ksk_test_).'
                }
                hasStored={Boolean(kashier?.hasTestSecretKey)}
                maskedPreview={kashier?.testSecretKeyMasked}
                value={kashierTestSecretKey}
                onChange={setKashierTestSecretKey}
                placeholder="ksk_test_..."
              />
            </fieldset>

            {/* Live Environment */}
            <fieldset className="space-y-3 rounded-2xl border border-bosla-line p-4">
              <legend className="px-2 text-xs font-extrabold text-bosla-ink">
                {isEn ? 'Live Production Credentials (api.kashier.io)' : 'بيانات التشغيل الفعلي (Live)'}
              </legend>
              <Field
                id={`${uid}-k-live-mid`}
                label="Merchant ID (Live MID-...)"
                hint={
                  isEn
                    ? 'Your live Merchant ID on Kashier after KYC approval'
                    : 'معرّف التاجر للبيئة الحية من لوحة Kashier.'
                }
              >
                <input
                  id={`${uid}-k-live-mid`}
                  data-testid="kashier-input-live-merchantId"
                  dir="ltr"
                  value={kashierLiveMid}
                  onChange={(e) => setKashierLiveMid(e.target.value)}
                  placeholder="MID-XXXX-XXX"
                  className={`${inputClassName} font-mono text-xs`}
                />
              </Field>
              <MaskedSecretField
                id={`${uid}-k-live-apikey`}
                testId="kashier-input-live-apiKey"
                label="Payment API Key (Live)"
                hasStored={Boolean(kashier?.hasLiveApiKey)}
                maskedPreview={kashier?.liveApiKeyMasked}
                value={kashierLiveApiKey}
                onChange={setKashierLiveApiKey}
                placeholder="Live Payment API Key..."
              />
              <MaskedSecretField
                id={`${uid}-k-live-secret`}
                testId="kashier-input-live-secretKey"
                label="Secret Key (Live)"
                hasStored={Boolean(kashier?.hasLiveSecretKey)}
                maskedPreview={kashier?.liveSecretKeyMasked}
                value={kashierLiveSecretKey}
                onChange={setKashierLiveSecretKey}
                placeholder="ksk_live_..."
              />
            </fieldset>
          </div>

          {kashierHooks && (
            <div className="space-y-2 rounded-xl border border-bosla-line bg-bosla-abyss/35 p-3.5">
              <p className="text-xs font-extrabold text-bosla-ink flex items-center gap-1.5">
                <HelpCircle className="h-3.5 w-3.5 text-bosla-primary" />
                {isEn ? 'Kashier Webhook & Redirect URLs' : 'روابط الـ Webhook والعودة (تُضبط في لوحة Kashier وتُرسل تلقائياً بالجلسة)'}
              </p>
              <div className="grid gap-2 md:grid-cols-2">
                <CopyableUrlRow
                  label="Kashier Webhook URL (Unified)"
                  url={kashierHooks.transactionWebhookUrl}
                  copiedKey={copiedKey}
                  onCopy={handleCopy}
                />
                <CopyableUrlRow
                  label="Kashier Commerce Webhook URL"
                  url={kashierHooks.commerceWebhookUrl}
                  copiedKey={copiedKey}
                  onCopy={handleCopy}
                />
              </div>
            </div>
          )}

          {(kashierStatusMsg || kashier?.lastVerifyMessageAr) && (
            <AlertBanner
              tone={kashier?.lastVerifyStatus === 'READY' ? 'success' : kashier?.lastVerifyStatus === 'AUTH_FAILED' ? 'danger' : 'info'}
            >
              {kashierStatusMsg || kashier?.lastVerifyMessageAr}
            </AlertBanner>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" loading={kashierSaving} data-testid="kashier-save-btn">
              {kashierSaving ? <LoadingIcon className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              <span>{isEn ? 'Save Kashier Settings' : 'حفظ إعدادات Kashier'}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              loading={kashierVerifying}
              data-testid="kashier-verify-btn"
              onClick={() => void handleVerifyKashier()}
            >
              {kashierVerifying ? <LoadingIcon className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              <span>{isEn ? 'Test Connection (No Charge)' : 'اختبار الاتصال (بدون خصم)'}</span>
            </Button>
          </div>
        </form>
      </Card>

      {/* 2. SHA7NAWY GATE CONFIGURATION */}
      <Card className="p-6 space-y-5" data-testid="admin-sha7nawy-settings-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bosla-line pb-4">
          <div>
            <h3 className="text-lg font-extrabold text-bosla-ink">
              {isEn ? 'Sha7nawy Gate — Mobile Wallets (v2)' : 'بوابة شحناوي — محافظ مصر الإلكترونية (v2)'}
            </h3>
            <p className="text-xs text-bosla-muted">
              {isEn
                ? 'Connect Sha7nawy Gate (gate.sha7nawy.com) Payment Link v2 for Vodafone Cash, Orange Cash & Etisalat Cash.'
                : 'ربط تدفق روابط الدفع v2 من شحناوي لمحافظ فودافون كاش وأورانج كاش واتصالات كاش عبر الخادم الرسمي.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {renderConnectionBadge(sha7nawy)}
            <Badge tone={shaEnabled ? 'success' : 'neutral'}>
              {shaEnabled ? (isEn ? 'Active' : 'مفعّلة للدفع') : isEn ? 'Disabled' : 'معطلة'}
            </Badge>
          </div>
        </div>

        <AlertBanner tone="info">
          <span className="inline-flex items-center gap-1.5 text-xs">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {isEn
              ? 'Sha7nawy API v2 operates on https://gate.sha7nawy.com with Public Key + Secret Key + X-App-Name. Testing connection uses a non-charging lookup without initiating wallet deductions.'
              : 'واجهة شحناوي v2 تعمل عبر الخادم الرسمي https://gate.sha7nawy.com باستخدام Public Key وSecret Key وApp Name. اختبار الاتصال يتم بالاستعلام فقط بدون إنشاء أي دفعة أو خصم.'}
          </span>
        </AlertBanner>

        <form onSubmit={handleSaveSha7nawy} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="flex items-center gap-2.5 rounded-xl border border-bosla-line bg-bosla-abyss/50 px-3.5 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                data-testid="sha7nawy-enable-toggle"
                checked={shaEnabled}
                onChange={(e) => setShaEnabled(e.target.checked)}
                className="h-4 w-4 accent-bosla-primary"
              />
              <span className="text-xs font-extrabold text-bosla-ink">
                {isEn ? 'Enable Sha7nawy in checkout' : 'تفعيل شحناوي في الدفع'}
              </span>
            </label>

            <Field
              id={`${uid}-sha-appname`}
              label="App Name (X-App-Name)"
              hint={
                isEn
                  ? 'Merchant app header sent on payment link creation'
                  : 'الاسم المعتمد لتطبيق الأكاديمية في ترويسة X-App-Name'
              }
            >
              <TextInput
                id={`${uid}-sha-appname`}
                data-testid="sha7nawy-input-appName"
                value={shaAppName}
                onChange={(e) => setShaAppName(e.target.value)}
                placeholder="BOSLA Academy"
              />
            </Field>

            <Field id={`${uid}-sha-currency`} label={isEn ? 'Currency' : 'العملة'}>
              <select
                id={`${uid}-sha-currency`}
                value={shaCurrency}
                onChange={(e) => setShaCurrency(e.target.value)}
                className={inputClassName}
              >
                <option value="EGP">EGP — جنيه مصري</option>
              </select>
            </Field>
          </div>

          <fieldset className="rounded-xl border border-bosla-line p-4 space-y-2">
            <legend className="px-2 text-xs font-extrabold text-bosla-ink">
              {isEn ? 'Enabled E-Wallet Methods' : 'المحافظ الإلكترونية المتاحة على رابط الدفع'}
            </legend>
            <div className="flex flex-wrap gap-4">
              {WALLET_OPTIONS.map((w) => {
                const checked = shaMethods.includes(w.id);
                return (
                  <label key={w.id} className="flex items-center gap-2 text-xs font-bold text-bosla-ink cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setShaMethods((prev) =>
                          prev.includes(w.id) ? prev.filter((x) => x !== w.id) : [...prev, w.id],
                        )
                      }
                      className="h-4 w-4 accent-bosla-primary"
                    />
                    <span>{isEn ? w.labelEn : w.labelAr}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-4 lg:grid-cols-2">
            <MaskedSecretField
              id={`${uid}-sha-pub`}
              testId="sha7nawy-input-publicKey"
              label="Public Key (Authorization for Payment Link Create)"
              hint={
                isEn
                  ? 'From Sha7nawy Gate Merchant Dashboard -> API Keys -> Public Key'
                  : 'من لوحة تاجر شحناوي ← API Keys ← Public Key (يُستخدم لإنشاء روابط الدفع).'
              }
              hasStored={Boolean(sha7nawy?.hasPublicKey)}
              maskedPreview={sha7nawy?.publicKeyMasked}
              value={shaPublicKey}
              onChange={setShaPublicKey}
              placeholder="Public Key..."
            />
            <MaskedSecretField
              id={`${uid}-sha-sec`}
              testId="sha7nawy-input-secretKey"
              label="Secret Key (Info Lookup & Webhook Verification)"
              hint={
                isEn
                  ? 'From Sha7nawy Gate Merchant Dashboard -> API Keys -> Secret Key'
                  : 'من لوحة تاجر شحناوي ← API Keys ← Secret Key (للتحقق من التوقيع والاستعلام).'
              }
              hasStored={Boolean(sha7nawy?.hasSecretKey)}
              maskedPreview={sha7nawy?.secretKeyMasked}
              value={shaSecretKey}
              onChange={setShaSecretKey}
              placeholder="Secret Key..."
            />
          </div>

          {shaHooks && (
            <div className="space-y-2 rounded-xl border border-bosla-line bg-bosla-abyss/35 p-3.5">
              <p className="text-xs font-extrabold text-bosla-ink flex items-center gap-1.5">
                <HelpCircle className="h-3.5 w-3.5 text-bosla-primary" />
                {isEn ? 'Sha7nawy Webhook URLs' : 'روابط الويبهوك لاستقبال إشعارات الدفع من شحناوي'}
              </p>
              <div className="grid gap-2 md:grid-cols-2">
                <CopyableUrlRow
                  label="Sha7nawy Webhook URL (Unified)"
                  url={shaHooks.transactionWebhookUrl}
                  copiedKey={copiedKey}
                  onCopy={handleCopy}
                />
                <CopyableUrlRow
                  label="Sha7nawy Commerce Webhook URL"
                  url={shaHooks.commerceWebhookUrl}
                  copiedKey={copiedKey}
                  onCopy={handleCopy}
                />
              </div>
            </div>
          )}

          {(shaStatusMsg || sha7nawy?.lastVerifyMessageAr) && (
            <AlertBanner
              tone={sha7nawy?.lastVerifyStatus === 'READY' ? 'success' : sha7nawy?.lastVerifyStatus === 'AUTH_FAILED' ? 'danger' : 'info'}
            >
              {shaStatusMsg || sha7nawy?.lastVerifyMessageAr}
            </AlertBanner>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" loading={shaSaving} data-testid="sha7nawy-save-btn">
              {shaSaving ? <LoadingIcon className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              <span>{isEn ? 'Save Sha7nawy Settings' : 'حفظ إعدادات شحناوي'}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              loading={shaVerifying}
              data-testid="sha7nawy-verify-btn"
              onClick={() => void handleVerifySha7nawy()}
            >
              {shaVerifying ? <LoadingIcon className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              <span>{isEn ? 'Test Connection (No Charge)' : 'اختبار الاتصال (بدون خصم)'}</span>
            </Button>
          </div>
        </form>
      </Card>

      {/* 3. EASYKASH (easykash.net) CONFIGURATION */}
      <Card className="p-6 space-y-5" data-testid="admin-easykash-settings-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bosla-line pb-4">
          <div>
            <h3 className="text-lg font-extrabold text-bosla-ink">
              {isEn ? 'EasyKash Payment Gateway (easykash.net)' : 'بوابة إيزي كاش — EasyKash (easykash.net)'}
            </h3>
            <p className="text-xs text-bosla-muted">
              {isEn
                ? 'Connect EasyKash DirectPayV1 (back.easykash.net) for bank cards, mobile wallets, Fawry, Aman, and Meeza via API Key + HMAC-SHA512.'
                : 'ربط تدفق DirectPayV1 من EasyKash للبطاقات والمحافظ وفوري وأمان وميزة عبر الخادم مع التحقق التشفيري HMAC-SHA512 والاستعلام الرسمي.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {renderConnectionBadge(easykash)}
            <Badge tone={easyEnabled ? 'success' : 'neutral'}>
              {easyEnabled ? (isEn ? 'Active' : 'مفعّلة للدفع') : isEn ? 'Disabled' : 'معطلة'}
            </Badge>
          </div>
        </div>

        <AlertBanner tone="info">
          <span className="inline-flex items-center gap-1.5 text-xs">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {isEn
              ? 'Checks the latest EasyKash payment request without charging. Until the first request, only saved settings can be checked.'
              : 'نستعلم عن آخر طلب دفع عبر EasyKash دون خصم. قبل أول طلب، نراجع اكتمال الإعدادات فقط ولا نؤكد صلاحية المفتاح.'}
          </span>
        </AlertBanner>

        <form onSubmit={handleSaveEasykash} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-4">
            <label className="flex items-center gap-2.5 rounded-xl border border-bosla-line bg-bosla-abyss/50 px-3.5 py-2.5 cursor-pointer sm:col-span-2">
              <input
                type="checkbox"
                data-testid="easykash-enable-toggle"
                checked={easyEnabled}
                onChange={(e) => setEasyEnabled(e.target.checked)}
                className="h-4 w-4 accent-bosla-primary"
              />
              <span className="text-xs font-extrabold text-bosla-ink">
                {isEn ? 'Enable EasyKash in checkout' : 'تفعيل EasyKash في الدفع'}
              </span>
            </label>

            <Field
              id={`${uid}-easy-currency`}
              label={isEn ? 'Currency' : 'العملة'}
            >
              <select
                id={`${uid}-easy-currency`}
                value={easyCurrency}
                onChange={(e) => setEasyCurrency(e.target.value)}
                className={inputClassName}
              >
                <option value="EGP">EGP — جنيه مصري</option>
                <option value="USD">USD — دولار أمريكي</option>
              </select>
            </Field>

            <Field
              id={`${uid}-easy-expiry`}
              label={isEn ? 'Cash Expiry (cashExpiry)' : 'مدة صلاحية الكود النقدي'}
              hint={isEn ? '1–168 (default: 3)' : 'القيمة المرسلة في cashExpiry (الافتراضي: 3)'}
            >
              <TextInput
                id={`${uid}-easy-expiry`}
                data-testid="easykash-input-cashExpiry"
                type="number"
                min={1}
                max={168}
                dir="ltr"
                value={easyCashExpiry}
                onChange={(e) => setEasyCashExpiry(e.target.value)}
                placeholder="3"
              />
            </Field>
          </div>

          <Field
            id={`${uid}-easy-options`}
            label={isEn ? 'Payment Options IDs (paymentOptions)' : 'أكواد قنوات الدفع المفعّلة (paymentOptions)'}
            hint={
              isEn
                ? 'Comma-separated numeric payment option IDs supported on your EasyKash merchant account (default from EasyKash DirectPayV1 docs: 2, 3, 4, 5, 6).'
                : 'أرقام قنوات الدفع المفعّلة لحساب بوصلة في EasyKash مفصولة بفاصلة (الافتراضي في توثيق DirectPayV1: 2, 3, 4, 5, 6 للبطاقات والمحافظ وفوري وأمان وميزة).'
            }
          >
            <TextInput
              id={`${uid}-easy-options`}
              data-testid="easykash-input-paymentOptions"
              dir="ltr"
              className="text-left font-mono text-xs"
              value={easyPaymentOptionsText}
              onChange={(e) => setEasyPaymentOptionsText(e.target.value)}
              placeholder="2, 3, 4, 5, 6"
            />
          </Field>

          <div className="grid gap-4 lg:grid-cols-2">
            <MaskedSecretField
              id={`${uid}-easy-apikey`}
              testId="easykash-input-apiKey"
              label="API Key (Authorization Header)"
              hint={
                isEn
                  ? 'From EasyKash Merchant Dashboard (easykash.net) -> Settings -> Integration Settings -> API Key.'
                  : 'من لوحة تحكم EasyKash (easykash.net) ← Settings ← Integration Settings ← API Key.'
              }
              hasStored={Boolean(easykash?.hasApiKey)}
              maskedPreview={easykash?.apiKeyMasked}
              value={easyApiKey}
              onChange={setEasyApiKey}
              placeholder="EasyKash API Key..."
            />
            <MaskedSecretField
              id={`${uid}-easy-hmac`}
              testId="easykash-input-hmacSecret"
              label="HMAC Secret Key (SHA-512 signatureHash)"
              hint={
                isEn
                  ? 'From EasyKash Dashboard -> Settings -> Integration Settings -> HMAC Secret Key (verifies webhook signatureHash).'
                  : 'من لوحة تحكم EasyKash ← Settings ← Integration Settings ← HMAC Secret Key (للتحقق من توقيع الإشعار signatureHash).'
              }
              hasStored={Boolean(easykash?.hasHmacSecret)}
              maskedPreview={easykash?.hmacSecretMasked}
              value={easyHmacSecret}
              onChange={setEasyHmacSecret}
              placeholder="EasyKash HMAC Secret Key..."
            />
          </div>

          {easyHooks && (
            <div className="space-y-2 rounded-xl border border-bosla-line bg-bosla-abyss/35 p-3.5">
              <p className="text-xs font-extrabold text-bosla-ink flex items-center gap-1.5">
                <HelpCircle className="h-3.5 w-3.5 text-bosla-primary" />
                {isEn
                  ? 'Paste this URL into Integration Settings → Callback URL for orders and memberships.'
                  : 'انسخ الرابط ده في خانة Callback URL في إعدادات EasyKash للكورسات والعضويات.'}
              </p>
              <div className="grid gap-2 md:grid-cols-2">
                <CopyableUrlRow
                  label="EasyKash Callback URL (GET / POST)"
                  url={easyHooks.transactionWebhookUrl}
                  copiedKey={copiedKey}
                  onCopy={handleCopy}
                />
                <p className="text-xs leading-6 text-bosla-muted">
                  {isEn ? 'Opening this link checks connectivity only. Save payment options in EasyKash, then enter the HMAC secret above.'
                    : 'فتح الرابط بيتأكد من الاتصال فقط. احفظ وسائل الدفع في EasyKash، وبعدها ضيف مفتاح HMAC في الحقل بالأعلى.'}
                </p>
              </div>
            </div>
          )}

          {(easyStatusMsg || easykash?.lastVerifyMessageAr) && (
            <AlertBanner
              tone={
                easykash?.lastVerifyStatus === 'READY'
                  ? 'success'
                  : easykash?.lastVerifyStatus === 'AUTH_FAILED'
                    ? 'danger'
                    : 'info'
              }
            >
              {easyStatusMsg || easykash?.lastVerifyMessageAr}
            </AlertBanner>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" loading={easySaving} data-testid="easykash-save-btn">
              {easySaving ? <LoadingIcon className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              <span>{isEn ? 'Save EasyKash Settings' : 'حفظ إعدادات EasyKash'}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              loading={easyVerifying}
              data-testid="easykash-verify-btn"
              onClick={() => void handleVerifyEasykash()}
            >
              {easyVerifying ? <LoadingIcon className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              <span>{isEn ? 'Verify last payment request (no charge)' : 'التحقق من آخر طلب دفع (بدون خصم)'}</span>
            </Button>
          </div>
        </form>
      </Card>

      {/* 4. PAYMOB CONFIGURATION (EXISTING PRESERVED INTACT) */}
      <AdminPaymobSettingsPanel />
    </div>
  );
}
