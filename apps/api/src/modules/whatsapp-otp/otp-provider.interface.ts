export const OTP_PROVIDER_TOKEN = Symbol('OTP_PROVIDER_TOKEN');
export const ARABYBOT_HTTP_TRANSPORT = Symbol('ARABYBOT_HTTP_TRANSPORT');

export interface OtpHttpResponse {
  status: number;
  bodyText: string;
}

export type OtpHttpTransport = (params: {
  url: string;
  method: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: string;
  timeoutMs: number;
}) => Promise<OtpHttpResponse>;

export interface OtpProviderCredentials {
  apiPublicKey: string;
  apiSecretKey?: string;
  hmacEnabled: boolean;
  timeoutMs: number;
}

export interface OtpProviderPingResult {
  ok: boolean;
  httpStatus: number | null;
  errorCode?: string;
  networkDiagnostic?: string;
  messageAr: string;
  messageEn: string;
  invalidCredentials?: boolean;
  latencyMs: number;
  appSnapshot?: {
    appName: string | null;
    brandName: string | null;
    defaultLang: string | null;
    codeLength: number | null;
    validitySeconds: number | null;
    providerStatus: string | null;
  };
}

export interface OtpProviderSendInput {
  phone: string;
  lang: 'ar' | 'en';
  length: number;
  expirySeconds: number;
  metadata?: Record<string, string | number | boolean | null>;
}

export interface OtpProviderSendResult {
  ok: boolean;
  httpStatus: number | null;
  requestId?: string;
  expiresInSeconds?: number;
  expiresAt?: Date;
  errorCode?: string;
  retryAfterSeconds?: number;
  messageAr: string;
  messageEn: string;
  latencyMs: number;
  rawErrorSnapshot?: Record<string, unknown>;
}

export interface OtpProviderVerifyResult {
  ok: boolean;
  httpStatus: number | null;
  requestId?: string;
  phone?: string;
  verifiedAt?: Date;
  attemptsRemaining?: number;
  errorCode?: string;
  retryAfterSeconds?: number;
  messageAr: string;
  messageEn: string;
  latencyMs: number;
}

export interface OtpProviderResendResult {
  ok: boolean;
  httpStatus: number | null;
  requestId?: string;
  expiresInSeconds?: number;
  expiresAt?: Date;
  errorCode?: string;
  retryAfterSeconds?: number;
  messageAr: string;
  messageEn: string;
  latencyMs: number;
}

export interface OtpProviderStatusResult {
  ok: boolean;
  httpStatus: number | null;
  requestId?: string;
  status?: string;
  attempts?: number;
  expiresAt?: Date | null;
  verifiedAt?: Date | null;
  errorCode?: string;
  messageAr: string;
  messageEn: string;
  latencyMs: number;
}

export interface OtpProviderPort {
  readonly providerKey: string;
  ping(creds: OtpProviderCredentials): Promise<OtpProviderPingResult>;
  sendOtp(
    creds: OtpProviderCredentials,
    input: OtpProviderSendInput,
  ): Promise<OtpProviderSendResult>;
  verifyOtp(
    creds: OtpProviderCredentials,
    input: { requestId: string; code: string },
  ): Promise<OtpProviderVerifyResult>;
  resendOtp(
    creds: OtpProviderCredentials,
    input: { requestId: string },
  ): Promise<OtpProviderResendResult>;
  getStatus(
    creds: OtpProviderCredentials,
    requestId: string,
  ): Promise<OtpProviderStatusResult>;
}

export interface MappedProviderError {
  messageAr: string;
  messageEn: string;
  invalidCredentials: boolean;
}

