import { z } from 'zod';
import { normalizePhoneToE164 } from './phone';

/**
 * Official ArabyBot WhatsApp OTP API base URL and supported limits
 * per ArabyBot OpenAPI & Developer Documentation.
 */
export const ARABYBOT_OTP_BASE_URL = 'https://app.arabybot.com/wa_otp_api' as const;
export const ARABYBOT_OTP_PROVIDER_KEY = 'ARABYBOT_WHATSAPP_OTP' as const;

export const ARABYBOT_OTP_LENGTH_MIN = 4;
export const ARABYBOT_OTP_LENGTH_MAX = 8;
export const ARABYBOT_OTP_EXPIRY_MIN_SECONDS = 60;
export const ARABYBOT_OTP_EXPIRY_MAX_SECONDS = 900;
export const ARABYBOT_TIMEOUT_MIN_MS = 3000;
export const ARABYBOT_TIMEOUT_MAX_MS = 30000;

export const ARABYBOT_CONNECTION_STATUSES = [
  'CONNECTED',
  'DISCONNECTED',
  'INVALID_CREDENTIALS',
  'DISABLED',
  'NOT_CONFIGURED',
] as const;

export type ArabyBotConnectionStatus = (typeof ARABYBOT_CONNECTION_STATUSES)[number];

export interface WhatsAppOtpPolicies {
  requireOnRegister: boolean;
  verifyAddedPhone: boolean;
  verifyPhoneChange: boolean;
  enablePasswordRecovery: boolean;
  enablePasswordlessLogin: boolean;
  optionalVerifyForGoogleUsers: boolean;
}

export const DEFAULT_WHATSAPP_OTP_POLICIES: WhatsAppOtpPolicies = {
  requireOnRegister: false,
  verifyAddedPhone: false,
  verifyPhoneChange: false,
  enablePasswordRecovery: false,
  enablePasswordlessLogin: false,
  optionalVerifyForGoogleUsers: false,
};

export const whatsappOtpPoliciesSchema = z.object({
  requireOnRegister: z.boolean().default(false),
  verifyAddedPhone: z.boolean().default(false),
  verifyPhoneChange: z.boolean().default(false),
  enablePasswordRecovery: z.boolean().default(false),
  enablePasswordlessLogin: z.boolean().default(false),
  optionalVerifyForGoogleUsers: z.boolean().default(false),
});

export const arabyBotSettingsUpdateSchema = z
  .object({
    isEnabled: z.boolean(),
    apiPublicKey: z.string().trim().max(300).optional(),
    apiSecretKey: z.string().trim().max(300).optional(),
    hmacEnabled: z.boolean().default(false),
    defaultCountryCode: z
      .string()
      .trim()
      .regex(/^\+\d{1,4}$/, 'رمز الدولة يجب أن يكون بصيغة دولية مثل +20')
      .default('+20'),
    defaultLang: z.enum(['ar', 'en']).default('ar'),
    timeoutMs: z.coerce
      .number()
      .int()
      .min(ARABYBOT_TIMEOUT_MIN_MS, 'مهلة الاتصال لا تقل عن 3000 مللي ثانية')
      .max(ARABYBOT_TIMEOUT_MAX_MS, 'مهلة الاتصال لا تزيد عن 30000 مللي ثانية')
      .default(10000),
    otpLength: z.coerce
      .number()
      .int()
      .min(ARABYBOT_OTP_LENGTH_MIN, 'طول رمز التحقق وفق ArabyBot يجب أن يكون بين 4 و8 أرقام')
      .max(ARABYBOT_OTP_LENGTH_MAX, 'طول رمز التحقق وفق ArabyBot يجب أن يكون بين 4 و8 أرقام')
      .default(6),
    expirySeconds: z.coerce
      .number()
      .int()
      .min(ARABYBOT_OTP_EXPIRY_MIN_SECONDS, 'مدة صلاحية الرمز وفق ArabyBot بين 60 و900 ثانية')
      .max(ARABYBOT_OTP_EXPIRY_MAX_SECONDS, 'مدة صلاحية الرمز وفق ArabyBot بين 60 و900 ثانية')
      .default(300),
    resendCooldownSeconds: z.coerce.number().int().min(30).max(600).default(60),
    maxVerifyAttempts: z.coerce.number().int().min(1).max(10).default(5),
    maxResendAttempts: z.coerce.number().int().min(0).max(10).default(3),
    maxRequestsPerPhone: z.coerce.number().int().min(1).max(50).default(5),
    maxRequestsPerIp: z.coerce.number().int().min(1).max(200).default(20),
    dailyMessageLimit: z.coerce.number().int().min(1).max(100000).default(1000),
    monthlyMessageLimit: z.coerce.number().int().min(1).max(1000000).default(20000),
    policies: whatsappOtpPoliciesSchema.default(DEFAULT_WHATSAPP_OTP_POLICIES),
  })
  .refine((v) => v.monthlyMessageLimit >= v.dailyMessageLimit, {
    message: 'الحد الشهري للرسائل يجب أن يكون أكبر من أو يساوي الحد اليومي',
    path: ['monthlyMessageLimit'],
  });

