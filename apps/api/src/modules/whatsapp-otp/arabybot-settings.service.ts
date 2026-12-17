import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Prisma } from '@bosla/db';
import {
  ARABYBOT_OTP_BASE_URL,
  ARABYBOT_OTP_PROVIDER_KEY,
  DEFAULT_WHATSAPP_OTP_POLICIES,
  arabyBotSettingsUpdateSchema,
  arabyBotTestConnectionInputSchema,
  decryptSecretAesGcm,
  encryptSecretAesGcm,
  isMaskedSecretPlaceholder,
  maskSecretValue,
  type ArabyBotConnectionStatus,
  type WhatsAppOtpPolicies,
} from '@bosla/shared';
import { AuditService } from '../../core/audit.service';
import type { AuthenticatedContextUser } from '../../core/decorators';
import { PrismaService } from '../../core/prisma.service';
import { OTP_PROVIDER_TOKEN, type OtpProviderPort } from './otp-provider.interface';

export type ArabyBotCredentialSource = 'database' | 'env' | 'none';

function computeCredentialFingerprint(
  publicKey: string,
  hmacEnabled: boolean,
  hasSecretKey: boolean,
): string {
  return createHash('sha256')
    .update(`${publicKey.trim()}|${hmacEnabled ? '1' : '0'}|${hasSecretKey ? '1' : '0'}`, 'utf8')
    .digest('hex')
    .slice(0, 16);
}

function parseEnvBoolean(raw: string | undefined, fallback: boolean): boolean {
  const clean = (raw || '').trim().toLowerCase();
  if (!clean) return fallback;
  if (['1', 'true', 'yes', 'on'].includes(clean)) return true;
  if (['0', 'false', 'no', 'off'].includes(clean)) return false;
  return fallback;
}

export interface StoredWhatsAppOtpPublicConfig {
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
  providerSnapshot?: {
    appName: string | null;
    brandName: string | null;
    defaultLang: string | null;
    codeLength: number | null;
    validitySeconds: number | null;
    providerStatus: string | null;
  } | null;
  lastSuccessfulTestAt?: string | null;
  lastVerifyMessageEn?: string | null;
  testedKeyFingerprint?: string | null;
}

export interface ResolvedWhatsAppOtpRuntimeConfig {
  credentialSource: ArabyBotCredentialSource;
  isEnabled: boolean;
  apiPublicKey: string;
  apiSecretKey: string;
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
  lastVerifiedAt: Date | null;
  lastSuccessfulTestAt: Date | null;
  lastVerifyMessageAr: string | null;
  lastVerifyMessageEn: string | null;
  providerSnapshot: StoredWhatsAppOtpPublicConfig['providerSnapshot'];
  updatedAt: Date | null;
  updatedByName: string | null;
}

export function getConnectionStatusLabelAr(status: ArabyBotConnectionStatus): string {
  switch (status) {
    case 'CONNECTED':
      return 'متصل بنجاح';
    case 'DISCONNECTED':
      return 'غير متصل';
    case 'INVALID_CREDENTIALS':
      return 'بيانات الربط غير صحيحة';
    case 'DISABLED':
      return 'الخدمة معطلة';
    case 'NOT_CONFIGURED':
    default:
      return 'لم يتم إعداد الخدمة';
  }
}

export function getConnectionStatusLabelEn(status: ArabyBotConnectionStatus): string {
  switch (status) {
    case 'CONNECTED':
      return 'Connected Successfully';
    case 'DISCONNECTED':
      return 'Disconnected';
    case 'INVALID_CREDENTIALS':
      return 'Invalid Credentials';
    case 'DISABLED':
      return 'Service Disabled';
    case 'NOT_CONFIGURED':
    default:
      return 'Not Configured';
  }
}

