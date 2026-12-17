'use client';

import { SelectInput } from '@/components/ui/FormControls';
import { DataTable } from '@/components/ui/DataTable';
import { LoadingIcon } from '@/components/ui/LoadingIcon';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  KeyRound,
  MessageCircle,
  Phone,
  RefreshCw,
  Save,
  Send,
  Server,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  XCircle,
} from 'lucide-react';
import {
  ARABYBOT_OTP_BASE_URL,
  ARABYBOT_OTP_EXPIRY_MAX_SECONDS,
  ARABYBOT_OTP_EXPIRY_MIN_SECONDS,
  ARABYBOT_OTP_LENGTH_MAX,
  ARABYBOT_OTP_LENGTH_MIN,
  ARABYBOT_TIMEOUT_MAX_MS,
  ARABYBOT_TIMEOUT_MIN_MS,
  DEFAULT_WHATSAPP_OTP_POLICIES,
  type ArabyBotConnectionStatus,
  type WhatsAppOtpPolicies,
} from '@bosla/shared';
import { ApiError, apiFetch } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { useI18n } from '@/i18n/I18nProvider';
import {
  AlertBanner,
  Badge,
  Button,
  Card,
  EmptyState,
  Field,
  PasswordInput,
  StatCard,
  inputClassName,
} from '@/components/ui/primitives';
import {
  WhatsAppOtpStepCard,
  type WhatsAppOtpChallengeView,
} from '@/components/auth/WhatsAppOtpStepCard';

interface AdminWhatsAppSettingsPayload {
  providerKey: string;
  providerName: string;
  baseUrl: string;
  credentialSource?: 'database' | 'env' | 'none';
  isEnabled: boolean;
  hasPublicKey: boolean;
  hasSecretKey: boolean;
  apiPublicKeyMasked: string;
  apiSecretKeyMasked: string;
  hmacEnabled: boolean;
  defaultCountryCode: string;
  defaultLang: 'ar' | 'en';
  timeoutMs: number;
  otpLength: number;
  expirySeconds: number;
  resendCooldownSeconds: number;
  maxVerifyAttempts: number;
  maxResendAttempts: number;
  maxRequestsPerPhone: number;
  maxRequestsPerIp: number;
  dailyMessageLimit: number;
  monthlyMessageLimit: number;
  policies: WhatsAppOtpPolicies;
  connectionStatus: ArabyBotConnectionStatus;
  connectionStatusLabelAr: string;
  connectionStatusLabelEn: string;
  lastVerifiedAt: string | null;
  lastSuccessfulTestAt: string | null;
  lastVerifyMessageAr: string | null;
  lastVerifyMessageEn?: string | null;
  providerSnapshot: {
    appName: string | null;
    brandName: string | null;
    defaultLang: string | null;
    codeLength: number | null;
    validitySeconds: number | null;
    providerStatus: string | null;
  } | null;
  updatedAt: string | null;
  updatedByName: string | null;
  encryptionKeyConfigured: boolean;
}

interface MonitoringPayload {
  summary: {
    totalRequests: number;
    submittedRequests: number;
    successfulVerifications: number;
    failedRequests: number;
    expiredRequests: number;
    resendRequests: number;
    verificationSuccessRate: number;
    dailyUsage: number;
    dailyLimit: number;
    monthlyUsage: number;
    monthlyLimit: number;
  };
  recentActivity: Array<{
    id: string;
    purpose: string;
    status: string;
    maskedPhone: string;
    lang: string;
    verifyAttempts: number;
    maxVerifyAttempts: number;
    resendCount: number;
    providerRequestId: string | null;
    lastErrorCode: string | null;
    lastErrorMessageAr: string | null;
    expiresAt: string;
    verifiedAt: string | null;
    consumedAt: string | null;
    createdAt: string;
  }>;
  providerErrors: Array<{
    id: string;
    action: string;
    purpose: string | null;
    maskedPhone: string | null;
    httpStatus: number | null;
    errorCode: string | null;
    errorMessageAr: string | null;
    errorMessageEn: string | null;
    latencyMs: number | null;
    createdAt: string;
  }>;
}

const COUNTRY_CODE_OPTIONS = [
  { value: '+20', labelAr: 'مصر (+20)', labelEn: 'Egypt (+20)' },
  { value: '+966', labelAr: 'السعودية (+966)', labelEn: 'Saudi Arabia (+966)' },
  { value: '+971', labelAr: 'الإمارات (+971)', labelEn: 'UAE (+971)' },
  { value: '+965', labelAr: 'الكويت (+965)', labelEn: 'Kuwait (+965)' },
  { value: '+974', labelAr: 'قطر (+974)', labelEn: 'Qatar (+974)' },
  { value: '+962', labelAr: 'الأردن (+962)', labelEn: 'Jordan (+962)' },
];

function formatDateTime(value: string | null | undefined, isEn: boolean): string {
  if (!value) return isEn ? 'Never' : 'لم يُسجَّل بعد';
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return isEn ? 'Never' : 'لم يُسجَّل بعد';
  try {
    return new Intl.DateTimeFormat(isEn ? 'en-GB' : 'ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Africa/Cairo',
    }).format(dt);
  } catch {
    return dt.toISOString();
  }
}

function getConnectionBadgeProps(
  status: ArabyBotConnectionStatus,
  isEn: boolean,
): { tone: 'success' | 'warning' | 'danger' | 'neutral'; label: string } {
  switch (status) {
    case 'CONNECTED':
      return { tone: 'success', label: isEn ? 'Connected Successfully' : 'متصل بنجاح' };
    case 'INVALID_CREDENTIALS':
      return { tone: 'danger', label: isEn ? 'Invalid Credentials' : 'بيانات الربط غير صحيحة' };
    case 'DISABLED':
      return { tone: 'warning', label: isEn ? 'Service Disabled' : 'الخدمة معطلة' };
    case 'DISCONNECTED':
      return { tone: 'warning', label: isEn ? 'Disconnected' : 'غير متصل' };
    case 'NOT_CONFIGURED':
    default:
      return { tone: 'neutral', label: isEn ? 'Not Configured' : 'لم يتم إعداد الخدمة' };
  }
}

function getPurposeLabel(purpose: string | null, isEn: boolean): string {
  switch (purpose) {
    case 'REGISTRATION':
      return isEn ? 'Registration' : 'تسجيل حساب';
    case 'ADD_PHONE':
      return isEn ? 'Add Phone' : 'إضافة رقم';
    case 'CHANGE_PHONE':
      return isEn ? 'Change Phone' : 'تغيير رقم';
    case 'PASSWORD_RECOVERY':
      return isEn ? 'Password Recovery' : 'استعادة كلمة المرور';
    case 'PASSWORDLESS_LOGIN':
      return isEn ? 'WhatsApp Login' : 'دخول بدون كلمة مرور';
    case 'GOOGLE_PHONE_LINK':
      return isEn ? 'Google Phone Link' : 'توثيق هاتف جوجل';
    case 'ADMIN_TEST':
      return isEn ? 'Admin Test' : 'اختبار إداري';
    default:
      return purpose || '—';
  }
}

function getChallengeStatusBadge(
  status: string,
  isEn: boolean,
): { tone: 'success' | 'warning' | 'danger' | 'info' | 'neutral'; label: string } {
  switch (status) {
    case 'CONSUMED':
    case 'VERIFIED':
      return { tone: 'success', label: isEn ? 'Verified' : 'تم التحقق' };
    case 'PENDING':
      return { tone: 'info', label: isEn ? 'Pending' : 'قيد الانتظار' };
    case 'EXPIRED':
      return { tone: 'warning', label: isEn ? 'Expired' : 'منتهي الصلاحية' };
    case 'LOCKED':
      return { tone: 'danger', label: isEn ? 'Locked' : 'مقفل (تجاوز المحاولات)' };
    case 'FAILED':
      return { tone: 'danger', label: isEn ? 'Failed' : 'فشل' };
    case 'CANCELLED':
      return { tone: 'neutral', label: isEn ? 'Cancelled' : 'ملغى' };
    default:
      return { tone: 'neutral', label: status };
  }
}