export type ArabyBotSettingsUpdateInput = z.infer<typeof arabyBotSettingsUpdateSchema>;

export const arabyBotTestConnectionInputSchema = z.object({
  isEnabled: z.boolean().optional(),
  apiPublicKey: z.string().trim().max(300).optional(),
  apiSecretKey: z.string().trim().max(300).optional(),
  hmacEnabled: z.boolean().optional(),
  timeoutMs: z.coerce
    .number()
    .int()
    .min(ARABYBOT_TIMEOUT_MIN_MS, 'مهلة الاتصال لا تقل عن 3000 مللي ثانية')
    .max(ARABYBOT_TIMEOUT_MAX_MS, 'مهلة الاتصال لا تزيد عن 30000 مللي ثانية')
    .optional(),
});

export type ArabyBotTestConnectionInput = z.infer<typeof arabyBotTestConnectionInputSchema>;

export const adminTestSendOtpSchema = z
  .object({
    countryCode: z.string().trim().default('+20'),
    phoneNumber: z.string().trim().min(6, 'أدخل رقم هاتف صالح للاختبار').max(30),
    lang: z.enum(['ar', 'en']).optional(),
  })
  .refine((v) => normalizePhoneToE164(v.phoneNumber, v.countryCode) !== null, {
    message: 'صيغة رقم الهاتف غير صالحة (يدعم الأرقام المصرية +20 والدولية)',
    path: ['phoneNumber'],
  });

export const adminTestVerifyOtpSchema = z.object({
  challengeToken: z.string().trim().min(16, 'معرف التحدي غير صالح').max(512),
  code: z
    .string()
    .trim()
    .regex(/^\d{4,8}$/, 'أدخل رمز التحقق المكون من 4 إلى 8 أرقام'),
});

export const adminTestResendOtpSchema = z.object({
  challengeToken: z.string().trim().min(16, 'معرف التحدي غير صالح').max(512),
});

export const phoneRegisterVerifyOtpSchema = z.object({
  registrationToken: z.string().trim().min(16, 'جلسة التسجيل غير صالحة').max(512),
  challengeToken: z.string().trim().min(16, 'معرف التحقق غير صالح').max(512),
  code: z
    .string()
    .trim()
    .regex(/^\d{4,8}$/, 'أدخل رمز التحقق المكون من 4 إلى 8 أرقام'),
});

export const phoneRegisterResendOtpSchema = z.object({
  registrationToken: z.string().trim().min(16, 'جلسة التسجيل غير صالحة').max(512),
  challengeToken: z.string().trim().min(16, 'معرف التحقق غير صالح').max(512),
});

export const whatsappPhoneChallengeRequestSchema = z
  .object({
    countryCode: z.string().trim().default('+20'),
    phoneNumber: z.string().trim().min(6, 'أدخل رقم الهاتف').max(30),
    lang: z.enum(['ar', 'en']).optional(),
  })
  .refine((v) => normalizePhoneToE164(v.phoneNumber, v.countryCode) !== null, {
    message: 'أدخل رقم موبايل مصري أو دولي صحيح',
    path: ['phoneNumber'],
  });

export const whatsappOtpVerifySchema = z.object({
  challengeToken: z.string().trim().min(16, 'معرف التحقق غير صالح').max(512),
  code: z
    .string()
    .trim()
    .regex(/^\d{4,8}$/, 'أدخل رمز التحقق المكون من 4 إلى 8 أرقام'),
});

export const whatsappOtpResendSchema = z.object({
  challengeToken: z.string().trim().min(16, 'معرف التحقق غير صالح').max(512),
});

export const userPhoneUpdateDirectSchema = z
  .object({
    countryCode: z.string().trim().default('+20'),
    phoneNumber: z.string().trim().min(6, 'أدخل رقم الهاتف').max(30),
  })
  .refine((v) => normalizePhoneToE164(v.phoneNumber, v.countryCode) !== null, {
    message: 'أدخل رقم موبايل مصري أو دولي صحيح',
    path: ['phoneNumber'],
  });

/**
 * Masks an E.164 phone number safely for display in RTL/LTR verification cards.
 * Example: "+201070038766" -> "+2010****8766".
 */
export function maskPhoneE164(phoneE164?: string | null): string {
  const clean = (phoneE164 || '').trim();
  if (!clean) return '';
  if (clean.length <= 6) {
    return `${clean.slice(0, 2)}****`;
  }
  const head = clean.slice(0, Math.min(5, clean.length - 4));
  const tail = clean.slice(-4);
  return `${head}****${tail}`;
}