export function mapArabyBotErrorToBilingualMessage(
  errorCode?: string,
  httpStatus?: number | null,
  retryAfterSeconds?: number,
  attemptsRemaining?: number,
): MappedProviderError {
  const code = (errorCode || '').trim().toLowerCase();

  switch (code) {
    case 'missing_key':
    case 'invalid_key':
      return {
        messageAr: 'مفتاح الربط العام (X-Public-Key) مفقود أو غير صالح أو التطبيق موقوف.',
        messageEn: 'Public API key is missing, invalid, or app is paused.',
        invalidCredentials: true,
      };
    case 'missing_signature':
    case 'bad_signature':
      return {
        messageAr: 'توقيع الطلب الأمني (HMAC-SHA256 X-Signature) مفقود أو غير متطابق مع المفتاح السري.',
        messageEn: 'HMAC-SHA256 request signature (X-Signature) is missing or invalid.',
        invalidCredentials: true,
      };
    case 'package_expired':
    case 'subscription_expired':
    case 'module_not_entitled':
      return {
        messageAr: 'باقة التحقق عبر واتساب في حساب المزود منتهية أو غير مفعّلة.',
        messageEn: 'Provider OTP subscription is inactive or expired.',
        invalidCredentials: false,
      };
    case 'quota_exceeded':
    case 'insufficient_balance':
      return {
        messageAr: 'الرصيد أو الحصة المتاحة لدى مزود التحقق غير كافية حاليًا.',
        messageEn: 'Provider messaging quota or balance is insufficient.',
        invalidCredentials: false,
      };
    case 'invalid_phone':
      return {
        messageAr: 'صيغة رقم الهاتف غير مدعومة لدى خدمة التحقق.',
        messageEn: 'Phone number format is invalid for WhatsApp OTP delivery.',
        invalidCredentials: false,
      };
    case 'invalid_code':
      return {
        messageAr:
          typeof attemptsRemaining === 'number'
            ? `رمز التحقق غير صحيح. المحاولات المتبقية: ${attemptsRemaining}.`
            : 'رمز التحقق المدخل غير صحيح.',
        messageEn:
          typeof attemptsRemaining === 'number'
            ? `Incorrect verification code. Remaining attempts: ${attemptsRemaining}.`
            : 'The entered verification code is incorrect.',
        invalidCredentials: false,
      };
    case 'too_many_attempts':
    case 'max_attempts':
      return {
        messageAr: 'تم استنفاد الحد الأقصى لمحاولات إدخال الرمز. اطلب رمزًا جديدًا.',
        messageEn: 'Maximum verification attempts exceeded. Please request a new code.',
        invalidCredentials: false,
      };
    case 'expired':
    case 'already_resolved':
      return {
        messageAr: 'انتهت صلاحية رمز التحقق أو تم استخدامه بالفعل. اطلب رمزًا جديدًا.',
        messageEn: 'Verification code expired or was already used. Request a new code.',
        invalidCredentials: false,
      };
    case 'cooldown_active':
    case 'cooldown':
    case 'rate_limit':
    case 'rate_limit_exceeded':
    case 'rate_limit_phone':
    case 'rate_limit_app_day':
      return {
        messageAr:
          typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0
            ? `تم تجاوز حد الطلبات المسموح مؤقتًا. يرجى الانتظار ${retryAfterSeconds} ثانية.`
            : 'تم تجاوز حد طلبات التحقق مؤقتًا. يرجى المحاولة بعد قليل.',
        messageEn:
          typeof retryAfterSeconds === 'number' && retryAfterSeconds > 0
            ? `Rate limit active. Please wait ${retryAfterSeconds} seconds before retrying.`
            : 'Verification request limit reached temporarily. Please wait shortly.',
        invalidCredentials: false,
      };
    case 'not_found':
    case 'missing_request_id':
      return {
        messageAr: 'طلب التحقق غير موجود أو انتهت جلسته.',
        messageEn: 'Verification request could not be found or has ended.',
        invalidCredentials: false,
      };
    case 'provider_timeout':
      return {
        messageAr: 'انتهت مهلة الاتصال بخدمة التحقق عبر واتساب.',
        messageEn: 'Connection to WhatsApp verification service timed out.',
        invalidCredentials: false,
      };
    case 'provider_unavailable':
      return {
        messageAr: 'تعذر الاتصال بخدمة ArabyBot عبر الشبكة حاليًا.',
        messageEn: 'Network connection to ArabyBot service failed.',
        invalidCredentials: false,
      };
    default:
      if (httpStatus === 401 || httpStatus === 403) {
        return {
          messageAr: 'تعذر التوثيق مع خدمة ArabyBot؛ تحقق من بيانات الربط.',
          messageEn: 'Authentication with ArabyBot failed; verify credentials.',
          invalidCredentials: true,
        };
      }
      if (httpStatus === 402) {
        return {
          messageAr: 'الرصيد أو الحصة المتاحة لدى مزود التحقق غير كافية حاليًا.',
          messageEn: 'Provider messaging quota or balance is insufficient.',
          invalidCredentials: false,
        };
      }
      if (httpStatus === 410) {
        return {
          messageAr: 'انتهت صلاحية رمز التحقق أو تم استخدامه بالفعل. اطلب رمزًا جديدًا.',
          messageEn: 'Verification code expired or was already used. Request a new code.',
          invalidCredentials: false,
        };
      }
      if (httpStatus === 422) {
        return {
          messageAr: 'صيغة رقم الهاتف غير مدعومة لدى خدمة التحقق.',
          messageEn: 'Phone number format is invalid for WhatsApp OTP delivery.',
          invalidCredentials: false,
        };
      }
      if (httpStatus === 429) {
        return {
          messageAr: 'تم الوصول للحد الأقصى للطلبات مؤقتًا. انتظر قليلاً ثم أعد المحاولة.',
          messageEn: 'Too many requests temporarily. Please wait and try again.',
          invalidCredentials: false,
        };
      }
      return {
        messageAr: 'خدمة التحقق عبر واتساب غير متاحة حاليًا. حاول لاحقًا.',
        messageEn: 'WhatsApp verification service is currently unavailable.',
        invalidCredentials: false,
      };
  }
}