function PolicySwitchRow({
  label,
  hint,
  checked,
  disabled,
  isRtl,
  onChange,
}: {
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  isRtl: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label
      className={`flex items-start justify-between gap-4 rounded-xl border border-bosla-line bg-bosla-abyss/40 p-3.5 transition-colors select-none ${
        disabled
          ? 'opacity-60 cursor-not-allowed'
          : 'cursor-pointer hover:border-bosla-borderActive/60 focus-within:ring-2 focus-within:ring-bosla-borderActive/40'
      }`}
    >
      <div className="min-w-0 space-y-1">
        <span className="block text-sm font-semibold text-bosla-ink">{label}</span>
        <span className="block text-xs text-bosla-muted leading-relaxed">{hint}</span>
      </div>
      <span className="relative inline-flex h-6 w-11 shrink-0 items-center">
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none h-6 w-11 rounded-full border border-bosla-line bg-bosla-line/60 transition-colors peer-checked:border-bosla-primary peer-checked:bg-bosla-primary peer-disabled:opacity-50 peer-focus-visible:ring-2 peer-focus-visible:ring-bosla-borderActive"
        />
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform ${
            isRtl
              ? 'right-0.5 peer-checked:-translate-x-5'
              : 'left-0.5 peer-checked:translate-x-5'
          }`}
        />
      </span>
    </label>
  );
}

export function AdminWhatsAppOtpSettingsPanel() {
  const { pushToast } = useAuth();
  const { isEn, isRtl } = useI18n();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pinging, setPinging] = useState(false);
  const [loadingMonitoring, setLoadingMonitoring] = useState(false);

  const [serverData, setServerData] = useState<AdminWhatsAppSettingsPayload | null>(null);
  const [monitoring, setMonitoring] = useState<MonitoringPayload | null>(null);

  // Form state (Section A, B, C)
  const [isEnabled, setIsEnabled] = useState(false);
  const [apiPublicKey, setApiPublicKey] = useState('');
  const [apiSecretKey, setApiSecretKey] = useState('');
  const [replacingPublicKey, setReplacingPublicKey] = useState(false);
  const [replacingSecretKey, setReplacingSecretKey] = useState(false);
  const [hmacEnabled, setHmacEnabled] = useState(false);
  const [defaultCountryCode, setDefaultCountryCode] = useState('+20');
  const [defaultLang, setDefaultLang] = useState<'ar' | 'en'>('ar');
  const [timeoutMs, setTimeoutMs] = useState(10000);

  const [otpLength, setOtpLength] = useState(6);
  const [expirySeconds, setExpirySeconds] = useState(300);
  const [resendCooldownSeconds, setResendCooldownSeconds] = useState(60);
  const [maxVerifyAttempts, setMaxVerifyAttempts] = useState(5);
  const [maxResendAttempts, setMaxResendAttempts] = useState(3);
  const [maxRequestsPerPhone, setMaxRequestsPerPhone] = useState(5);
  const [maxRequestsPerIp, setMaxRequestsPerIp] = useState(20);
  const [dailyMessageLimit, setDailyMessageLimit] = useState(1000);
  const [monthlyMessageLimit, setMonthlyMessageLimit] = useState(20000);
  const [policies, setPolicies] = useState<WhatsAppOtpPolicies>({
    ...DEFAULT_WHATSAPP_OTP_POLICIES,
  });

  // Live Test Lab (Section D)
  const [testCountryCode, setTestCountryCode] = useState('+20');
  const [testPhoneNumber, setTestPhoneNumber] = useState('');
  const [testLang, setTestLang] = useState<'ar' | 'en'>('ar');
  const [sendingTest, setSendingTest] = useState(false);
  const [verifyingTest, setVerifyingTest] = useState(false);
  const [resendingTest, setResendingTest] = useState(false);
  const [checkingTestStatus, setCheckingTestStatus] = useState(false);
  const [testChallenge, setTestChallenge] = useState<WhatsAppOtpChallengeView | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testSuccessMsg, setTestSuccessMsg] = useState<string | null>(null);
  const [testAttemptsRemaining, setTestAttemptsRemaining] = useState<number | null>(null);
  const [testCooldownUntilMs, setTestCooldownUntilMs] = useState<number | null>(null);
  const [liveProviderStatus, setLiveProviderStatus] = useState<{
    status?: string;
    attempts?: number;
    expiresAt?: string;
    verifiedAt?: string;
    messageAr?: string;
    messageEn?: string;
  } | null>(null);

  const applyServerSettings = useCallback((res: AdminWhatsAppSettingsPayload) => {
    setServerData(res);
    setIsEnabled(Boolean(res.isEnabled));
    setApiPublicKey(res.apiPublicKeyMasked || '');
    setApiSecretKey(res.apiSecretKeyMasked || '');
    setReplacingPublicKey(!res.hasPublicKey);
    setReplacingSecretKey(!res.hasSecretKey);
    setHmacEnabled(Boolean(res.hmacEnabled));
    setDefaultCountryCode(res.defaultCountryCode || '+20');
    setDefaultLang(res.defaultLang === 'en' ? 'en' : 'ar');
    setTimeoutMs(res.timeoutMs || 10000);
    setOtpLength(res.otpLength || 6);
    setExpirySeconds(res.expirySeconds || 300);
    setResendCooldownSeconds(res.resendCooldownSeconds || 60);
    setMaxVerifyAttempts(res.maxVerifyAttempts || 5);
    setMaxResendAttempts(res.maxResendAttempts ?? 3);
    setMaxRequestsPerPhone(res.maxRequestsPerPhone || 5);
    setMaxRequestsPerIp(res.maxRequestsPerIp || 20);
    setDailyMessageLimit(res.dailyMessageLimit || 1000);
    setMonthlyMessageLimit(res.monthlyMessageLimit || 20000);
    setPolicies({ ...DEFAULT_WHATSAPP_OTP_POLICIES, ...(res.policies || {}) });
    setTestCountryCode(res.defaultCountryCode || '+20');
    setTestLang(res.defaultLang === 'en' ? 'en' : 'ar');
  }, []);

  const loadMonitoring = useCallback(async () => {
    setLoadingMonitoring(true);
    try {
      const m = await apiFetch<MonitoringPayload>(
        '/admin/integrations/whatsapp-otp/monitoring?limit=25',
      );
      setMonitoring(m);
    } catch {
      // non-fatal monitoring load
    } finally {
      setLoadingMonitoring(false);
    }
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [settingsRes, monitoringRes] = await Promise.all([
        apiFetch<AdminWhatsAppSettingsPayload>('/admin/integrations/whatsapp-otp'),
        apiFetch<MonitoringPayload>('/admin/integrations/whatsapp-otp/monitoring?limit=25').catch(
          () => null,
        ),
      ]);
      applyServerSettings(settingsRes);
      if (monitoringRes) setMonitoring(monitoringRes);
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn ? 'Failed to load WhatsApp OTP settings' : 'تعذر تحميل إعدادات التحقق عبر واتساب'),
        'error',
      );
    } finally {
      setLoading(false);
    }
  }, [applyServerSettings, isEn, pushToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const effectiveHasPublic = Boolean(
      replacingPublicKey ? apiPublicKey.trim() : serverData?.hasPublicKey,
    );
    const effectiveHasSecret = Boolean(
      replacingSecretKey ? apiSecretKey.trim() : serverData?.hasSecretKey,
    );
    if (isEnabled && !effectiveHasPublic) {
      pushToast(
        isEn
          ? 'Enter your ArabyBot API Public Key (ab_otp_...) before enabling.'
          : 'يرجى إدخال مفتاح API العام (ab_otp_...) قبل تفعيل الخدمة.',
        'error',
      );
      return;
    }
    if (isEnabled && hmacEnabled && !effectiveHasSecret) {
      pushToast(
        isEn
          ? 'HMAC signing is enabled — enter API Secret Key (sk_otp_...) or disable HMAC.'
          : 'توقيع HMAC-SHA256 مفعّل؛ أدخل المفتاح السري (sk_otp_...) أو عطّل التوقيع.',
        'error',
      );
      return;
    }

    setSaving(true);
    try {
      const bodyPayload: Record<string, any> = {
        isEnabled,
        hmacEnabled,
        defaultCountryCode: defaultCountryCode.trim(),
        defaultLang,
        timeoutMs: Number(timeoutMs),
        otpLength: Number(otpLength),
        expirySeconds: Number(expirySeconds),
        resendCooldownSeconds: Number(resendCooldownSeconds),
        maxVerifyAttempts: Number(maxVerifyAttempts),
        maxResendAttempts: Number(maxResendAttempts),
        maxRequestsPerPhone: Number(maxRequestsPerPhone),
        maxRequestsPerIp: Number(maxRequestsPerIp),
        dailyMessageLimit: Number(dailyMessageLimit),
        monthlyMessageLimit: Number(monthlyMessageLimit),
        policies,
      };
      if (replacingPublicKey) {
        bodyPayload.apiPublicKey = apiPublicKey.trim();
      }
      if (replacingSecretKey) {
        bodyPayload.apiSecretKey = apiSecretKey.trim();
      }

      const updated = await apiFetch<AdminWhatsAppSettingsPayload>(
        '/admin/integrations/whatsapp-otp',
        {
          method: 'PUT',
          body: JSON.stringify(bodyPayload),
        },
      );
      applyServerSettings(updated);
      void loadMonitoring();
      if (
        updated.isEnabled &&
        (updated.connectionStatus === 'INVALID_CREDENTIALS' ||
          updated.connectionStatus === 'DISCONNECTED')
      ) {
        pushToast(
          (isEn
            ? updated.lastVerifyMessageEn || updated.lastVerifyMessageAr
            : updated.lastVerifyMessageAr) ||
            (isEn
              ? 'Settings saved, but ArabyBot connection failed.'
              : 'تم حفظ الإعدادات ولكن تعذر الاتصال بـ ArabyBot.'),
          'error',
        );
      } else {
        pushToast(
          isEn
            ? updated.connectionStatus === 'CONNECTED'
              ? 'ArabyBot settings saved and live connection verified'
              : 'ArabyBot WhatsApp OTP settings saved successfully'
            : updated.connectionStatus === 'CONNECTED'
              ? 'تم حفظ الإعدادات والتحقق من الاتصال بنجاح عبر ArabyBot'
              : 'تم حفظ إعدادات التحقق عبر واتساب وتشفير المفاتيح بنجاح',
          'success',
        );
      }
    } catch (err: any) {
      pushToast(
        err?.message ||
          (isEn ? 'Failed to save WhatsApp OTP settings' : 'تعذر حفظ الإعدادات'),
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleTestConnection = async () => {
    if (replacingPublicKey && !apiPublicKey.trim() && !serverData?.hasPublicKey) {
      pushToast(
        isEn
          ? 'Enter your ArabyBot API Public Key (ab_otp_...) first.'
          : 'أدخل مفتاح API العام (ab_otp_...) قبل اختبار الاتصال.',
        'error',
      );
      return;
    }

    setPinging(true);
    try {
      const testPayload: Record<string, any> = {
        hmacEnabled,
        timeoutMs: Number(timeoutMs),
      };
      if (replacingPublicKey && apiPublicKey.trim()) {
        testPayload.apiPublicKey = apiPublicKey.trim();
        testPayload.isEnabled = true;
      } else if (serverData && isEnabled !== serverData.isEnabled) {
        testPayload.isEnabled = isEnabled;
      }
      if (replacingSecretKey) {
        testPayload.apiSecretKey = apiSecretKey.trim();
      }

      const res = await apiFetch<{
        ok: boolean;
        messageAr: string;
        messageEn: string;
        latencyMs?: number;
        settings?: AdminWhatsAppSettingsPayload;
      }>('/admin/integrations/whatsapp-otp/test-connection', {
        method: 'POST',
        body: JSON.stringify(testPayload),
      });

      if (res.settings) {
        applyServerSettings(res.settings);
      } else {
        await loadAll();
      }
      void loadMonitoring();

      const latencyNote =
        typeof res.latencyMs === 'number'
          ? ` (${res.latencyMs} ${isEn ? 'ms' : 'مللي ثانية'})`
          : '';
      pushToast(
        `${isEn ? res.messageEn : res.messageAr}${latencyNote}`,
        res.ok ? 'success' : 'error',
      );
    } catch (err: any) {
      pushToast(err?.message || (isEn ? 'Connection test failed' : 'فشل اختبار الاتصال'), 'error');
    } finally {
      setPinging(false);
    }
  };

  const handleTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingTest(true);
    setTestError(null);
    setTestSuccessMsg(null);
    setTestAttemptsRemaining(null);
    setTestCooldownUntilMs(null);
    setLiveProviderStatus(null);
    try {
      const res = await apiFetch<WhatsAppOtpChallengeView>(
        '/admin/integrations/whatsapp-otp/test-send',
        {
          method: 'POST',
          body: JSON.stringify({
            countryCode: testCountryCode,
            phoneNumber: testPhoneNumber,
            lang: testLang,
          }),
        },
      );
      setTestChallenge(res);
      void loadMonitoring();
      pushToast(
        isEn
          ? 'Test OTP message submitted to ArabyBot'
          : 'تم إرسال رمز الاختبار عبر ArabyBot بنجاح',
        'success',
      );
    } catch (err: any) {
      setTestError(
        err?.message || (isEn ? 'Failed to send test OTP' : 'تعذر إرسال رمز الاختبار'),
      );
    } finally {
      setSendingTest(false);
    }
  };

  const handleTestVerify = async (code: string) => {
    if (!testChallenge) return;
    setVerifyingTest(true);
    setTestError(null);
    setTestSuccessMsg(null);
    try {
      const res = await apiFetch<{
        verified: boolean;
        messageAr: string;
        messageEn: string;
      }>('/admin/integrations/whatsapp-otp/test-verify', {
        method: 'POST',
        body: JSON.stringify({
          challengeToken: testChallenge.challengeToken,
          code,
        }),
      });
      setTestSuccessMsg(isEn ? res.messageEn : res.messageAr);
      setTestAttemptsRemaining(null);
      void loadMonitoring();
      pushToast(isEn ? res.messageEn : res.messageAr, 'success');
    } catch (err: any) {
      setTestError(err?.message || (isEn ? 'Invalid OTP code' : 'رمز التحقق غير صحيح'));
      if (err instanceof ApiError && typeof err.attemptsRemaining === 'number') {
        setTestAttemptsRemaining(err.attemptsRemaining);
      }
      void loadMonitoring();
    } finally {
      setVerifyingTest(false);
    }
  };

  const handleTestResend = async () => {
    if (!testChallenge) return;
    setResendingTest(true);
    setTestError(null);
    try {
      const res = await apiFetch<WhatsAppOtpChallengeView>(
        '/admin/integrations/whatsapp-otp/test-resend',
        {
          method: 'POST',
          body: JSON.stringify({
            challengeToken: testChallenge.challengeToken,
          }),
        },
      );
      setTestChallenge(res);
      setTestCooldownUntilMs(null);
      setTestAttemptsRemaining(null);
      void loadMonitoring();
      pushToast(
        isEn ? 'Test OTP resent via ArabyBot' : 'تمت إعادة إرسال رمز الاختبار',
        'success',
      );
    } catch (err: any) {
      setTestError(err?.message || (isEn ? 'Resend failed' : 'تعذر إعادة إرسال الرمز'));
      if (err instanceof ApiError && typeof err.retryAfterSeconds === 'number') {
        setTestCooldownUntilMs(Date.now() + err.retryAfterSeconds * 1000);
      }
    } finally {
      setResendingTest(false);
    }
  };

  const handleCheckProviderStatus = async () => {
    if (!testChallenge) return;
    setCheckingTestStatus(true);
    try {
      const res = await apiFetch<{
        status?: string;
        attempts?: number;
        expiresAt?: string;
        verifiedAt?: string;
        messageAr?: string;
        messageEn?: string;
      }>(`/admin/integrations/whatsapp-otp/test-status/${encodeURIComponent(testChallenge.challengeToken)}`);
      setLiveProviderStatus(res);
      void loadMonitoring();
    } catch (err: any) {
      pushToast(
        err?.message || (isEn ? 'Failed to fetch status' : 'تعذر جلب حالة الطلب'),
        'error',
      );
    } finally {
      setCheckingTestStatus(false);
    }
  };

  if (loading) {
    return (
      <Card className="p-8 flex items-center justify-center gap-3 text-bosla-muted">
        <LoadingIcon className="h-5 w-5 text-bosla-tealText" />
        <span>
          {isEn
            ? 'Loading ArabyBot WhatsApp OTP settings...'
            : 'جارٍ تحميل إعدادات التحقق عبر واتساب (ArabyBot)...'}
        </span>
      </Card>
    );
  }

  const connectionStatus: ArabyBotConnectionStatus =
    serverData?.connectionStatus ?? 'NOT_CONFIGURED';
  const statusBadge = getConnectionBadgeProps(connectionStatus, isEn);
  const canEnablePolicies = Boolean(
    isEnabled && serverData?.isEnabled && connectionStatus === 'CONNECTED',
  );

  const summary = monitoring?.summary;
  const dailyPct =
    summary && summary.dailyLimit > 0
      ? Math.min(100, Math.round((summary.dailyUsage / summary.dailyLimit) * 100))
      : 0;
  const monthlyPct =
    summary && summary.monthlyLimit > 0
      ? Math.min(100, Math.round((summary.monthlyUsage / summary.monthlyLimit) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Header & Live Connection Summary */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-bosla-borderActive/40 bg-bosla-primary/10 text-bosla-tealText">
              <MessageCircle className="h-5 w-5" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-lg sm:text-xl font-bold text-bosla-ink">
                  {isEn
                    ? 'WhatsApp OTP Verification (ArabyBot)'
                    : 'التحقق عبر واتساب (ArabyBot WhatsApp OTP)'}
                </h2>
                <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
              </div>
              <p className="text-xs sm:text-sm text-bosla-muted max-w-3xl leading-relaxed">
                {isEn
                  ? 'Official ArabyBot OTP integration for registration, account phone verification, password recovery, and optional passwordless login. Existing auth methods remain protected.'
                  : 'التكامل الرسمي مع بوابة ArabyBot لإرسال رموز التحقق عبر واتساب عند التسجيل أو توثيق الهاتف أو استعادة كلمة المرور أو الدخول برمز واتساب مع الحفاظ الكامل على Google ومفاتيح المرور وكلمات المرور الحالية.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={pinging}
              onClick={() => void handleTestConnection()}
            >
              {pinging ? (
                <LoadingIcon className="h-4 w-4" />
              ) : (
                <RefreshCw className="h-4 w-4" />
              )}
              <span>{isEn ? 'Test Connection (/ping)' : 'اختبار الاتصال (/ping)'}</span>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-bosla-line/70 text-xs">
          <div className="rounded-xl border border-bosla-line bg-bosla-abyss/45 p-3 space-y-1">
            <div className="text-bosla-muted flex items-center gap-1.5">
              <Server className="h-3.5 w-3.5 text-bosla-tealText" />
              <span>{isEn ? 'Official Base URL (Read-only)' : 'نقطة النهاية الرسمية (للقراءة فقط)'}</span>
            </div>
            <div className="font-mono text-bosla-ink break-all">
              <bdi dir="ltr">{ARABYBOT_OTP_BASE_URL}</bdi>
            </div>
          </div>

          <div className="rounded-xl border border-bosla-line bg-bosla-abyss/45 p-3 space-y-1">
            <div className="text-bosla-muted flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-bosla-tealText" />
              <span>{isEn ? 'Last Successful Connection Test' : 'آخر اختبار اتصال ناجح'}</span>
            </div>
            <div className="font-semibold text-bosla-ink">
              {formatDateTime(serverData?.lastSuccessfulTestAt || serverData?.lastVerifiedAt, isEn)}
            </div>
          </div>

          <div className="rounded-xl border border-bosla-line bg-bosla-abyss/45 p-3 space-y-1">
            <div className="text-bosla-muted flex items-center justify-between gap-1.5">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-bosla-tealText" />
                <span>{isEn ? 'Secret Encryption & Status Note' : 'حالة التشفير وآخر رسالة فحص'}</span>
              </span>
              {serverData?.credentialSource && serverData.credentialSource !== 'none' && (
                <Badge tone="info">
                  {serverData.credentialSource === 'env'
                    ? isEn
                      ? 'Env Secrets'
                      : 'متغيرات البيئة'
                    : isEn
                      ? 'Encrypted database · no environment API key required'
                      : 'قاعدة البيانات المشفّرة · مفتاح البيئة غير مطلوب'}
                </Badge>
              )}
            </div>
            <div className="text-bosla-ink leading-relaxed break-words">
              {(isEn
                ? serverData?.lastVerifyMessageEn || serverData?.lastVerifyMessageAr
                : serverData?.lastVerifyMessageAr) || statusBadge.label}
            </div>
          </div>
        </div>

        {(connectionStatus === 'DISCONNECTED' || connectionStatus === 'INVALID_CREDENTIALS') && (
          <AlertBanner tone={connectionStatus === 'INVALID_CREDENTIALS' ? 'danger' : 'warning'}>
            {(isEn
              ? serverData?.lastVerifyMessageEn || serverData?.lastVerifyMessageAr
              : serverData?.lastVerifyMessageAr) || statusBadge.label}
          </AlertBanner>
        )}

        {serverData && !serverData.encryptionKeyConfigured && (
          <AlertBanner tone="warning">
            {isEn
              ? 'Warning: INTEGRATION_ENCRYPTION_KEY is missing in backend environment variables. Configure it in Coolify / .env before enabling in production.'
              : 'تنبيه أمني: متغير البيئة INTEGRATION_ENCRYPTION_KEY غير مهيأ على الخادم. يُنصح بإضافته في إعدادات Coolify و .env لتشفير المفاتيح بمفتاح مخصص.'}
          </AlertBanner>
        )}
      </Card>

      {/* Sections A, B, C Combined Configuration Form */}
      <form onSubmit={handleSaveSettings} className="space-y-6">
        {/* Section A: Connection Settings */}
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-bosla-tealText" />
              <h3 className="text-base font-bold text-bosla-ink">
                {isEn ? 'A. Connection Settings' : 'أ. إعدادات الاتصال بـ ArabyBot'}
              </h3>
            </div>
            <Badge tone={isEnabled ? 'success' : 'neutral'}>
              {isEnabled
                ? isEn
                  ? 'Integration Enabled'
                  : 'الخدمة مفعلة'
                : isEn
                  ? 'Integration Disabled'
                  : 'الخدمة معطلة'}
            </Badge>
          </div>

          <PolicySwitchRow
            isRtl={isRtl}
            label={
              isEn
                ? 'Enable WhatsApp OTP Integration (ArabyBot)'
                : 'تفعيل خدمة التحقق عبر واتساب (ArabyBot)'
            }
            hint={
              isEn
                ? 'Master switch. Disabling turns off all WhatsApp OTP prompts cleanly without affecting existing sign-in methods.'
                : 'المفتاح الرئيسي للخدمة. عند التعطيل تتوقف جميع خطوات التحقق عبر واتساب بأمان دون التأثير على تسجيل الدخول أو التسجيل الحالي.'
            }
            checked={isEnabled}
            onChange={setIsEnabled}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field
              label={isEn ? 'API Public Key (X-Public-Key)' : 'مفتاح API العام (X-Public-Key)'}
              hint={
                serverData?.hasPublicKey && !replacingPublicKey
                  ? isEn
                    ? 'Encrypted key saved in PostgreSQL. Click Change to replace.'
                    : 'المفتاح محفوظ ومشفّر في قاعدة البيانات. اضغط تغيير لإدخال مفتاح جديد.'
                  : isEn
                    ? 'Starts with ab_otp_... from ArabyBot Developer Dashboard'
                    : 'يبدأ عادة بـ ab_otp_ من لوحة مطوري ArabyBot'
              }
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={apiPublicKey}
                  readOnly={serverData?.hasPublicKey && !replacingPublicKey}
                  onChange={(e) => setApiPublicKey(e.target.value)}
                  placeholder="ab_otp_..."
                  className={`${inputClassName} font-mono text-xs ${
                    serverData?.hasPublicKey && !replacingPublicKey
                      ? 'opacity-75 cursor-not-allowed'
                      : ''
                  }`}
                />
                {serverData?.hasPublicKey && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (replacingPublicKey) {
                        setReplacingPublicKey(false);
                        setApiPublicKey(serverData.apiPublicKeyMasked || '');
                      } else {
                        setReplacingPublicKey(true);
                        setApiPublicKey('');
                      }
                    }}
                  >
                    {replacingPublicKey
                      ? isEn
                        ? 'Keep Saved'
                        : 'إلغاء'
                      : isEn
                        ? 'Change'
                        : 'تغيير'}
                  </Button>
                )}
              </div>
            </Field>

            <Field
              label={
                isEn
                  ? 'API Secret Key (HMAC-SHA256 Signing)'
                  : 'المفتاح السري (لتوقيع HMAC-SHA256)'
              }
              hint={
                isEn
                  ? 'Required only when HMAC X-Signature verification is enabled in ArabyBot.'
                  : 'مطلوب عند تفعيل توقيع X-Signature في لوحة ArabyBot.'
              }
            >
              <div className="flex items-center gap-2">
                <div className="flex-1">
                  {serverData?.hasSecretKey && !replacingSecretKey ? (
                    <input
                      type="text"
                      dir="ltr"
                      readOnly
                      value={apiSecretKey}
                      className={`${inputClassName} font-mono text-xs opacity-75 cursor-not-allowed`}
                    />
                  ) : (
                    <div dir="ltr" className="font-mono">
                      <PasswordInput
                        id="arabybot-api-secret-key"
                        value={apiSecretKey}
                        onChange={(e) => setApiSecretKey(e.target.value)}
                        placeholder="sk_otp_..."
                      />
                    </div>
                  )}
                </div>
                {serverData?.hasSecretKey && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      if (replacingSecretKey) {
                        setReplacingSecretKey(false);
                        setApiSecretKey(serverData.apiSecretKeyMasked || '');
                      } else {
                        setReplacingSecretKey(true);
                        setApiSecretKey('');
                      }
                    }}
                  >
                    {replacingSecretKey
                      ? isEn
                        ? 'Keep Saved'
                        : 'إلغاء'
                      : isEn
                        ? 'Change'
                        : 'تغيير'}
                  </Button>
                )}
              </div>
            </Field>
          </div>

          <PolicySwitchRow
            isRtl={isRtl}
            label={
              isEn
                ? 'Enable HMAC-SHA256 Request Signing (X-Signature)'
                : 'تفعيل التوقيع الأمني HMAC-SHA256 (رأس X-Signature)'
            }
            hint={
              isEn
                ? 'Signs exact raw JSON body bytes using sha256=<hex> before every API request to ArabyBot.'
                : 'يقوم بتوقيع نص الطلب الفعلي (raw body) بخوارزمية sha256 وإرسال ترويسة X-Signature المعتمدة في ArabyBot.'
            }
            checked={hmacEnabled}
            onChange={setHmacEnabled}
          />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Field label={isEn ? 'Default Country Code' : 'رمز الدولة الافتراضي'}>
              <SelectInput
                value={defaultCountryCode}
                onChange={(e) => setDefaultCountryCode(e.target.value)}
              >
                {COUNTRY_CODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isEn ? opt.labelEn : opt.labelAr}
                  </option>
                ))}
              </SelectInput>
            </Field>

            <Field label={isEn ? 'Default OTP Message Language' : 'لغة رسائل التحقق الافتراضية'}>
              <SelectInput
                value={defaultLang}
                onChange={(e) => setDefaultLang(e.target.value === 'en' ? 'en' : 'ar')}
              >
                <option value="ar">{isEn ? 'Arabic (ar)' : 'العربية (ar)'}</option>
                <option value="en">{isEn ? 'English (en)' : 'الإنجليزية (en)'}</option>
              </SelectInput>
            </Field>

            <Field
              label={isEn ? 'Connection Timeout (ms)' : 'مهلة الاتصال بالمللي ثانية'}
              hint={`${ARABYBOT_TIMEOUT_MIN_MS}–${ARABYBOT_TIMEOUT_MAX_MS} ms`}
            >
              <input
                type="number"
                dir="ltr"
                min={ARABYBOT_TIMEOUT_MIN_MS}
                max={ARABYBOT_TIMEOUT_MAX_MS}
                step={500}
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>
          </div>

          {serverData?.providerSnapshot && (
            <div className="rounded-xl border border-bosla-borderActive/40 bg-bosla-primary/5 p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-bosla-tealText">
                <CheckCircle2 className="h-4 w-4" />
                <span>
                  {isEn
                    ? 'Synced ArabyBot App Profile (/ping response)'
                    : 'بيانات تطبيق ArabyBot المسترجعة من فحص الاتصال (/ping)'}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                <div>
                  <span className="text-bosla-muted block">{isEn ? 'App Name' : 'اسم التطبيق'}</span>
                  <strong className="text-bosla-ink">
                    {serverData.providerSnapshot.appName || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-bosla-muted block">{isEn ? 'Brand Name' : 'اسم العلامة'}</span>
                  <strong className="text-bosla-ink">
                    {serverData.providerSnapshot.brandName || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-bosla-muted block">{isEn ? 'Default Lang' : 'اللغة'}</span>
                  <strong className="text-bosla-ink">
                    {serverData.providerSnapshot.defaultLang || '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-bosla-muted block">{isEn ? 'Provider Code Len' : 'طول الرمز بالمزود'}</span>
                  <strong className="text-bosla-ink tabular-nums">
                    {serverData.providerSnapshot.codeLength ?? '—'}
                  </strong>
                </div>
                <div>
                  <span className="text-bosla-muted block">{isEn ? 'Provider Validity' : 'صلاحية المزود'}</span>
                  <strong className="text-bosla-ink tabular-nums">
                    {serverData.providerSnapshot.validitySeconds
                      ? `${serverData.providerSnapshot.validitySeconds}s`
                      : '—'}
                  </strong>
                </div>
              </div>
            </div>
          )}
        </Card>

        {/* Section B: OTP & Rate Limits */}
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line pb-3">
            <div className="flex items-center gap-2">
              <Sliders className="h-4 w-4 text-bosla-tealText" />
              <h3 className="text-base font-bold text-bosla-ink">
                {isEn
                  ? 'B. OTP Configuration & Anti-Abuse Limits'
                  : 'ب. إعدادات رمز التحقق وحدود الحماية'}
              </h3>
            </div>
            <Badge tone="info">
              {isEn ? 'BOSLA Policy & Provider Parameters' : 'تُرسل مع الطلب وتُفرض على بوصلة'}
            </Badge>
          </div>

          <AlertBanner tone="info">
            {isEn
              ? 'Code length (4–8 digits) and expiry duration (60–900s) are sent directly to ArabyBot /send, while cooldown, attempts, IP/phone throttling, and daily/monthly caps are enforced locally by BOSLA.'
              : 'ملاحظة: طول الرمز (من 4 إلى 8 أرقام) ومدة صلاحيته (من 60 إلى 900 ثانية) تُرسَل مع طلب ArabyBot الرسمي، أما فترة الانتظار والحدود القصوى للمحاولات والاستهلاك فتُطبّق محلياً عبر خوادم بوصلة.'}
          </AlertBanner>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field
              label={isEn ? 'OTP Code Length' : 'طول رمز التحقق (عدد الأرقام)'}
              hint={`${ARABYBOT_OTP_LENGTH_MIN}–${ARABYBOT_OTP_LENGTH_MAX} ${
                isEn ? 'digits' : 'أرقام'
              }`}
            >
              <input
                type="number"
                dir="ltr"
                min={ARABYBOT_OTP_LENGTH_MIN}
                max={ARABYBOT_OTP_LENGTH_MAX}
                value={otpLength}
                onChange={(e) => setOtpLength(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>

            <Field
              label={isEn ? 'OTP Expiry (seconds)' : 'مدة صلاحية الرمز (بالثواني)'}
              hint={`${ARABYBOT_OTP_EXPIRY_MIN_SECONDS}–${ARABYBOT_OTP_EXPIRY_MAX_SECONDS} ${
                isEn ? 'seconds' : 'ثانية'
              }`}
            >
              <input
                type="number"
                dir="ltr"
                min={ARABYBOT_OTP_EXPIRY_MIN_SECONDS}
                max={ARABYBOT_OTP_EXPIRY_MAX_SECONDS}
                step={30}
                value={expirySeconds}
                onChange={(e) => setExpirySeconds(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>

            <Field
              label={isEn ? 'Resend Cooldown (seconds)' : 'فترة الانتظار قبل إعادة الإرسال (ثانية)'}
              hint={isEn ? '30–600 seconds' : 'من 30 إلى 600 ثانية'}
            >
              <input
                type="number"
                dir="ltr"
                min={30}
                max={600}
                value={resendCooldownSeconds}
                onChange={(e) => setResendCooldownSeconds(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>

            <Field
              label={isEn ? 'Max Verify Attempts per OTP' : 'الحد الأقصى لمحاولات إدخال الرمز'}
              hint={isEn ? '1–10 attempts' : 'من 1 إلى 10 محاولات'}
            >
              <input
                type="number"
                dir="ltr"
                min={1}
                max={10}
                value={maxVerifyAttempts}
                onChange={(e) => setMaxVerifyAttempts(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>

            <Field
              label={isEn ? 'Max Resends per Session' : 'الحد الأقصى لإعادة الإرسال للجلسة الواحدة'}
              hint={isEn ? '0–10 resends' : 'من 0 إلى 10 مرات'}
            >
              <input
                type="number"
                dir="ltr"
                min={0}
                max={10}
                value={maxResendAttempts}
                onChange={(e) => setMaxResendAttempts(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>

            <Field
              label={isEn ? 'Hourly Cap per Phone' : 'الحد الأقصى للطلبات لكل رقم (بالساعة)'}
              hint={isEn ? '1–50 per hour' : 'من 1 إلى 50 طلباً بالساعة'}
            >
              <input
                type="number"
                dir="ltr"
                min={1}
                max={50}
                value={maxRequestsPerPhone}
                onChange={(e) => setMaxRequestsPerPhone(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>

            <Field
              label={isEn ? 'Hourly Cap per IP' : 'الحد الأقصى للطلبات لكل IP (بالساعة)'}
              hint={isEn ? '1–200 per hour' : 'من 1 إلى 200 طلب بالساعة'}
            >
              <input
                type="number"
                dir="ltr"
                min={1}
                max={200}
                value={maxRequestsPerIp}
                onChange={(e) => setMaxRequestsPerIp(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>

            <Field
              label={isEn ? 'Daily Message Limit' : 'الحد اليومي العام للرسائل'}
              hint={isEn ? 'Cairo day quota guard' : 'سقف الحماية اليومي (توقيت القاهرة)'}
            >
              <input
                type="number"
                dir="ltr"
                min={1}
                max={100000}
                value={dailyMessageLimit}
                onChange={(e) => setDailyMessageLimit(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>

            <Field
              label={isEn ? 'Monthly Message Limit' : 'الحد الشهري العام للرسائل'}
              hint={isEn ? 'Must be >= daily limit' : 'يجب أن يكون أكبر من أو يساوي الحد اليومي'}
            >
              <input
                type="number"
                dir="ltr"
                min={1}
                max={1000000}
                value={monthlyMessageLimit}
                onChange={(e) => setMonthlyMessageLimit(Number(e.target.value))}
                className={`${inputClassName} font-mono tabular-nums`}
              />
            </Field>
          </div>
        </Card>

        {/* Section C: Verification Policies */}
        <Card className="p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line pb-3">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-bosla-tealText" />
              <h3 className="text-base font-bold text-bosla-ink">
                {isEn ? 'C. Verification Policies' : 'ج. سياسات التحقق على مستوى المنصة'}
              </h3>
            </div>
            <Badge tone={canEnablePolicies ? 'success' : 'warning'}>
              {canEnablePolicies
                ? isEn
                  ? 'Ready for Policy Activation'
                  : 'الاتصال جاهز لتفعيل السياسات'
                : isEn
                  ? 'Locked Until Ping Passes'
                  : 'مغلق لحين نجاح اختبار الاتصال'}
            </Badge>
          </div>

          {!canEnablePolicies && (
            <AlertBanner tone="warning">
              {isEn
                ? 'Security Guardrail: Enable the integration, save your ArabyBot credentials, and pass Test Connection (/ping) before turning on any verification policy.'
                : 'حماية تشغيلية: يجب تفعيل الخدمة وحفظ بيانات ArabyBot ثم نجاح "اختبار الاتصال (/ping)" قبل تفعيل أي من سياسات التحقق أدناه.'}
            </AlertBanner>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <PolicySwitchRow
              isRtl={isRtl}
              disabled={!canEnablePolicies}
              checked={policies.requireOnRegister}
              onChange={(v) => setPolicies((p) => ({ ...p, requireOnRegister: v }))}
              label={
                isEn
                  ? 'Require WhatsApp verification on new registration'
                  : 'طلب التحقق عبر واتساب عند تسجيل حساب جديد'
              }
              hint={
                isEn
                  ? 'New accounts require OTP confirmation before final creation. Does not lock out existing students.'
                  : 'يتطلب إنشاء الحساب الجديد تأكيد رمز واتساب قبل تفعيل الجلسة، ولا يفرض تحققاً بأثر رجعي على الطلاب الحاليين.'
              }
            />

            <PolicySwitchRow
              isRtl={isRtl}
              disabled={!canEnablePolicies}
              checked={policies.verifyAddedPhone}
              onChange={(v) => setPolicies((p) => ({ ...p, verifyAddedPhone: v }))}
              label={
                isEn
                  ? 'Require WhatsApp verification when adding a phone'
                  : 'طلب التحقق عند إضافة رقم هاتف جديد'
              }
              hint={
                isEn
                  ? 'Accounts without a phone must confirm new numbers via OTP before linking.'
                  : 'عند إضافة رقم هاتف لأول مرة من إعدادات الطالب يُطلب التحقق عبر واتساب قبل اعتماده.'
              }
            />

            <PolicySwitchRow
              isRtl={isRtl}
              disabled={!canEnablePolicies}
              checked={policies.verifyPhoneChange}
              onChange={(v) => setPolicies((p) => ({ ...p, verifyPhoneChange: v }))}
              label={
                isEn
                  ? 'Require WhatsApp verification when changing phone'
                  : 'طلب التحقق عند تغيير رقم الهاتف'
              }
              hint={
                isEn
                  ? 'Prevents unverified phone number swaps on active accounts.'
                  : 'يفرض تأكيد الرقم الجديد برمز واتساب قبل استبدال رقم الهاتف الحالي في الحساب.'
              }
            />

            <PolicySwitchRow
              isRtl={isRtl}
              disabled={!canEnablePolicies}
              checked={policies.enablePasswordRecovery}
              onChange={(v) => setPolicies((p) => ({ ...p, enablePasswordRecovery: v }))}
              label={
                isEn
                  ? 'Enable WhatsApp OTP password recovery'
                  : 'تفعيل استعادة كلمة المرور عبر واتساب'
              }
              hint={
                isEn
                  ? 'Available strictly for accounts whose phone number is verified via WhatsApp.'
                  : 'يتيح استعادة كلمة المرور عبر واتساب حصرياً للحسابات التي تم توثيق رقم هاتفها، دون الكشف عن حالة الحساب.'
              }
            />

            <PolicySwitchRow
              isRtl={isRtl}
              disabled={!canEnablePolicies}
              checked={policies.enablePasswordlessLogin}
              onChange={(v) => setPolicies((p) => ({ ...p, enablePasswordlessLogin: v }))}
              label={
                isEn
                  ? 'Enable passwordless WhatsApp OTP login (Disabled by default)'
                  : 'تفعيل تسجيل الدخول برمز واتساب (معطل افتراضياً)'
              }
              hint={
                isEn
                  ? 'Optional one-time code sign-in for verified phone numbers. Passkeys, password & Google remain available.'
                  : 'يتيح الدخول لمرة واحدة عبر واتساب للأرقام الموثّقة فقط مع بقاء كلمة المرور وGoogle ومفاتيح المرور.'
              }
            />

            <PolicySwitchRow
              isRtl={isRtl}
              disabled={!canEnablePolicies}
              checked={policies.optionalVerifyForGoogleUsers}
              onChange={(v) =>
                setPolicies((p) => ({ ...p, optionalVerifyForGoogleUsers: v }))
              }
              label={
                isEn
                  ? 'Optional phone verification prompt for Google users'
                  : 'اقتراح توثيق الهاتف اختيارياً لمستخدمي Google'
              }
              hint={
                isEn
                  ? 'Displays a non-blocking prompt in user settings encouraging Google accounts to add & verify a phone.'
                  : 'يعرض إشعاراً غير إجباري في إعدادات الحساب لمستخدمي Google لإضافة رقم هاتفهم وتوثيقه.'
              }
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-bosla-line">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? (
                <LoadingIcon className="h-4 w-4" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              <span>{isEn ? 'Save All Settings' : 'حفظ جميع الإعدادات'}</span>
            </Button>
          </div>
        </Card>
      </form>

      {/* Section D: Live Test Verification */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-bosla-line pb-3">
          <div className="flex items-center gap-2">
            <Phone className="h-4 w-4 text-bosla-tealText" />
            <h3 className="text-base font-bold text-bosla-ink">
              {isEn ? 'D. Live Test Verification' : 'د. مختبر التحقق المباشر عبر واتساب'}
            </h3>
          </div>
          <Badge tone="warning">
            {isEn ? 'Uses Real ArabyBot Balance' : 'يستهلك رصيد ArabyBot الفعلي'}
          </Badge>
        </div>

        <AlertBanner tone="warning">
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              {isEn
                ? 'Every test OTP submitted here calls ArabyBot /send directly, sends a real WhatsApp message to the target number, and deducts from your ArabyBot account balance.'
                : 'تنبيه: أي رسالة تُرسَل من هنا تتصل مباشرة بـ ArabyBot وترسل رمز تحقق فعلياً إلى رقم الواتساب المدخل وتحتسب من رصيد باقتك الفعلية.'}
            </span>
          </div>
        </AlertBanner>

        <form onSubmit={handleTestSend} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-3">
            <Field label={isEn ? 'Country Code' : 'رمز الدولة'}>
              <SelectInput
                value={testCountryCode}
                onChange={(e) => setTestCountryCode(e.target.value)}
              >
                {COUNTRY_CODE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isEn ? opt.labelEn : opt.labelAr}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>

          <div className="md:col-span-4">
            <Field label={isEn ? 'Test WhatsApp Phone Number' : 'رقم واتساب للاختبار'}>
              <input
                type="tel"
                dir="ltr"
                required
                value={testPhoneNumber}
                onChange={(e) => setTestPhoneNumber(e.target.value)}
                placeholder="01070038766"
                className={`${inputClassName} font-mono`}
              />
            </Field>
          </div>

          <div className="md:col-span-2">
            <Field label={isEn ? 'Language' : 'اللغة'}>
              <SelectInput
                value={testLang}
                onChange={(e) => setTestLang(e.target.value === 'en' ? 'en' : 'ar')}
              >
                <option value="ar">ar</option>
                <option value="en">en</option>
              </SelectInput>
            </Field>
          </div>

          <div className="md:col-span-3">
            <Button
              type="submit"
              variant="primary"
              disabled={sendingTest || !serverData?.hasPublicKey}
              className="w-full"
            >
              {sendingTest ? (
                <LoadingIcon className="h-4 w-4" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span>{isEn ? 'Send Test OTP' : 'إرسال رمز اختبار'}</span>
            </Button>
          </div>
        </form>

        {testError && !testChallenge && <AlertBanner tone="danger">{testError}</AlertBanner>}

        {testChallenge && (
          <div className="space-y-4">
            <WhatsAppOtpStepCard
              challenge={testChallenge}
              purposeLabel={isEn ? 'Admin Test Challenge' : 'اختبار إداري مباشر'}
              submitLabel={isEn ? 'Verify Test Code' : 'تحقق من رمز الاختبار'}
              onVerify={handleTestVerify}
              onResend={handleTestResend}
              error={testError}
              successMessage={testSuccessMsg}
              attemptsRemaining={testAttemptsRemaining}
              cooldownUntilMs={testCooldownUntilMs}
              verifying={verifyingTest}
              resending={resendingTest}
              disabled={Boolean(testSuccessMsg)}
              extraFooter={
                <div className="flex flex-wrap items-center gap-2">
                  {testChallenge.providerRequestId && (
                    <span className="text-[11px] font-mono text-bosla-muted">
                      Request ID: <bdi dir="ltr">{testChallenge.providerRequestId}</bdi>
                    </span>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={checkingTestStatus}
                    onClick={() => void handleCheckProviderStatus()}
                  >
                    {checkingTestStatus ? (
                      <LoadingIcon className="h-3.5 w-3.5" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {isEn ? 'Query /status/{id}' : 'فحص الحالة من ArabyBot (/status)'}
                    </span>
                  </Button>
                </div>
              }
            />

            {liveProviderStatus && (
              <div className="rounded-xl border border-bosla-line bg-bosla-abyss/50 p-4 text-xs space-y-2">
                <div className="font-bold text-bosla-ink">
                  {isEn ? 'Live ArabyBot /status Response' : 'نتيجة الفحص المباشر من ArabyBot'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <span className="text-bosla-muted block">{isEn ? 'Status' : 'الحالة'}</span>
                    <strong className="text-bosla-ink font-mono">
                      {liveProviderStatus.status || '—'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-bosla-muted block">{isEn ? 'Attempts' : 'المحاولات'}</span>
                    <strong className="text-bosla-ink tabular-nums">
                      {liveProviderStatus.attempts ?? 0}
                    </strong>
                  </div>
                  <div>
                    <span className="text-bosla-muted block">{isEn ? 'Expires At' : 'تنتهي في'}</span>
                    <strong className="text-bosla-ink">
                      {formatDateTime(liveProviderStatus.expiresAt, isEn)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-bosla-muted block">{isEn ? 'Verified At' : 'تم التحقق في'}</span>
                    <strong className="text-bosla-ink">
                      {formatDateTime(liveProviderStatus.verifiedAt, isEn)}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* Section E: Usage & Monitoring */}
      <Card className="p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bosla-line pb-3">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-bosla-tealText" />
            <h3 className="text-base font-bold text-bosla-ink">
              {isEn ? 'E. Usage & Monitoring' : 'هـ. المراقبة وسجل الاستخدام'}
            </h3>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loadingMonitoring}
            onClick={() => void loadMonitoring()}
          >
            {loadingMonitoring ? (
              <LoadingIcon className="h-3.5 w-3.5" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            <span>{isEn ? 'Refresh Logs' : 'تحديث السجل'}</span>
          </Button>
        </div>

        <AlertBanner tone="info">
          {isEn
            ? 'All counts below reflect confirmed BOSLA and ArabyBot API request logs. Financial wallet balance and per-message billing are managed directly in your ArabyBot dashboard.'
            : 'تعتمد الأرقام التالية على السجلات الفعلية المؤكدة داخل منصة بوصلة وردود بوابة ArabyBot الرسمية. أما رصيد المحفظة المالية وتكلفة الرسالة الواحدة فيُعرضان داخل لوحة تحكم ArabyBot مباشرة.'}
        </AlertBanner>

        {summary && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <StatCard
                label={isEn ? 'Total Requests' : 'إجمالي الطلبات'}
                value={summary.totalRequests}
              />
              <StatCard
                label={isEn ? 'Verified OTPs' : 'عمليات التحقق الناجحة'}
                value={summary.successfulVerifications}
              />
              <StatCard
                label={isEn ? 'Failed / Locked' : 'المرفوضة أو المقفلة'}
                value={summary.failedRequests}
              />
              <StatCard
                label={isEn ? 'Expired OTPs' : 'منتهية الصلاحية'}
                value={summary.expiredRequests}
              />
              <StatCard
                label={isEn ? 'Resends' : 'مرات إعادة الإرسال'}
                value={summary.resendRequests}
              />
              <StatCard
                label={isEn ? 'Success Rate' : 'نسبة نجاح التحقق'}
                value={`${summary.verificationSuccessRate}%`}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-xl border border-bosla-line bg-bosla-abyss/40 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-bosla-ink">
                    {isEn ? 'Daily Cap Consumption (Cairo Day)' : 'استهلاك الحد اليومي (بتوقيت القاهرة)'}
                  </span>
                  <span className="font-mono tabular-nums text-bosla-tealText">
                    {summary.dailyUsage} / {summary.dailyLimit}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-bosla-line/60">
                  <div
                    className="h-full rounded-full bg-bosla-primary transition-all"
                    style={{ width: `${dailyPct}%` }}
                  />
                </div>
              </div>

              <div className="rounded-xl border border-bosla-line bg-bosla-abyss/40 p-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-bosla-ink">
                    {isEn ? 'Monthly Cap Consumption' : 'استهلاك الحد الشهري للرسائل'}
                  </span>
                  <span className="font-mono tabular-nums text-bosla-tealText">
                    {summary.monthlyUsage} / {summary.monthlyLimit}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-bosla-line/60">
                  <div
                    className="h-full rounded-full bg-bosla-primary transition-all"
                    style={{ width: `${monthlyPct}%` }}
                  />
                </div>
              </div>
            </div>
          </>
        )}

        {/* Recent OTP Activity */}
        <div className="space-y-2">
          <h4 className="text-sm font-bold text-bosla-ink">
            {isEn ? 'Recent OTP Verification Activity' : 'أحدث عمليات التحقق عبر واتساب'}
          </h4>
          {!monitoring || monitoring.recentActivity.length === 0 ? (
            <EmptyState
              title={isEn ? 'No OTP activity recorded yet' : 'لا توجد عمليات تحقق مسجلة بعد'}
              description={
                isEn
                  ? 'Activity will appear once OTP challenges or admin test messages are sent.'
                  : 'ستظهر السجلات هنا بمجرد إرسال أول رسالة اختبار أو بدء التحقق للطلاب.'
              }
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-bosla-line">
              <DataTable className="text-xs text-start">
                <thead className="bg-bosla-abyss/70 text-bosla-muted border-b border-bosla-line">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Purpose' : 'الغرض'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Phone' : 'الهاتف'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Status' : 'الحالة'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Attempts' : 'المحاولات'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Resends' : 'إعادة الإرسال'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Provider Req ID' : 'معرف ArabyBot'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Time' : 'الوقت'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-bosla-line/60">
                  {monitoring.recentActivity.map((item) => {
                    const b = getChallengeStatusBadge(item.status, isEn);
                    return (
                      <tr key={item.id} className="hover:bg-bosla-surfaceHover/40">
                        <td className="px-3 py-2.5 font-medium text-bosla-ink">
                          {getPurposeLabel(item.purpose, isEn)}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-bosla-ink">
                          <bdi dir="ltr">{item.maskedPhone}</bdi>
                        </td>
                        <td className="px-3 py-2.5">
                          <Badge tone={b.tone}>{b.label}</Badge>
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-bosla-muted">
                          {item.verifyAttempts} / {item.maxVerifyAttempts}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-bosla-muted">
                          {item.resendCount}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-bosla-muted">
                          <bdi dir="ltr">{item.providerRequestId || '—'}</bdi>
                        </td>
                        <td className="px-3 py-2.5 text-bosla-muted whitespace-nowrap">
                          {formatDateTime(item.createdAt, isEn)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </DataTable>
            </div>
          )}
        </div>

        {/* Provider Error Logs */}
        <div className="space-y-2">
          <h4 className="text-sm font-bold text-bosla-ink flex items-center gap-2">
            <XCircle className="h-4 w-4 text-bosla-danger" />
            <span>{isEn ? 'Provider Error Log' : 'سجل أخطاء المزود (ArabyBot)'}</span>
          </h4>
          {!monitoring || monitoring.providerErrors.length === 0 ? (
            <div className="rounded-xl border border-bosla-line bg-bosla-abyss/35 px-4 py-3 text-xs text-bosla-muted">
              {isEn
                ? 'No provider errors recorded.'
                : 'لا توجد أخطاء مسجلة من بوابة ArabyBot حتى الآن.'}
            </div>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-bosla-line">
              <DataTable className="text-xs text-start">
                <thead className="bg-bosla-abyss/70 text-bosla-muted border-b border-bosla-line">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Action' : 'العملية'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'HTTP' : 'الحالة'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Error Code' : 'الرمز'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Message' : 'الرسالة'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Latency' : 'الاستجابة'}</th>
                    <th className="px-3 py-2.5 font-semibold">{isEn ? 'Time' : 'الوقت'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-bosla-line/60">
                  {monitoring.providerErrors.map((err) => (
                    <tr key={err.id} className="hover:bg-bosla-surfaceHover/40">
                      <td className="px-3 py-2.5 font-mono text-bosla-ink">{err.action}</td>
                      <td className="px-3 py-2.5 font-mono tabular-nums text-bosla-muted">
                        {err.httpStatus ?? '—'}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-bosla-danger">
                        {err.errorCode || '—'}
                      </td>
                      <td className="px-3 py-2.5 text-bosla-ink">
                        {isEn ? err.errorMessageEn || err.errorMessageAr : err.errorMessageAr || '—'}
                      </td>
                      <td className="px-3 py-2.5 tabular-nums text-bosla-muted">
                        {typeof err.latencyMs === 'number' ? `${err.latencyMs} ms` : '—'}
                      </td>
                      <td className="px-3 py-2.5 text-bosla-muted whitespace-nowrap">
                        {formatDateTime(err.createdAt, isEn)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </DataTable>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