@Injectable()
export class ArabyBotSettingsService {
  private readonly autoVerifyInFlight = new Map<string, Promise<void>>();
  private readonly autoVerifyLastAttemptAt = new Map<string, number>();

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OTP_PROVIDER_TOKEN) private readonly provider: OtpProviderPort,
  ) {}

  private getEncryptionKey(): string {
    const configured =
      process.env.INTEGRATION_ENCRYPTION_KEY ||
      process.env.INTEGRATION_CONFIG_ENCRYPTION_KEY ||
      process.env.PAYMOB_CONFIG_ENCRYPTION_KEY ||
      process.env.SESSION_SECRET ||
      '';
    if (configured.trim().length >= 16) {
      return configured.trim();
    }
    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Missing INTEGRATION_ENCRYPTION_KEY / SESSION_SECRET in production environment.',
      );
    }
    return configured.trim() || 'bosla-integrations-encryption-key-2026';
  }

  private getDecryptionCandidates(): string[] {
    const isProd = process.env.NODE_ENV === 'production';
    const raw = [
      process.env.INTEGRATION_ENCRYPTION_KEY,
      process.env.INTEGRATION_CONFIG_ENCRYPTION_KEY,
      process.env.PAYMOB_CONFIG_ENCRYPTION_KEY,
      process.env.SESSION_SECRET,
      ...(isProd ? [] : ['bosla-integrations-encryption-key-2026']),
    ];
    const unique: string[] = [];
    for (const item of raw) {
      const trimmed = item?.trim();
      if (trimmed && !unique.includes(trimmed)) {
        unique.push(trimmed);
      }
    }
    return unique;
  }

  private encryptSecret(plain?: string | null): string | null {
    const clean = (plain || '').trim();
    if (!clean) return null;
    return encryptSecretAesGcm(clean, this.getEncryptionKey());
  }

  private decryptSecret(enc?: string | null): string {
    if (!enc) return '';
    for (const key of this.getDecryptionCandidates()) {
      try {
        return decryptSecretAesGcm(enc, key);
      } catch {
        // Try next candidate key during key migration/rotation
      }
    }
    return '';
  }

  private parsePublicConfig(raw: unknown): StoredWhatsAppOtpPublicConfig {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
    const rawPolicies = (obj.policies && typeof obj.policies === 'object' ? obj.policies : {}) as Record<string, any>;
    return {
      hmacEnabled: Boolean(obj.hmacEnabled),
      defaultCountryCode:
        typeof obj.defaultCountryCode === 'string' && /^\+\d{1,4}$/.test(obj.defaultCountryCode)
          ? obj.defaultCountryCode
          : '+20',
      defaultLang: obj.defaultLang === 'en' ? 'en' : 'ar',
      timeoutMs:
        typeof obj.timeoutMs === 'number' && obj.timeoutMs >= 3000 && obj.timeoutMs <= 30000
          ? obj.timeoutMs
          : 10000,
      otpLength:
        typeof obj.otpLength === 'number' && obj.otpLength >= 4 && obj.otpLength <= 8
          ? obj.otpLength
          : 6,
      expirySeconds:
        typeof obj.expirySeconds === 'number' && obj.expirySeconds >= 60 && obj.expirySeconds <= 900
          ? obj.expirySeconds
          : 300,
      resendCooldownSeconds:
        typeof obj.resendCooldownSeconds === 'number' &&
        obj.resendCooldownSeconds >= 30 &&
        obj.resendCooldownSeconds <= 600
          ? obj.resendCooldownSeconds
          : 60,
      maxVerifyAttempts:
        typeof obj.maxVerifyAttempts === 'number' &&
        obj.maxVerifyAttempts >= 1 &&
        obj.maxVerifyAttempts <= 10
          ? obj.maxVerifyAttempts
          : 5,
      maxResendAttempts:
        typeof obj.maxResendAttempts === 'number' &&
        obj.maxResendAttempts >= 0 &&
        obj.maxResendAttempts <= 10
          ? obj.maxResendAttempts
          : 3,
      maxRequestsPerPhone:
        typeof obj.maxRequestsPerPhone === 'number' &&
        obj.maxRequestsPerPhone >= 1 &&
        obj.maxRequestsPerPhone <= 50
          ? obj.maxRequestsPerPhone
          : 5,
      maxRequestsPerIp:
        typeof obj.maxRequestsPerIp === 'number' &&
        obj.maxRequestsPerIp >= 1 &&
        obj.maxRequestsPerIp <= 200
          ? obj.maxRequestsPerIp
          : 20,
      dailyMessageLimit:
        typeof obj.dailyMessageLimit === 'number' && obj.dailyMessageLimit >= 1
          ? obj.dailyMessageLimit
          : 1000,
      monthlyMessageLimit:
        typeof obj.monthlyMessageLimit === 'number' && obj.monthlyMessageLimit >= 1
          ? obj.monthlyMessageLimit
          : 20000,
      policies: {
        requireOnRegister: Boolean(rawPolicies.requireOnRegister),
        verifyAddedPhone: Boolean(rawPolicies.verifyAddedPhone),
        verifyPhoneChange: Boolean(rawPolicies.verifyPhoneChange),
        enablePasswordRecovery: Boolean(rawPolicies.enablePasswordRecovery),
        enablePasswordlessLogin: Boolean(rawPolicies.enablePasswordlessLogin),
        optionalVerifyForGoogleUsers: Boolean(rawPolicies.optionalVerifyForGoogleUsers),
      },
      providerSnapshot: obj.providerSnapshot ?? null,
      lastSuccessfulTestAt:
        typeof obj.lastSuccessfulTestAt === 'string' ? obj.lastSuccessfulTestAt : null,
      lastVerifyMessageEn:
        typeof obj.lastVerifyMessageEn === 'string' ? obj.lastVerifyMessageEn : null,
      testedKeyFingerprint:
        typeof obj.testedKeyFingerprint === 'string' ? obj.testedKeyFingerprint : null,
    };
  }

  private resolveConnectionStatus(params: {
    hasPublicKey: boolean;
    hasSecretKey: boolean;
    hmacEnabled: boolean;
    isEnabled: boolean;
    lastVerifyStatus?: string | null;
  }): ArabyBotConnectionStatus {
    if (!params.hasPublicKey) return 'NOT_CONFIGURED';
    if (!params.isEnabled) return 'DISABLED';
    if (params.hmacEnabled && !params.hasSecretKey) return 'INVALID_CREDENTIALS';
    if (params.lastVerifyStatus === 'INVALID_CREDENTIALS') return 'INVALID_CREDENTIALS';
    if (params.lastVerifyStatus === 'CONNECTED') return 'CONNECTED';
    return 'DISCONNECTED';
  }

  private resolveEnvBootstrapConfig() {
    const publicKey = (
      process.env.ARABYBOT_PUBLIC_KEY ||
      process.env.ARABYBOT_API_KEY ||
      ''
    ).trim();
    const secretKey = (process.env.ARABYBOT_SECRET_KEY || '').trim();
    const forceEnv = parseEnvBoolean(process.env.ARABYBOT_FORCE_ENV, false);
    const enabled = parseEnvBoolean(process.env.ARABYBOT_ENABLED, Boolean(publicKey));
    const hmacEnabled = parseEnvBoolean(
      process.env.ARABYBOT_HMAC_ENABLED,
      Boolean(secretKey),
    );
    const rawCountry = (process.env.ARABYBOT_DEFAULT_COUNTRY_CODE || '').trim();
    const defaultCountryCode = /^\+\d{1,4}$/.test(rawCountry) ? rawCountry : '+20';
    const rawLang = (process.env.ARABYBOT_DEFAULT_LANG || '').trim().toLowerCase();
    const defaultLang: 'ar' | 'en' = rawLang === 'en' ? 'en' : 'ar';
    const rawLen = Number(process.env.ARABYBOT_OTP_LENGTH);
    const otpLength =
      Number.isInteger(rawLen) && rawLen >= 4 && rawLen <= 8 ? rawLen : 6;
    const rawExpiry = Number(process.env.ARABYBOT_EXPIRY_SECONDS);
    const expirySeconds =
      Number.isInteger(rawExpiry) && rawExpiry >= 60 && rawExpiry <= 900
        ? rawExpiry
        : 300;
    const policies: WhatsAppOtpPolicies = {
      requireOnRegister: parseEnvBoolean(process.env.ARABYBOT_REQUIRE_ON_REGISTER, true),
      verifyAddedPhone: parseEnvBoolean(process.env.ARABYBOT_VERIFY_ADDED_PHONE, true),
      verifyPhoneChange: parseEnvBoolean(process.env.ARABYBOT_VERIFY_PHONE_CHANGE, true),
      enablePasswordRecovery: parseEnvBoolean(
        process.env.ARABYBOT_ENABLE_PASSWORD_RECOVERY,
        true,
      ),
      enablePasswordlessLogin: parseEnvBoolean(
        process.env.ARABYBOT_ENABLE_PASSWORDLESS_LOGIN,
        false,
      ),
      optionalVerifyForGoogleUsers: parseEnvBoolean(
        process.env.ARABYBOT_OPTIONAL_VERIFY_GOOGLE_USERS,
        true,
      ),
    };
    return {
      publicKey,
      secretKey,
      forceEnv,
      enabled,
      hmacEnabled,
      defaultCountryCode,
      defaultLang,
      otpLength,
      expirySeconds,
      policies,
    };
  }

  async resolveRuntimeConfig(): Promise<ResolvedWhatsAppOtpRuntimeConfig> {
    const row = await this.prisma.systemIntegrationConfig
      .findUnique({ where: { providerKey: ARABYBOT_OTP_PROVIDER_KEY } })
      .catch(() => null);

    const cfg = this.parsePublicConfig(row?.publicConfig);
    const envCfg = this.resolveEnvBootstrapConfig();
    const secrets = (row?.encryptedSecrets as Record<string, string | null> | null) ?? {};
    const dbPublicKey = this.decryptSecret(secrets.apiPublicKeyEnc);
    const dbSecretKey = this.decryptSecret(secrets.apiSecretKeyEnc);
    const hasUnreadableDbPublicKey = Boolean(secrets.apiPublicKeyEnc) && !dbPublicKey;
    const hasDifferentUnverifiedDbKey =
      Boolean(dbPublicKey) &&
      envCfg.publicKey !== dbPublicKey &&
      row?.lastVerifyStatus === 'INVALID_CREDENTIALS' &&
      Boolean(envCfg.publicKey);
    // Keep working database credentials during transient failures. Never mix key pairs.
    const shouldOverrideBrokenDbWithEnv =
      Boolean(envCfg.publicKey) &&
      (envCfg.forceEnv || !dbPublicKey || hasDifferentUnverifiedDbKey);

    const explicitlyDisabledInDb =
      Boolean(row) &&
      !envCfg.forceEnv &&
      !row!.isEnabled &&
      row!.lastVerifyStatus === 'DISABLED' &&
      Boolean(dbPublicKey);

    const useEnvCredentials = shouldOverrideBrokenDbWithEnv && !explicitlyDisabledInDb;
    const credentialSource: ArabyBotCredentialSource = useEnvCredentials
      ? 'env'
      : dbPublicKey
        ? 'database'
        : 'none';

    const apiPublicKey = useEnvCredentials ? envCfg.publicKey : dbPublicKey;
    const apiSecretKey = useEnvCredentials
      ? envCfg.secretKey
      : dbSecretKey;

    const hasAnyDbPolicy = Object.values(cfg.policies).some(Boolean);
    const prelimHmacEnabled =
      useEnvCredentials && (!row || envCfg.forceEnv || hasDifferentUnverifiedDbKey)
        ? envCfg.hmacEnabled
        : useEnvCredentials && !apiSecretKey
          ? false
          : cfg.hmacEnabled;
    const activeFingerprint = apiPublicKey
      ? computeCredentialFingerprint(apiPublicKey, prelimHmacEnabled, Boolean(apiSecretKey))
      : null;
    const envKeyChangedAfterInvalidTest = Boolean(
      useEnvCredentials &&
        row &&
        !dbPublicKey &&
        row.lastVerifyStatus === 'INVALID_CREDENTIALS' &&
        cfg.testedKeyFingerprint &&
        activeFingerprint &&
        cfg.testedKeyFingerprint !== activeFingerprint,
    );

    const envBootstrapFreshState =
      useEnvCredentials &&
      (!row ||
        envCfg.forceEnv ||
        row.lastVerifyStatus === 'NOT_CONFIGURED' ||
        hasUnreadableDbPublicKey ||
        hasDifferentUnverifiedDbKey ||
        envKeyChangedAfterInvalidTest);

    const isEnabled = envBootstrapFreshState
      ? envCfg.enabled
      : row
        ? Boolean(
            row.isEnabled ||
              (useEnvCredentials &&
                !row.isEnabled &&
                row.lastVerifyStatus !== 'DISABLED' &&
                envCfg.enabled),
          )
        : false;

    const hmacEnabled = envBootstrapFreshState
      ? envCfg.hmacEnabled
      : useEnvCredentials && !apiSecretKey
        ? false
        : cfg.hmacEnabled;

    const policies: WhatsAppOtpPolicies =
      useEnvCredentials && !hasAnyDbPolicy && isEnabled ? envCfg.policies : cfg.policies;

    const effectiveLastVerifyStatus = envBootstrapFreshState
      ? isEnabled && apiPublicKey && (!hmacEnabled || Boolean(apiSecretKey))
        ? 'CONNECTED'
        : 'DISABLED'
      : row?.lastVerifyStatus;

    const connectionStatus = this.resolveConnectionStatus({
      hasPublicKey: Boolean(apiPublicKey),
      hasSecretKey: Boolean(apiSecretKey),
      hmacEnabled,
      isEnabled,
      lastVerifyStatus: effectiveLastVerifyStatus,
    });

    const lastSuccessfulTestAt = cfg.lastSuccessfulTestAt
      ? new Date(cfg.lastSuccessfulTestAt)
      : row?.lastVerifyStatus === 'CONNECTED' && row.lastVerifiedAt
        ? row.lastVerifiedAt
        : null;

    return {
      credentialSource,
      isEnabled,
      apiPublicKey,
      apiSecretKey,
      hmacEnabled,
      defaultCountryCode: !row && useEnvCredentials ? envCfg.defaultCountryCode : cfg.defaultCountryCode,
      defaultLang: !row && useEnvCredentials ? envCfg.defaultLang : cfg.defaultLang,
      timeoutMs: cfg.timeoutMs,
      otpLength: !row && useEnvCredentials ? envCfg.otpLength : cfg.otpLength,
      expirySeconds: !row && useEnvCredentials ? envCfg.expirySeconds : cfg.expirySeconds,
      resendCooldownSeconds: cfg.resendCooldownSeconds,
      maxVerifyAttempts: cfg.maxVerifyAttempts,
      maxResendAttempts: cfg.maxResendAttempts,
      maxRequestsPerPhone: cfg.maxRequestsPerPhone,
      maxRequestsPerIp: cfg.maxRequestsPerIp,
      dailyMessageLimit: cfg.dailyMessageLimit,
      monthlyMessageLimit: cfg.monthlyMessageLimit,
      policies,
      connectionStatus,
      lastVerifiedAt: row?.lastVerifiedAt ?? null,
      lastSuccessfulTestAt:
        lastSuccessfulTestAt && !Number.isNaN(lastSuccessfulTestAt.getTime())
          ? lastSuccessfulTestAt
          : null,
      lastVerifyMessageAr:
        row?.lastVerifyMessageAr ??
        (useEnvCredentials && isEnabled
          ? 'تم تفعيل خدمة ArabyBot تلقائيًا من متغيرات البيئة (ARABYBOT_PUBLIC_KEY).'
          : null),
      lastVerifyMessageEn:
        cfg.lastVerifyMessageEn ??
        (useEnvCredentials && isEnabled
          ? 'ArabyBot service configured automatically from environment variables.'
          : null),
      providerSnapshot: cfg.providerSnapshot ?? null,
      updatedAt: row?.updatedAt ?? null,
      updatedByName: row?.updatedByName ?? null,
    };
  }

  /**
   * Self-heals transient DISCONNECTED states when valid credentials are present
   * using a 30-second cooldown and single in-flight ping lock.
   */
  private async maybeAutoVerifyIfDisconnected(
    rt: ResolvedWhatsAppOtpRuntimeConfig,
  ): Promise<ResolvedWhatsAppOtpRuntimeConfig> {
    if (
      !rt.isEnabled ||
      !rt.apiPublicKey ||
      (rt.hmacEnabled && !rt.apiSecretKey) ||
      rt.connectionStatus !== 'DISCONNECTED' ||
      typeof this.provider?.ping !== 'function'
    ) {
      return rt;
    }

    const fp = computeCredentialFingerprint(
      rt.apiPublicKey,
      rt.hmacEnabled,
      Boolean(rt.apiSecretKey),
    );
    const nowMs = Date.now();
    const lastAttempt = this.autoVerifyLastAttemptAt.get(fp) ?? 0;
    if (nowMs - lastAttempt < 30_000) {
      return rt;
    }

    let inFlight = this.autoVerifyInFlight.get(fp);
    if (!inFlight) {
      this.autoVerifyLastAttemptAt.set(fp, nowMs);
      inFlight = (async () => {
        try {
          const pingRes = await this.provider.ping({
            apiPublicKey: rt.apiPublicKey,
            apiSecretKey: rt.apiSecretKey || undefined,
            hmacEnabled: rt.hmacEnabled,
            timeoutMs: rt.timeoutMs,
          });
          const existing = await this.prisma.systemIntegrationConfig
            .findUnique({ where: { providerKey: ARABYBOT_OTP_PROVIDER_KEY } })
            .catch(() => null);
          const now = new Date();
          const publicCfg = existing
            ? this.parsePublicConfig(existing.publicConfig)
            : {
                hmacEnabled: rt.hmacEnabled,
                defaultCountryCode: rt.defaultCountryCode,
                defaultLang: rt.defaultLang,
                timeoutMs: rt.timeoutMs,
                otpLength: rt.otpLength,
                expirySeconds: rt.expirySeconds,
                resendCooldownSeconds: rt.resendCooldownSeconds,
                maxVerifyAttempts: rt.maxVerifyAttempts,
                maxResendAttempts: rt.maxResendAttempts,
                maxRequestsPerPhone: rt.maxRequestsPerPhone,
                maxRequestsPerIp: rt.maxRequestsPerIp,
                dailyMessageLimit: rt.dailyMessageLimit,
                monthlyMessageLimit: rt.monthlyMessageLimit,
                policies: { ...rt.policies },
                providerSnapshot: rt.providerSnapshot ?? null,
                lastSuccessfulTestAt: rt.lastSuccessfulTestAt?.toISOString() ?? null,
              };

          const nextStatus: ArabyBotConnectionStatus = pingRes.ok
            ? 'CONNECTED'
            : pingRes.invalidCredentials
              ? 'INVALID_CREDENTIALS'
              : 'DISCONNECTED';
          const nextPublicCfg: StoredWhatsAppOtpPublicConfig = {
            ...publicCfg,
            providerSnapshot: pingRes.ok
              ? pingRes.appSnapshot ?? null
              : publicCfg.providerSnapshot ?? null,
            lastSuccessfulTestAt: pingRes.ok
              ? now.toISOString()
              : publicCfg.lastSuccessfulTestAt ?? null,
            lastVerifyMessageEn: pingRes.messageEn,
            testedKeyFingerprint: fp,
          };

          await this.prisma.systemIntegrationConfig
            .upsert({
              where: { providerKey: ARABYBOT_OTP_PROVIDER_KEY },
              update: {
                publicConfig: nextPublicCfg as unknown as Prisma.InputJsonValue,
                lastVerifiedAt: pingRes.ok ? now : existing?.lastVerifiedAt ?? null,
                lastVerifyStatus: nextStatus,
                lastVerifyMessageAr: pingRes.messageAr,
              },
              create: {
                providerKey: ARABYBOT_OTP_PROVIDER_KEY,
                isEnabled: rt.isEnabled,
                publicConfig: nextPublicCfg as unknown as Prisma.InputJsonValue,
                encryptedSecrets: {},
                lastVerifiedAt: pingRes.ok ? now : null,
                lastVerifyStatus: nextStatus,
                lastVerifyMessageAr: pingRes.messageAr,
              },
            })
            .catch(() => undefined);

          await this.prisma.otpProviderEventLog
            ?.create({
              data: {
                action: 'PING',
                success: pingRes.ok,
                httpStatus: pingRes.httpStatus,
                errorCode: pingRes.errorCode ?? null,
                errorMessageAr: pingRes.ok ? null : pingRes.messageAr,
                errorMessageEn: pingRes.ok ? null : pingRes.messageEn,
                latencyMs: pingRes.latencyMs,
                billableUnits: 0,
                responseSnapshot: (pingRes.appSnapshot ?? undefined) as
                  | Prisma.InputJsonValue
                  | undefined,
              },
            })
            .catch(() => undefined);
        } finally {
          this.autoVerifyInFlight.delete(fp);
        }
      })();
      this.autoVerifyInFlight.set(fp, inFlight);
    }

    await inFlight.catch(() => undefined);
    return this.resolveRuntimeConfig();
  }

  async getPublicCapabilities() {
    const initial = await this.resolveRuntimeConfig();
    const rt = await this.maybeAutoVerifyIfDisconnected(initial);
    const ready = Boolean(
      rt.isEnabled &&
        rt.apiPublicKey &&
        (!rt.hmacEnabled || Boolean(rt.apiSecretKey)) &&
        rt.connectionStatus === 'CONNECTED',
    );
    // Keep mandatory verification flags active whenever integration is enabled so
    // transient provider/ping failures fail securely instead of bypassing checks.
    const policyActive = Boolean(rt.isEnabled);
    return {
      enabled: ready,
      requireOnRegister: policyActive ? rt.policies.requireOnRegister : false,
      verifyAddedPhone: policyActive ? rt.policies.verifyAddedPhone : false,
      verifyPhoneChange: policyActive ? rt.policies.verifyPhoneChange : false,
      enablePasswordRecovery: policyActive ? rt.policies.enablePasswordRecovery : false,
      enablePasswordlessLogin: policyActive ? rt.policies.enablePasswordlessLogin : false,
      optionalVerifyForGoogleUsers: policyActive
        ? rt.policies.optionalVerifyForGoogleUsers
        : false,
      defaultCountryCode: rt.defaultCountryCode,
      defaultLang: rt.defaultLang,
      otpLength: rt.otpLength,
      expirySeconds: rt.expirySeconds,
      resendCooldownSeconds: rt.resendCooldownSeconds,
    };
  }

  async getSettingsForAdmin() {
    const initial = await this.resolveRuntimeConfig();
    const rt = await this.maybeAutoVerifyIfDisconnected(initial);
    return {
      providerKey: ARABYBOT_OTP_PROVIDER_KEY,
      providerName: 'ArabyBot WhatsApp OTP',
      baseUrl: ARABYBOT_OTP_BASE_URL,
      credentialSource: rt.credentialSource,
      isEnabled: rt.isEnabled,
      hasPublicKey: Boolean(rt.apiPublicKey),
      hasSecretKey: Boolean(rt.apiSecretKey),
      apiPublicKeyMasked: maskSecretValue(rt.apiPublicKey),
      apiSecretKeyMasked: maskSecretValue(rt.apiSecretKey),
      hmacEnabled: rt.hmacEnabled,
      defaultCountryCode: rt.defaultCountryCode,
      defaultLang: rt.defaultLang,
      timeoutMs: rt.timeoutMs,
      otpLength: rt.otpLength,
      expirySeconds: rt.expirySeconds,
      resendCooldownSeconds: rt.resendCooldownSeconds,
      maxVerifyAttempts: rt.maxVerifyAttempts,
      maxResendAttempts: rt.maxResendAttempts,
      maxRequestsPerPhone: rt.maxRequestsPerPhone,
      maxRequestsPerIp: rt.maxRequestsPerIp,
      dailyMessageLimit: rt.dailyMessageLimit,
      monthlyMessageLimit: rt.monthlyMessageLimit,
      policies: rt.policies,
      connectionStatus: rt.connectionStatus,
      connectionStatusLabelAr: getConnectionStatusLabelAr(rt.connectionStatus),
      connectionStatusLabelEn: getConnectionStatusLabelEn(rt.connectionStatus),
      lastVerifiedAt: rt.lastVerifiedAt,
      lastSuccessfulTestAt: rt.lastSuccessfulTestAt,
      lastVerifyMessageAr: rt.lastVerifyMessageAr,
      lastVerifyMessageEn: rt.lastVerifyMessageEn,
      providerSnapshot: rt.providerSnapshot,
      updatedAt: rt.updatedAt,
      updatedByName: rt.updatedByName,
      encryptionKeyConfigured: Boolean(
        process.env.INTEGRATION_ENCRYPTION_KEY?.trim() ||
          process.env.INTEGRATION_CONFIG_ENCRYPTION_KEY?.trim() ||
          process.env.PAYMOB_CONFIG_ENCRYPTION_KEY?.trim() ||
          process.env.SESSION_SECRET?.trim() ||
          process.env.NODE_ENV !== 'production',
      ),
    };
  }

  async updateSettingsForAdmin(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ipAddress?: string,
  ) {
    const parsed = arabyBotSettingsUpdateSchema.parse(rawBody ?? {});
    const existing = await this.prisma.systemIntegrationConfig.findUnique({
      where: { providerKey: ARABYBOT_OTP_PROVIDER_KEY },
    });
    const envCfg = this.resolveEnvBootstrapConfig();
    const existingPublic = this.parsePublicConfig(existing?.publicConfig);
    const existingSecrets =
      (existing?.encryptedSecrets as Record<string, string | null> | null) ?? {};
    const existingPlainPublic = this.decryptSecret(existingSecrets.apiPublicKeyEnc);
    const existingPlainSecret = this.decryptSecret(existingSecrets.apiSecretKeyEnc);
    const baselinePlainPublic = existingPlainPublic || envCfg.publicKey;
    const baselinePlainSecret = existingPlainSecret || envCfg.secretKey;

    let nextPublicPlain = baselinePlainPublic;
    let nextPublicEnc = existingSecrets.apiPublicKeyEnc || null;
    let credentialsChanged = false;

    if (parsed.apiPublicKey !== undefined) {
      const candidate = parsed.apiPublicKey.trim();
      if (!candidate) {
        if (existingPlainPublic) credentialsChanged = true;
        nextPublicPlain = '';
        nextPublicEnc = null;
      } else if (!isMaskedSecretPlaceholder(candidate)) {
        if (candidate !== existingPlainPublic) credentialsChanged = true;
        nextPublicPlain = candidate;
        nextPublicEnc = this.encryptSecret(candidate);
      }
    } else if (!nextPublicEnc && existingPlainPublic) {
      nextPublicEnc = this.encryptSecret(existingPlainPublic);
    }

    let nextSecretPlain = baselinePlainSecret;
    let nextSecretEnc = existingSecrets.apiSecretKeyEnc || null;
    if (parsed.apiSecretKey !== undefined) {
      const candidate = parsed.apiSecretKey.trim();
      if (!candidate) {
        if (existingPlainSecret) credentialsChanged = true;
        nextSecretPlain = '';
        nextSecretEnc = null;
      } else if (!isMaskedSecretPlaceholder(candidate)) {
        if (candidate !== existingPlainSecret) credentialsChanged = true;
        nextSecretPlain = candidate;
        nextSecretEnc = this.encryptSecret(candidate);
      }
    } else if (!nextSecretEnc && existingPlainSecret) {
      nextSecretEnc = this.encryptSecret(existingPlainSecret);
    }

    if (parsed.isEnabled && !nextPublicPlain) {
      throw new BadRequestException(
        'يرجى إدخال مفتاح API العام (API Public Key) قبل تفعيل التكامل مع ArabyBot.',
      );
    }

    if (parsed.isEnabled && parsed.hmacEnabled && !nextSecretPlain) {
      throw new BadRequestException(
        'توقيع HMAC-SHA256 مفعّل؛ يرجى إدخال المفتاح السري (API Secret Key) أولاً.',
      );
    }

    this.autoVerifyLastAttemptAt.clear();

    const hmacChanged = parsed.hmacEnabled !== existingPublic.hmacEnabled;
    const timeoutChanged = parsed.timeoutMs !== existingPublic.timeoutMs;
    let nextVerifyStatus = existing?.lastVerifyStatus ?? 'NOT_CONFIGURED';
    let nextVerifyMessageAr = existing?.lastVerifyMessageAr ?? null;
    let nextVerifyMessageEn = existingPublic.lastVerifyMessageEn ?? null;
    let nextProviderSnapshot = existingPublic.providerSnapshot ?? null;
    let nextTestedKeyFingerprint = existingPublic.testedKeyFingerprint ?? null;

    if (!nextPublicPlain) {
      nextVerifyStatus = 'NOT_CONFIGURED';
      nextVerifyMessageAr = getConnectionStatusLabelAr('NOT_CONFIGURED');
      nextVerifyMessageEn = getConnectionStatusLabelEn('NOT_CONFIGURED');
      nextProviderSnapshot = null;
      nextTestedKeyFingerprint = null;
    } else if (!parsed.isEnabled) {
      nextVerifyStatus = 'DISABLED';
      nextVerifyMessageAr = getConnectionStatusLabelAr('DISABLED');
      nextVerifyMessageEn = getConnectionStatusLabelEn('DISABLED');
    } else if (credentialsChanged || hmacChanged || nextVerifyStatus === 'NOT_CONFIGURED') {
      nextVerifyStatus = 'DISCONNECTED';
      nextVerifyMessageAr = 'تم تحديث بيانات الربط. جاري التحقق من الاتصال (/ping)...';
      nextVerifyMessageEn = 'Credentials updated. Verifying live connection...';
      nextProviderSnapshot = null;
    }

    const anyPolicyEnabled =
      parsed.policies.requireOnRegister ||
      parsed.policies.verifyAddedPhone ||
      parsed.policies.verifyPhoneChange ||
      parsed.policies.enablePasswordRecovery ||
      parsed.policies.enablePasswordlessLogin ||
      parsed.policies.optionalVerifyForGoogleUsers;

    const shouldAutoVerifyOnSave =
      parsed.isEnabled &&
      Boolean(nextPublicPlain) &&
      (!parsed.hmacEnabled || Boolean(nextSecretPlain)) &&
      (nextVerifyStatus !== 'CONNECTED' || credentialsChanged || hmacChanged || timeoutChanged);

    let autoPingVerifiedAt: Date | null = null;
    let autoPingLastSuccessIso: string | null = null;
    if (shouldAutoVerifyOnSave) {
      const fp = computeCredentialFingerprint(
        nextPublicPlain,
        parsed.hmacEnabled,
        Boolean(nextSecretPlain),
      );
      const pingRes = await this.provider.ping({
        apiPublicKey: nextPublicPlain,
        apiSecretKey: nextSecretPlain || undefined,
        hmacEnabled: parsed.hmacEnabled,
        timeoutMs: parsed.timeoutMs,
      });

      await this.prisma.otpProviderEventLog
        ?.create({
          data: {
            action: 'PING',
            actorUserId: actor.id,
            success: pingRes.ok,
            httpStatus: pingRes.httpStatus,
            errorCode: pingRes.errorCode ?? null,
            errorMessageAr: pingRes.ok ? null : pingRes.messageAr,
            errorMessageEn: pingRes.ok ? null : pingRes.messageEn,
            latencyMs: pingRes.latencyMs,
            billableUnits: 0,
            responseSnapshot: (pingRes.appSnapshot ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
          },
        })
        .catch(() => undefined);

      nextTestedKeyFingerprint = fp;
      if (!pingRes.ok) {
        if (anyPolicyEnabled) {
          throw new BadRequestException(
            pingRes.messageAr ||
              'لا يمكن تفعيل سياسات التحقق عبر واتساب قبل تفعيل الخدمة وإتمام اختبار الاتصال (/ping) بنجاح.',
          );
        }
        nextVerifyStatus = pingRes.invalidCredentials ? 'INVALID_CREDENTIALS' : 'DISCONNECTED';
        nextVerifyMessageAr = pingRes.messageAr;
        nextVerifyMessageEn = pingRes.messageEn;
      } else {
        autoPingVerifiedAt = new Date();
        autoPingLastSuccessIso = autoPingVerifiedAt.toISOString();
        nextVerifyStatus = 'CONNECTED';
        nextVerifyMessageAr = pingRes.messageAr;
        nextVerifyMessageEn = pingRes.messageEn;
        nextProviderSnapshot = pingRes.appSnapshot ?? null;
      }
    }

    const nextPublicConfig: StoredWhatsAppOtpPublicConfig = {
      hmacEnabled: parsed.hmacEnabled,
      defaultCountryCode: parsed.defaultCountryCode,
      defaultLang: parsed.defaultLang,
      timeoutMs: parsed.timeoutMs,
      otpLength: parsed.otpLength,
      expirySeconds: parsed.expirySeconds,
      resendCooldownSeconds: parsed.resendCooldownSeconds,
      maxVerifyAttempts: parsed.maxVerifyAttempts,
      maxResendAttempts: parsed.maxResendAttempts,
      maxRequestsPerPhone: parsed.maxRequestsPerPhone,
      maxRequestsPerIp: parsed.maxRequestsPerIp,
      dailyMessageLimit: parsed.dailyMessageLimit,
      monthlyMessageLimit: parsed.monthlyMessageLimit,
      policies: parsed.isEnabled ? parsed.policies : { ...DEFAULT_WHATSAPP_OTP_POLICIES },
      providerSnapshot: nextProviderSnapshot,
      lastSuccessfulTestAt:
        autoPingLastSuccessIso ??
        (credentialsChanged || hmacChanged ? null : existingPublic.lastSuccessfulTestAt ?? null),
      lastVerifyMessageEn: nextVerifyMessageEn,
      testedKeyFingerprint: nextTestedKeyFingerprint,
    };

    await this.prisma.systemIntegrationConfig.upsert({
      where: { providerKey: ARABYBOT_OTP_PROVIDER_KEY },
      update: {
        isEnabled: parsed.isEnabled,
        publicConfig: nextPublicConfig as unknown as Prisma.InputJsonValue,
        encryptedSecrets: {
          apiPublicKeyEnc: nextPublicEnc,
          apiSecretKeyEnc: nextSecretEnc,
        },
        ...(autoPingVerifiedAt ? { lastVerifiedAt: autoPingVerifiedAt } : {}),
        lastVerifyStatus: nextVerifyStatus,
        lastVerifyMessageAr: nextVerifyMessageAr,
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
      create: {
        providerKey: ARABYBOT_OTP_PROVIDER_KEY,
        isEnabled: parsed.isEnabled,
        publicConfig: nextPublicConfig as unknown as Prisma.InputJsonValue,
        encryptedSecrets: {
          apiPublicKeyEnc: nextPublicEnc,
          apiSecretKeyEnc: nextSecretEnc,
        },
        ...(autoPingVerifiedAt ? { lastVerifiedAt: autoPingVerifiedAt } : {}),
        lastVerifyStatus: nextVerifyStatus,
        lastVerifyMessageAr: nextVerifyMessageAr,
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ARABYBOT_SETTINGS_UPDATED',
      entityType: 'SystemIntegrationConfig',
      entityId: ARABYBOT_OTP_PROVIDER_KEY,
      metadata: {
        isEnabled: parsed.isEnabled,
        hmacEnabled: parsed.hmacEnabled,
        defaultCountryCode: parsed.defaultCountryCode,
        defaultLang: parsed.defaultLang,
        otpLength: parsed.otpLength,
        expirySeconds: parsed.expirySeconds,
        policies: nextPublicConfig.policies,
        credentialsChanged,
      },
      ipAddress,
    });

    return this.getSettingsForAdmin();
  }

  async testConnectionForAdmin(
    actor: AuthenticatedContextUser,
    ipAddress?: string,
    rawBody?: unknown,
  ) {
    this.autoVerifyLastAttemptAt.clear();
    const candidate = arabyBotTestConnectionInputSchema.parse(rawBody ?? {});
    const hasCandidateOverrides =
      candidate.apiPublicKey !== undefined ||
      candidate.apiSecretKey !== undefined ||
      candidate.hmacEnabled !== undefined ||
      candidate.isEnabled !== undefined ||
      candidate.timeoutMs !== undefined;

    const rt = await this.resolveRuntimeConfig();
    const existing = await this.prisma.systemIntegrationConfig.findUnique({
      where: { providerKey: ARABYBOT_OTP_PROVIDER_KEY },
    });
    const existingSecrets =
      (existing?.encryptedSecrets as Record<string, string | null> | null) ?? {};

    let testPublicPlain = rt.apiPublicKey;
    let nextPublicEnc: string | null | undefined = undefined;
    if (candidate.apiPublicKey !== undefined) {
      const trimmed = candidate.apiPublicKey.trim();
      if (!trimmed) {
        testPublicPlain = '';
        nextPublicEnc = null;
      } else if (!isMaskedSecretPlaceholder(trimmed)) {
        testPublicPlain = trimmed;
        nextPublicEnc = this.encryptSecret(trimmed);
      }
    }

    let testSecretPlain = rt.apiSecretKey;
    let nextSecretEnc: string | null | undefined = undefined;
    if (candidate.apiSecretKey !== undefined) {
      const trimmed = candidate.apiSecretKey.trim();
      if (!trimmed) {
        testSecretPlain = '';
        nextSecretEnc = null;
      } else if (!isMaskedSecretPlaceholder(trimmed)) {
        testSecretPlain = trimmed;
        nextSecretEnc = this.encryptSecret(trimmed);
      }
    }

    if (!testPublicPlain) {
      throw new BadRequestException(
        'لم يتم حفظ مفتاح API العام (API Public Key). أدخل البيانات واضغط "حفظ الإعدادات" أو أدخل المفتاح أولاً.',
      );
    }

    const testHmacEnabled = candidate.hmacEnabled ?? rt.hmacEnabled;
    const testTimeoutMs = candidate.timeoutMs ?? rt.timeoutMs;
    const testIsEnabled =
      candidate.isEnabled ?? (hasCandidateOverrides && candidate.apiPublicKey ? true : rt.isEnabled);

    const pingResult = await this.provider.ping({
      apiPublicKey: testPublicPlain,
      apiSecretKey: testSecretPlain || undefined,
      hmacEnabled: testHmacEnabled,
      timeoutMs: testTimeoutMs,
    });

    const publicCfg: StoredWhatsAppOtpPublicConfig = existing
      ? this.parsePublicConfig(existing.publicConfig)
      : {
          hmacEnabled: testHmacEnabled,
          defaultCountryCode: rt.defaultCountryCode,
          defaultLang: rt.defaultLang,
          timeoutMs: testTimeoutMs,
          otpLength: rt.otpLength,
          expirySeconds: rt.expirySeconds,
          resendCooldownSeconds: rt.resendCooldownSeconds,
          maxVerifyAttempts: rt.maxVerifyAttempts,
          maxResendAttempts: rt.maxResendAttempts,
          maxRequestsPerPhone: rt.maxRequestsPerPhone,
          maxRequestsPerIp: rt.maxRequestsPerIp,
          dailyMessageLimit: rt.dailyMessageLimit,
          monthlyMessageLimit: rt.monthlyMessageLimit,
          policies: { ...rt.policies },
          providerSnapshot: rt.providerSnapshot,
          lastSuccessfulTestAt: rt.lastSuccessfulTestAt?.toISOString() ?? null,
        };
    const now = new Date();
    const fp = computeCredentialFingerprint(
      testPublicPlain,
      testHmacEnabled,
      Boolean(testSecretPlain),
    );

    const nextStatus: ArabyBotConnectionStatus = pingResult.ok
      ? testIsEnabled
        ? 'CONNECTED'
        : 'DISABLED'
      : pingResult.invalidCredentials
        ? 'INVALID_CREDENTIALS'
        : 'DISCONNECTED';

    const nextPublicCfg: StoredWhatsAppOtpPublicConfig = {
      ...publicCfg,
      hmacEnabled: testHmacEnabled,
      timeoutMs: testTimeoutMs,
      providerSnapshot: pingResult.ok ? pingResult.appSnapshot ?? null : publicCfg.providerSnapshot,
      lastSuccessfulTestAt: pingResult.ok
        ? now.toISOString()
        : publicCfg.lastSuccessfulTestAt ?? null,
      lastVerifyMessageEn: pingResult.messageEn,
      testedKeyFingerprint: fp,
    };

    const nextSecretsPayload: Record<string, string | null> = {
      ...existingSecrets,
      ...(nextPublicEnc !== undefined ? { apiPublicKeyEnc: nextPublicEnc } : {}),
      ...(nextSecretEnc !== undefined ? { apiSecretKeyEnc: nextSecretEnc } : {}),
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.systemIntegrationConfig.upsert({
        where: { providerKey: ARABYBOT_OTP_PROVIDER_KEY },
        update: {
          isEnabled: testIsEnabled,
          publicConfig: nextPublicCfg as unknown as Prisma.InputJsonValue,
          ...(nextPublicEnc !== undefined || nextSecretEnc !== undefined
            ? { encryptedSecrets: nextSecretsPayload as unknown as Prisma.InputJsonValue }
            : {}),
          lastVerifiedAt: pingResult.ok ? now : existing?.lastVerifiedAt ?? null,
          lastVerifyStatus: nextStatus,
          lastVerifyMessageAr: pingResult.messageAr,
          updatedById: actor.id,
          updatedByName: actor.fullName,
        },
        create: {
          providerKey: ARABYBOT_OTP_PROVIDER_KEY,
          isEnabled: testIsEnabled,
          publicConfig: nextPublicCfg as unknown as Prisma.InputJsonValue,
          encryptedSecrets: nextSecretsPayload as unknown as Prisma.InputJsonValue,
          lastVerifiedAt: pingResult.ok ? now : null,
          lastVerifyStatus: nextStatus,
          lastVerifyMessageAr: pingResult.messageAr,
          updatedById: actor.id,
          updatedByName: actor.fullName,
        },
      });

      await tx.otpProviderEventLog.create({
        data: {
          action: 'PING',
          actorUserId: actor.id,
          success: pingResult.ok,
          httpStatus: pingResult.httpStatus,
          errorCode: pingResult.errorCode ?? null,
          errorMessageAr: pingResult.ok ? null : pingResult.messageAr,
          errorMessageEn: pingResult.ok ? null : pingResult.messageEn,
          latencyMs: pingResult.latencyMs,
          billableUnits: 0,
          responseSnapshot: (pingResult.appSnapshot ?? undefined) as
            | Prisma.InputJsonValue
            | undefined,
        },
      });
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ARABYBOT_CONNECTION_TESTED',
      entityType: 'SystemIntegrationConfig',
      entityId: ARABYBOT_OTP_PROVIDER_KEY,
      metadata: {
        ok: pingResult.ok,
        status: nextStatus,
        httpStatus: pingResult.httpStatus,
        errorCode: pingResult.errorCode ?? null,
      },
      ipAddress,
    });

    const settings = await this.getSettingsForAdmin();
    return {
      ok: pingResult.ok,
      connectionStatus: settings.connectionStatus,
      connectionStatusLabelAr: settings.connectionStatusLabelAr,
      connectionStatusLabelEn: settings.connectionStatusLabelEn,
      messageAr: pingResult.messageAr,
      messageEn: pingResult.messageEn,
      latencyMs: pingResult.latencyMs,
      providerSnapshot: pingResult.appSnapshot ?? null,
      settings,
    };
  }
}
