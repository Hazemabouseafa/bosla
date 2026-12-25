import { Inject, Injectable, Optional } from '@nestjs/common';
import {
  EASYKASH_DEFAULT_PAYMENT_OPTIONS,
  ELECTRONIC_PAYMENT_GATEWAYS,
  type ElectronicPaymentGatewayKey,
  SHA7NAWY_WALLET_METHODS,
  easykashSettingsUpdateSchema,
  encryptSecretAesGcm,
  isMaskedSecretPlaceholder,
  kashierSettingsUpdateSchema,
  maskSecretValue,
  paymobSettingsUpdateSchema,
  sha7nawySettingsUpdateSchema,
} from '@bosla/shared';
import {
  LEGACY_PAYMOB_PROVIDER_KEYS,
  PAYMOB_PROVIDER_KEY,
  decryptPaymobSecretWithFallback,
  getCanonicalPaymobEncryptionKey,
} from '../../core/paymob-config.helper';
import { AuditService } from '../../core/audit.service';
import type { AuthenticatedContextUser } from '../../core/decorators';
import { PrismaService } from '../../core/prisma.service';
import { EasykashClient } from './easykash.client';
import { KashierClient } from './kashier.client';
import { PaymobClient } from './paymob.client';
import { Sha7nawyClient } from './sha7nawy.client';

export interface ActiveCheckoutGatewaySummary {
  id: ElectronicPaymentGatewayKey;
  nameAr: string;
  nameEn: string;
  subtitleAr: string;
  subtitleEn: string;
  mode: 'TEST' | 'LIVE';
  currency: string;
  methods: Array<{ code: string; labelAr: string; labelEn: string }>;
  defaultCartPaymentMethod: 'PAYMOB_CARD' | 'KASHIER' | 'SHA7NAWY' | 'EASYKASH';
}

@Injectable()
export class PaymentSettingsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Optional() @Inject(PaymobClient) private readonly paymob?: PaymobClient,
    @Optional() @Inject(KashierClient) private readonly kashier?: KashierClient,
    @Optional() @Inject(Sha7nawyClient) private readonly sha7nawy?: Sha7nawyClient,
    @Optional() @Inject(EasykashClient) private readonly easykash?: EasykashClient,
  ) {}

  private decryptOrEmpty(cipherText?: string | null): string {
    return decryptPaymobSecretWithFallback(cipherText);
  }

  /**
   * Preserves previously saved encrypted secrets if input is omitted, empty string (`""`),
   * or a masked placeholder (`••••1234`) so saving unrelated fields never erases credentials.
   */
  private resolvePreservedEncryptedField(
    incomingVal: string | null | undefined,
    existingCipher: string | null | undefined,
  ): string | null {
    if (incomingVal === undefined || incomingVal === null) {
      return existingCipher ?? null;
    }
    const trimmed = incomingVal.trim();
    if (!trimmed || isMaskedSecretPlaceholder(trimmed)) {
      return existingCipher ?? null;
    }
    return encryptSecretAesGcm(trimmed, getCanonicalPaymobEncryptionKey());
  }

  buildAllWebhookUrls() {
    const publicBase = (
      process.env.NEXT_PUBLIC_APP_URL ||
      process.env.APP_URL ||
      process.env.APP_BASE_URL ||
      'https://bosla.academy'
    ).replace(/\/$/, '');

    return {
      paymob: {
        transactionWebhookUrl: `${publicBase}/api/v1/payments/paymob/webhook`,
        commerceWebhookUrl: `${publicBase}/api/v1/commerce/webhooks/paymob`,
        returnCallbackUrl: `${publicBase}/membership/checkout-result`,
      },
      kashier: {
        transactionWebhookUrl: `${publicBase}/api/v1/payments/kashier/webhook`,
        commerceWebhookUrl: `${publicBase}/api/v1/commerce/webhooks/kashier`,
        returnCallbackUrl: `${publicBase}/membership/checkout-result`,
      },
      sha7nawy: {
        transactionWebhookUrl: `${publicBase}/api/v1/payments/sha7nawy/webhook`,
        commerceWebhookUrl: `${publicBase}/api/v1/commerce/webhooks/sha7nawy`,
        returnCallbackUrl: `${publicBase}/membership/checkout-result`,
      },
      easykash: {
        transactionWebhookUrl: `${publicBase}/api/v1/payments/easykash/webhook`,
        commerceWebhookUrl: `${publicBase}/api/v1/commerce/webhooks/easykash`,
        returnCallbackUrl: `${publicBase}/membership/checkout-result`,
      },
    };
  }

  private async findPaymobConfigRow() {
    const rows = await this.prisma.paymentGatewayConfig.findMany({
      where: { providerKey: { in: [...LEGACY_PAYMOB_PROVIDER_KEYS] } },
    });
    return (
      rows.find((r) => r.providerKey === PAYMOB_PROVIDER_KEY) ??
      rows.find((r) => r.providerKey === 'paymob') ??
      null
    );
  }

  async getPaymobConfigForAdmin() {
    const row = await this.findPaymobConfigRow();
    const webhooks = this.buildAllWebhookUrls().paymob;

    const testApiKeyPlain = this.decryptOrEmpty(row?.testApiKeyEnc) || process.env.PAYMOB_API_KEY || '';
    const testHmacPlain =
      this.decryptOrEmpty(row?.testHmacSecretEnc) || process.env.PAYMOB_HMAC_SECRET || '';
    const testSecretPlain = this.decryptOrEmpty(row?.testSecretKeyEnc);
    const liveApiKeyPlain = this.decryptOrEmpty(row?.liveApiKeyEnc);
    const liveHmacPlain = this.decryptOrEmpty(row?.liveHmacSecretEnc);
    const liveSecretPlain = this.decryptOrEmpty(row?.liveSecretKeyEnc);

    const mode = (row?.mode || 'TEST') as 'TEST' | 'LIVE';
    const isEnabled = row ? row.isEnabled : Boolean(process.env.PAYMOB_API_KEY);
    const testIntegrationId = row?.testIntegrationId ?? process.env.PAYMOB_INTEGRATION_ID ?? '';
    const testWalletIntegrationId = row?.testWalletIntegrationId ?? '';
    const testIframeId = row?.testIframeId ?? process.env.PAYMOB_IFRAME_ID ?? '';
    const testPublicKey = row?.testPublicKey ?? '';
    const liveIntegrationId = row?.liveIntegrationId ?? '';
    const liveWalletIntegrationId = row?.liveWalletIntegrationId ?? '';
    const liveIframeId = row?.liveIframeId ?? '';
    const livePublicKey = row?.livePublicKey ?? '';

    const testMissing: string[] = [];
    if (!testApiKeyPlain) testMissing.push('API Key (Test)');
    if (!testIntegrationId?.trim()) testMissing.push('Integration ID (Test)');
    if (!testIframeId?.trim()) testMissing.push('iFrame ID (Test)');
    if (!testHmacPlain) testMissing.push('HMAC Secret (Test)');

    const liveMissing: string[] = [];
    if (!liveApiKeyPlain) liveMissing.push('API Key (Live)');
    if (!liveIntegrationId?.trim()) liveMissing.push('Integration ID (Live)');
    if (!liveIframeId?.trim()) liveMissing.push('iFrame ID (Live)');
    if (!liveHmacPlain) liveMissing.push('HMAC Secret (Live)');

    const testReady = testMissing.length === 0;
    const liveReady = liveMissing.length === 0;
    const activeMissing = mode === 'LIVE' ? liveMissing : testMissing;
    const activeModeReady = mode === 'LIVE' ? liveReady : testReady;

    return {
      providerKey: 'PAYMOB' as const,
      isEnabled,
      mode,
      currency: row?.currency || 'EGP',
      testIntegrationId,
      testWalletIntegrationId,
      testIframeId,
      testPublicKey,
      testApiKeyMasked: maskSecretValue(testApiKeyPlain),
      testHmacSecretMasked: maskSecretValue(testHmacPlain),
      testSecretKeyMasked: maskSecretValue(testSecretPlain),
      hasTestApiKey: Boolean(testApiKeyPlain),
      hasTestHmacSecret: Boolean(testHmacPlain),
      hasTestSecretKey: Boolean(testSecretPlain),
      liveIntegrationId,
      liveWalletIntegrationId,
      liveIframeId,
      livePublicKey,
      liveApiKeyMasked: maskSecretValue(liveApiKeyPlain),
      liveHmacSecretMasked: maskSecretValue(liveHmacPlain),
      liveSecretKeyMasked: maskSecretValue(liveSecretPlain),
      hasLiveApiKey: Boolean(liveApiKeyPlain),
      hasLiveHmacSecret: Boolean(liveHmacPlain),
      hasLiveSecretKey: Boolean(liveSecretPlain),
      savedCredentialsPresent: Boolean(
        mode === 'LIVE'
          ? liveApiKeyPlain || liveHmacPlain || liveSecretPlain || liveIntegrationId
          : testApiKeyPlain || testHmacPlain || testSecretPlain || testIntegrationId,
      ),
      connectionVerified: row?.lastVerifyStatus === 'READY',
      updatedByName: row?.updatedByName || null,
      updatedAt: row?.updatedAt || null,
      lastVerifiedAt: row?.lastVerifiedAt || null,
      lastVerifyStatus: row?.lastVerifyStatus || null,
      lastVerifyMessageAr: row?.lastVerifyMessageAr || null,
      readiness: {
        testReady,
        liveReady,
        activeModeReady,
        testMissing,
        liveMissing,
        activeMissing,
      },
      webhooks,
      fieldGuides: [
        {
          field: 'API Key',
          whereToGetAr: 'من لوحة تحكم Paymob Accept مصر ← Settings ← Account Info ← API Key.',
          whereToGetEn: 'From Paymob Accept Egypt dashboard -> Settings -> Account Info -> API Key.',
        },
        {
          field: 'Integration ID',
          whereToGetAr:
            'من Developers ← Payment Integrations ← انسخ Integration ID الخاص بالبطاقات (Online Card) أو المحافظ.',
          whereToGetEn:
            'From Developers -> Payment Integrations -> Copy card or wallet Integration ID.',
        },
        {
          field: 'iFrame ID',
          whereToGetAr: 'من Developers ← iFrames ← انسخ رقم الإطار iFrame ID.',
          whereToGetEn: 'From Developers -> iFrames -> Copy the iFrame ID.',
        },
        {
          field: 'HMAC Secret',
          whereToGetAr: 'من Settings ← Account Info ← HMAC Secret للتحقق التشفيري SHA-512.',
          whereToGetEn: 'From Settings -> Account Info -> HMAC Secret (SHA-512 webhook verification).',
        },
      ],
    };
  }

  async getKashierConfigForAdmin() {
    const row = await this.prisma.paymentGatewayConfig.findUnique({
      where: { providerKey: 'KASHIER' },
    });
    const pub = (row?.publicConfig as Record<string, any> | null) || {};
    const webhooks = this.buildAllWebhookUrls().kashier;

    const testMerchantId =
      row?.testMerchantId ?? row?.testPublicKey ?? process.env.KASHIER_TEST_MERCHANT_ID ?? '';
    const testApiKeyPlain =
      this.decryptOrEmpty(row?.testApiKeyEnc) || process.env.KASHIER_TEST_API_KEY || '';
    const testSecretPlain =
      this.decryptOrEmpty(row?.testSecretKeyEnc) || process.env.KASHIER_TEST_SECRET_KEY || '';

    const liveMerchantId =
      row?.liveMerchantId ?? row?.livePublicKey ?? process.env.KASHIER_LIVE_MERCHANT_ID ?? '';
    const liveApiKeyPlain =
      this.decryptOrEmpty(row?.liveApiKeyEnc) || process.env.KASHIER_LIVE_API_KEY || '';
    const liveSecretPlain =
      this.decryptOrEmpty(row?.liveSecretKeyEnc) || process.env.KASHIER_LIVE_SECRET_KEY || '';

    const mode = (row?.mode || 'TEST') as 'TEST' | 'LIVE';
    const isEnabled = Boolean(row?.isEnabled);
    const allowedMethods = String(pub.allowedMethods || 'card,wallet');

    const testMissing: string[] = [];
    if (!testMerchantId?.trim()) testMissing.push('Merchant ID (MID-...)');
    if (!testApiKeyPlain) testMissing.push('Payment API Key (Test)');
    if (!testSecretPlain) testMissing.push('Secret Key (Test)');

    const liveMissing: string[] = [];
    if (!liveMerchantId?.trim()) liveMissing.push('Merchant ID (MID-...)');
    if (!liveApiKeyPlain) liveMissing.push('Payment API Key (Live)');
    if (!liveSecretPlain) liveMissing.push('Secret Key (Live)');

    const testReady = testMissing.length === 0;
    const liveReady = liveMissing.length === 0;
    const activeMissing = mode === 'LIVE' ? liveMissing : testMissing;
    const activeModeReady = mode === 'LIVE' ? liveReady : testReady;

    return {
      providerKey: 'KASHIER' as const,
      isEnabled,
      mode,
      currency: row?.currency || 'EGP',
      allowedMethods,
      testMerchantId,
      testApiKeyMasked: maskSecretValue(testApiKeyPlain),
      testSecretKeyMasked: maskSecretValue(testSecretPlain),
      hasTestApiKey: Boolean(testApiKeyPlain),
      hasTestSecretKey: Boolean(testSecretPlain),
      liveMerchantId,
      liveApiKeyMasked: maskSecretValue(liveApiKeyPlain),
      liveSecretKeyMasked: maskSecretValue(liveSecretPlain),
      hasLiveApiKey: Boolean(liveApiKeyPlain),
      hasLiveSecretKey: Boolean(liveSecretPlain),
      savedCredentialsPresent: Boolean(
        mode === 'LIVE'
          ? liveMerchantId || liveApiKeyPlain || liveSecretPlain
          : testMerchantId || testApiKeyPlain || testSecretPlain,
      ),
      connectionVerified: row?.lastVerifyStatus === 'READY',
      updatedByName: row?.updatedByName || null,
      updatedAt: row?.updatedAt || null,
      lastVerifiedAt: row?.lastVerifiedAt || null,
      lastVerifyStatus: row?.lastVerifyStatus || null,
      lastVerifyMessageAr: row?.lastVerifyMessageAr || null,
      readiness: {
        testReady,
        liveReady,
        activeModeReady,
        testMissing,
        liveMissing,
        activeMissing,
      },
      webhooks,
      fieldGuides: [
        {
          field: 'Merchant ID (MID-...)',
          whereToGetAr: 'من لوحة تحكم التاجر في Kashier ← الملف الشخصي / API Keys (يبدأ غالباً بـ MID-).',
          whereToGetEn: 'From Kashier Merchant Dashboard -> API Keys / Profile (starts with MID-).',
        },
        {
          field: 'Payment API Key',
          whereToGetAr:
            'من لوحة تحكم Kashier ← Integrate ← API Keys ← انسخ Payment API Key (يُستخدم في ترويسة api-key والتحقق من x-kashier-signature).',
          whereToGetEn:
            'From Kashier Dashboard -> Integrate -> API Keys -> Payment API Key (used for api-key header & webhook HMAC).',
        },
        {
          field: 'Secret Key',
          whereToGetAr:
            'من لوحة تحكم Kashier ← API Keys ← Secret Keys ← أنشئ أو انسخ Secret Key لكل بيئة (Test / Live) ويُستخدم لإنشاء جلسة الدفع والاستعلام عنها.',
          whereToGetEn:
            'From Kashier Dashboard -> API Keys -> Secret Keys -> copy environment-specific Secret Key (ksk_test_ / ksk_live_).',
        },
      ],
    };
  }

  async getSha7nawyConfigForAdmin() {
    const row = await this.prisma.paymentGatewayConfig.findUnique({
      where: { providerKey: 'SHA7NAWY' },
    });
    const pub = (row?.publicConfig as Record<string, any> | null) || {};
    const webhooks = this.buildAllWebhookUrls().sha7nawy;

    const publicKeyPlain =
      this.decryptOrEmpty(row?.liveApiKeyEnc) ||
      this.decryptOrEmpty(row?.testApiKeyEnc) ||
      row?.livePublicKey ||
      row?.testPublicKey ||
      process.env.SHA7NAWY_PUBLIC_KEY ||
      '';
    const secretKeyPlain =
      this.decryptOrEmpty(row?.liveSecretKeyEnc) ||
      this.decryptOrEmpty(row?.testSecretKeyEnc) ||
      process.env.SHA7NAWY_SECRET_KEY ||
      '';
    const appName = String(pub.appName || process.env.SHA7NAWY_APP_NAME || 'BOSLA Academy');
    const rawMethods: unknown[] = Array.isArray(pub.methods) ? pub.methods : [];
    const allowedSet = new Set<string>(SHA7NAWY_WALLET_METHODS);
    const methods = rawMethods
      .map((m) => String(m))
      .filter((m): m is (typeof SHA7NAWY_WALLET_METHODS)[number] => allowedSet.has(m));
    const effectiveMethods =
      methods.length > 0 ? methods : (['vf_cash', 'or_cash', 'et_cash'] as const);

    const missing: string[] = [];
    if (!publicKeyPlain) missing.push('Public Key');
    if (!secretKeyPlain) missing.push('Secret Key');
    if (!appName.trim()) missing.push('App Name (X-App-Name)');

    const mode = (row?.mode || 'LIVE') as 'TEST' | 'LIVE';
    const activeModeReady = missing.length === 0;

    return {
      providerKey: 'SHA7NAWY' as const,
      isEnabled: Boolean(row?.isEnabled),
      mode,
      currency: row?.currency || 'EGP',
      appName,
      methods: effectiveMethods,
      publicKeyMasked: maskSecretValue(publicKeyPlain),
      secretKeyMasked: maskSecretValue(secretKeyPlain),
      hasPublicKey: Boolean(publicKeyPlain),
      hasSecretKey: Boolean(secretKeyPlain),
      savedCredentialsPresent: Boolean(publicKeyPlain || secretKeyPlain),
      connectionVerified: row?.lastVerifyStatus === 'READY',
      updatedByName: row?.updatedByName || null,
      updatedAt: row?.updatedAt || null,
      lastVerifiedAt: row?.lastVerifiedAt || null,
      lastVerifyStatus: row?.lastVerifyStatus || null,
      lastVerifyMessageAr: row?.lastVerifyMessageAr || null,
      readiness: {
        activeModeReady,
        activeMissing: missing,
      },
      webhooks,
      fieldGuides: [
        {
          field: 'Public Key',
          whereToGetAr: 'من لوحة تاجر شحناوي ← إعدادات الربط / API Keys ← Public Key (يُرسل عند إنشاء رابط الدفع).',
          whereToGetEn: 'From Sha7nawy Gate Merchant Dashboard -> API Keys -> Public Key.',
        },
        {
          field: 'Secret Key',
          whereToGetAr:
            'من لوحة تاجر شحناوي ← API Keys ← Secret Key (يُستخدم للاستعلام والتحقق من توقيع الويبهوك X-Sha7nawy-Signature-256).',
          whereToGetEn:
            'From Sha7nawy Gate Merchant Dashboard -> API Keys -> Secret Key (used for link lookup & webhook verification).',
        },
        {
          field: 'App Name (X-App-Name)',
          whereToGetAr: 'اسم التطبيق أو المتجر المسجل في حساب شحناوي ليظهر في ترويسة الطلب وصفحة الدفع.',
          whereToGetEn: 'Registered merchant application name passed in X-App-Name header.',
        },
      ],
    };
  }

  async getEasykashConfigForAdmin() {
    const row = await this.prisma.paymentGatewayConfig.findUnique({
      where: { providerKey: 'EASYKASH' },
    });
    const pub = (row?.publicConfig as Record<string, any> | null) || {};
    const webhooks = this.buildAllWebhookUrls().easykash;

    const apiKeyPlain =
      this.decryptOrEmpty(row?.liveApiKeyEnc) ||
      this.decryptOrEmpty(row?.testApiKeyEnc) ||
      process.env.EASYKASH_API_KEY ||
      '';
    const hmacSecretPlain =
      this.decryptOrEmpty(row?.liveHmacSecretEnc) ||
      this.decryptOrEmpty(row?.liveSecretKeyEnc) ||
      this.decryptOrEmpty(row?.testHmacSecretEnc) ||
      this.decryptOrEmpty(row?.testSecretKeyEnc) ||
      process.env.EASYKASH_HMAC_SECRET ||
      '';

    const rawOptions: unknown[] = Array.isArray(pub.paymentOptions) ? pub.paymentOptions : [];
    const parsedOptions = Array.from(
      new Set(
        rawOptions
          .map((item) => Number(item))
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 99),
      ),
    );
    const paymentOptions =
      parsedOptions.length > 0 ? parsedOptions : [...EASYKASH_DEFAULT_PAYMENT_OPTIONS];

    const parsedExpiry = Number(pub.cashExpiry);
    const cashExpiry =
      Number.isInteger(parsedExpiry) && parsedExpiry >= 1 && parsedExpiry <= 168 ? parsedExpiry : 3;

    const adminTouched = Boolean(
      row &&
        (row.updatedById ||
          pub.configuredByAdmin === true ||
          row.liveApiKeyEnc ||
          row.liveHmacSecretEnc ||
          row.liveSecretKeyEnc),
    );
    const isEnabled = adminTouched
      ? Boolean(row?.isEnabled)
      : Boolean(row?.isEnabled) || process.env.EASYKASH_CHECKOUT_ENABLED === 'true';

    const missing: string[] = [];
    if (!apiKeyPlain) missing.push('API Key');
    if (!hmacSecretPlain) missing.push('HMAC Secret Key');
    if (paymentOptions.length === 0) missing.push('Payment Options');

    const mode = (row?.mode || 'LIVE') as 'TEST' | 'LIVE';
    const activeModeReady = missing.length === 0;

    return {
      providerKey: 'EASYKASH' as const,
      isEnabled,
      mode,
      currency: row?.currency || 'EGP',
      paymentOptions,
      cashExpiry,
      apiKeyMasked: maskSecretValue(apiKeyPlain),
      hmacSecretMasked: maskSecretValue(hmacSecretPlain),
      hasApiKey: Boolean(apiKeyPlain),
      hasHmacSecret: Boolean(hmacSecretPlain),
      savedCredentialsPresent: Boolean(apiKeyPlain || hmacSecretPlain),
      connectionVerified: row?.lastVerifyStatus === 'READY',
      updatedByName: row?.updatedByName || null,
      updatedAt: row?.updatedAt || null,
      lastVerifiedAt: row?.lastVerifiedAt || null,
      lastVerifyStatus: row?.lastVerifyStatus || null,
      lastVerifyMessageAr: row?.lastVerifyMessageAr || null,
      readiness: {
        activeModeReady,
        activeMissing: missing,
      },
      webhooks,
      fieldGuides: [
        {
          field: 'API Key',
          whereToGetAr:
            'من لوحة تحكم EasyKash (easykash.net) ← Settings ← Integration Settings ← انسخ API Key (يُرسل في ترويسة authorization لإنشاء رابط DirectPayV1 والاستعلام).',
          whereToGetEn:
            'From EasyKash Merchant Dashboard (easykash.net) -> Settings -> Integration Settings -> API Key.',
        },
        {
          field: 'HMAC Secret Key',
          whereToGetAr:
            'من لوحة تحكم EasyKash ← Settings ← Integration Settings ← HMAC Secret Key (يُستخدم للتحقق من توقيع HMAC SHA-512 في signatureHash).',
          whereToGetEn:
            'From EasyKash Dashboard -> Settings -> Integration Settings -> HMAC Secret Key (SHA-512 signatureHash verification).',
        },
        {
          field: 'Callback URL',
          whereToGetAr:
            'انسخ رابط الـ Webhook أدناه وضعه في حقل Callback URL داخل Integration Settings في حساب EasyKash.',
          whereToGetEn:
            'Copy the Webhook URL below into your EasyKash Integration Settings -> Callback URL.',
        },
      ],
    };
  }

  async getAllGatewaysForAdmin() {
    const [paymob, kashier, sha7nawy, easykash] = await Promise.all([
      this.getPaymobConfigForAdmin(),
      this.getKashierConfigForAdmin(),
      this.getSha7nawyConfigForAdmin(),
      this.getEasykashConfigForAdmin(),
    ]);
    return {
      paymob,
      kashier,
      sha7nawy,
      easykash,
      checkoutGatewayIds: (await this.listAvailableCheckoutGateways()).map(gateway => gateway.id),
      webhooks: this.buildAllWebhookUrls(),
    };
  }

  async updatePaymobConfigForAdmin(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ip?: string,
  ) {
    const parsed = paymobSettingsUpdateSchema.parse(rawBody);
    const existing = await this.findPaymobConfigRow();

    const testApiKeyEnc = this.resolvePreservedEncryptedField(parsed.testApiKey, existing?.testApiKeyEnc);
    const testHmacSecretEnc = this.resolvePreservedEncryptedField(
      parsed.testHmacSecret,
      existing?.testHmacSecretEnc,
    );
    const testSecretKeyEnc = this.resolvePreservedEncryptedField(
      parsed.testSecretKey,
      existing?.testSecretKeyEnc,
    );
    const liveApiKeyEnc = this.resolvePreservedEncryptedField(parsed.liveApiKey, existing?.liveApiKeyEnc);
    const liveHmacSecretEnc = this.resolvePreservedEncryptedField(
      parsed.liveHmacSecret,
      existing?.liveHmacSecretEnc,
    );
    const liveSecretKeyEnc = this.resolvePreservedEncryptedField(
      parsed.liveSecretKey,
      existing?.liveSecretKeyEnc,
    );

    const changedFields: string[] = ['isEnabled', 'mode', 'currency'];
    for (const [k, v] of Object.entries({
      testApiKey: parsed.testApiKey,
      testHmacSecret: parsed.testHmacSecret,
      liveApiKey: parsed.liveApiKey,
      liveHmacSecret: parsed.liveHmacSecret,
    })) {
      if (v && v.trim() && !isMaskedSecretPlaceholder(v)) changedFields.push(k);
    }

    await this.prisma.paymentGatewayConfig.upsert({
      where: { providerKey: PAYMOB_PROVIDER_KEY },
      update: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: parsed.currency || 'EGP',
        testApiKeyEnc,
        testIntegrationId:
          parsed.testIntegrationId !== undefined
            ? parsed.testIntegrationId?.trim() || null
            : existing?.testIntegrationId,
        testWalletIntegrationId:
          parsed.testWalletIntegrationId !== undefined
            ? parsed.testWalletIntegrationId?.trim() || null
            : existing?.testWalletIntegrationId,
        testIframeId:
          parsed.testIframeId !== undefined
            ? parsed.testIframeId?.trim() || null
            : existing?.testIframeId,
        testHmacSecretEnc,
        testPublicKey:
          parsed.testPublicKey !== undefined
            ? parsed.testPublicKey?.trim() || null
            : existing?.testPublicKey,
        testSecretKeyEnc,
        liveApiKeyEnc,
        liveIntegrationId:
          parsed.liveIntegrationId !== undefined
            ? parsed.liveIntegrationId?.trim() || null
            : existing?.liveIntegrationId,
        liveWalletIntegrationId:
          parsed.liveWalletIntegrationId !== undefined
            ? parsed.liveWalletIntegrationId?.trim() || null
            : existing?.liveWalletIntegrationId,
        liveIframeId:
          parsed.liveIframeId !== undefined
            ? parsed.liveIframeId?.trim() || null
            : existing?.liveIframeId,
        liveHmacSecretEnc,
        livePublicKey:
          parsed.livePublicKey !== undefined
            ? parsed.livePublicKey?.trim() || null
            : existing?.livePublicKey,
        liveSecretKeyEnc,
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
      create: {
        providerKey: PAYMOB_PROVIDER_KEY,
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: parsed.currency || 'EGP',
        testApiKeyEnc,
        testIntegrationId: parsed.testIntegrationId?.trim() || null,
        testWalletIntegrationId: parsed.testWalletIntegrationId?.trim() || null,
        testIframeId: parsed.testIframeId?.trim() || null,
        testHmacSecretEnc,
        testPublicKey: parsed.testPublicKey?.trim() || null,
        testSecretKeyEnc,
        liveApiKeyEnc,
        liveIntegrationId: parsed.liveIntegrationId?.trim() || null,
        liveWalletIntegrationId: parsed.liveWalletIntegrationId?.trim() || null,
        liveIframeId: parsed.liveIframeId?.trim() || null,
        liveHmacSecretEnc,
        livePublicKey: parsed.livePublicKey?.trim() || null,
        liveSecretKeyEnc,
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_PAYMOB_CONFIG_UPDATED',
      entityType: 'PaymentGatewayConfig',
      entityId: 'PAYMOB',
      metadata: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: parsed.currency,
        changedFields,
      },
      ipAddress: ip,
    });

    await this.prisma.paymentGatewayConfig
      .deleteMany({ where: { providerKey: 'paymob' } })
      .catch(() => {});

    return this.getPaymobConfigForAdmin();
  }

  async updateKashierConfigForAdmin(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ip?: string,
  ) {
    const parsed = kashierSettingsUpdateSchema.parse(rawBody);
    const existing = await this.prisma.paymentGatewayConfig.findUnique({
      where: { providerKey: 'KASHIER' },
    });

    const testApiKeyEnc = this.resolvePreservedEncryptedField(parsed.testApiKey, existing?.testApiKeyEnc);
    const testSecretKeyEnc = this.resolvePreservedEncryptedField(
      parsed.testSecretKey,
      existing?.testSecretKeyEnc,
    );
    const liveApiKeyEnc = this.resolvePreservedEncryptedField(parsed.liveApiKey, existing?.liveApiKeyEnc);
    const liveSecretKeyEnc = this.resolvePreservedEncryptedField(
      parsed.liveSecretKey,
      existing?.liveSecretKeyEnc,
    );

    const existingPub = (existing?.publicConfig as Record<string, any> | null) || {};
    const nextPublicConfig = {
      ...existingPub,
      allowedMethods: parsed.allowedMethods || existingPub.allowedMethods || 'card,wallet',
    };

    const nextTestMerchantId =
      parsed.testMerchantId !== undefined
        ? parsed.testMerchantId?.trim() || null
        : existing?.testMerchantId;
    const nextLiveMerchantId =
      parsed.liveMerchantId !== undefined
        ? parsed.liveMerchantId?.trim() || null
        : existing?.liveMerchantId;

    await this.prisma.paymentGatewayConfig.upsert({
      where: { providerKey: 'KASHIER' },
      update: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: (parsed.currency || 'EGP').toUpperCase(),
        testMerchantId: nextTestMerchantId,
        liveMerchantId: nextLiveMerchantId,
        testApiKeyEnc,
        testSecretKeyEnc,
        liveApiKeyEnc,
        liveSecretKeyEnc,
        publicConfig: nextPublicConfig,
        // Reset connection verification stamp if credentials or mode changed
        lastVerifyStatus: 'SAVED_UNVERIFIED',
        lastVerifyMessageAr: 'تم حفظ البيانات المشفّرة — اضغط «اختبار الاتصال» للتحقق من الجاهزية.',
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
      create: {
        providerKey: 'KASHIER',
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: (parsed.currency || 'EGP').toUpperCase(),
        testMerchantId: nextTestMerchantId,
        liveMerchantId: nextLiveMerchantId,
        testApiKeyEnc,
        testSecretKeyEnc,
        liveApiKeyEnc,
        liveSecretKeyEnc,
        publicConfig: nextPublicConfig,
        lastVerifyStatus: 'SAVED_UNVERIFIED',
        lastVerifyMessageAr: 'تم حفظ البيانات المشفّرة — اضغط «اختبار الاتصال» للتحقق من الجاهزية.',
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_KASHIER_CONFIG_UPDATED',
      entityType: 'PaymentGatewayConfig',
      entityId: 'KASHIER',
      metadata: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: parsed.currency,
        allowedMethods: nextPublicConfig.allowedMethods,
      },
      ipAddress: ip,
    });

    return this.getKashierConfigForAdmin();
  }

  async updateSha7nawyConfigForAdmin(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ip?: string,
  ) {
    const parsed = sha7nawySettingsUpdateSchema.parse(rawBody);
    const existing = await this.prisma.paymentGatewayConfig.findUnique({
      where: { providerKey: 'SHA7NAWY' },
    });

    const existingPub = (existing?.publicConfig as Record<string, any> | null) || {};
    const existingPublicEnc =
      existing?.liveApiKeyEnc ||
      existing?.testApiKeyEnc ||
      (existing?.livePublicKey || existing?.testPublicKey
        ? encryptSecretAesGcm(
            String(existing.livePublicKey || existing.testPublicKey),
            getCanonicalPaymobEncryptionKey(),
          )
        : null);
    const nextPublicEnc = this.resolvePreservedEncryptedField(parsed.publicKey, existingPublicEnc);

    const nextSecretEnc = this.resolvePreservedEncryptedField(
      parsed.secretKey,
      existing?.liveSecretKeyEnc || existing?.testSecretKeyEnc,
    );

    const nextPublicConfig = {
      ...existingPub,
      appName: (parsed.appName || existingPub.appName || 'BOSLA Academy').trim(),
      methods: parsed.methods || existingPub.methods || ['vf_cash', 'or_cash', 'et_cash'],
    };

    await this.prisma.paymentGatewayConfig.upsert({
      where: { providerKey: 'SHA7NAWY' },
      update: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: (parsed.currency || 'EGP').toUpperCase(),
        liveApiKeyEnc: nextPublicEnc,
        testApiKeyEnc: nextPublicEnc,
        livePublicKey: null,
        testPublicKey: null,
        liveSecretKeyEnc: nextSecretEnc,
        testSecretKeyEnc: nextSecretEnc,
        publicConfig: nextPublicConfig,
        lastVerifyStatus: 'SAVED_UNVERIFIED',
        lastVerifyMessageAr: 'تم حفظ البيانات المشفّرة — اضغط «اختبار الاتصال» للتحقق من الجاهزية.',
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
      create: {
        providerKey: 'SHA7NAWY',
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: (parsed.currency || 'EGP').toUpperCase(),
        liveApiKeyEnc: nextPublicEnc,
        testApiKeyEnc: nextPublicEnc,
        livePublicKey: null,
        testPublicKey: null,
        liveSecretKeyEnc: nextSecretEnc,
        testSecretKeyEnc: nextSecretEnc,
        publicConfig: nextPublicConfig,
        lastVerifyStatus: 'SAVED_UNVERIFIED',
        lastVerifyMessageAr: 'تم حفظ البيانات المشفّرة — اضغط «اختبار الاتصال» للتحقق من الجاهزية.',
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_SHA7NAWY_CONFIG_UPDATED',
      entityType: 'PaymentGatewayConfig',
      entityId: 'SHA7NAWY',
      metadata: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        appName: nextPublicConfig.appName,
        methods: nextPublicConfig.methods,
      },
      ipAddress: ip,
    });

    return this.getSha7nawyConfigForAdmin();
  }

  async updateEasykashConfigForAdmin(
    actor: AuthenticatedContextUser,
    rawBody: unknown,
    ip?: string,
  ) {
    const parsed = easykashSettingsUpdateSchema.parse(rawBody);
    const existing = await this.prisma.paymentGatewayConfig.findUnique({
      where: { providerKey: 'EASYKASH' },
    });

    const existingPub = (existing?.publicConfig as Record<string, any> | null) || {};
    const nextApiKeyEnc = this.resolvePreservedEncryptedField(
      parsed.apiKey,
      existing?.liveApiKeyEnc || existing?.testApiKeyEnc,
    );
    const nextHmacSecretEnc = this.resolvePreservedEncryptedField(
      parsed.hmacSecret,
      existing?.liveHmacSecretEnc ||
        existing?.liveSecretKeyEnc ||
        existing?.testHmacSecretEnc ||
        existing?.testSecretKeyEnc,
    );

    const normalizedOptions = Array.from(
      new Set(
        (parsed.paymentOptions || existingPub.paymentOptions || [...EASYKASH_DEFAULT_PAYMENT_OPTIONS])
          .map((n: unknown) => Number(n))
          .filter((n: number) => Number.isInteger(n) && n >= 1 && n <= 99),
      ),
    );
    const nextPaymentOptions =
      normalizedOptions.length > 0 ? normalizedOptions : [...EASYKASH_DEFAULT_PAYMENT_OPTIONS];

    const nextPublicConfig = {
      ...existingPub,
      configuredByAdmin: true,
      paymentOptions: nextPaymentOptions,
      cashExpiry: parsed.cashExpiry || existingPub.cashExpiry || 3,
    };

    await this.prisma.paymentGatewayConfig.upsert({
      where: { providerKey: 'EASYKASH' },
      update: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: (parsed.currency || 'EGP').toUpperCase(),
        liveApiKeyEnc: nextApiKeyEnc,
        testApiKeyEnc: nextApiKeyEnc,
        liveHmacSecretEnc: nextHmacSecretEnc,
        testHmacSecretEnc: nextHmacSecretEnc,
        liveSecretKeyEnc: nextHmacSecretEnc,
        testSecretKeyEnc: nextHmacSecretEnc,
        publicConfig: nextPublicConfig,
        lastVerifyStatus: 'SAVED_UNVERIFIED',
        lastVerifyMessageAr: 'تم حفظ البيانات المشفّرة — اضغط «اختبار الاتصال» للتحقق من الجاهزية.',
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
      create: {
        providerKey: 'EASYKASH',
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        currency: (parsed.currency || 'EGP').toUpperCase(),
        liveApiKeyEnc: nextApiKeyEnc,
        testApiKeyEnc: nextApiKeyEnc,
        liveHmacSecretEnc: nextHmacSecretEnc,
        testHmacSecretEnc: nextHmacSecretEnc,
        liveSecretKeyEnc: nextHmacSecretEnc,
        testSecretKeyEnc: nextHmacSecretEnc,
        publicConfig: nextPublicConfig,
        lastVerifyStatus: 'SAVED_UNVERIFIED',
        lastVerifyMessageAr: 'تم حفظ البيانات المشفّرة — اضغط «اختبار الاتصال» للتحقق من الجاهزية.',
        updatedById: actor.id,
        updatedByName: actor.fullName,
      },
    });

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_EASYKASH_CONFIG_UPDATED',
      entityType: 'PaymentGatewayConfig',
      entityId: 'EASYKASH',
      metadata: {
        isEnabled: parsed.isEnabled,
        mode: parsed.mode,
        paymentOptions: nextPaymentOptions,
        cashExpiry: nextPublicConfig.cashExpiry,
      },
      ipAddress: ip,
    });

    return this.getEasykashConfigForAdmin();
  }

  async verifyPaymobConfigForAdmin(actor: AuthenticatedContextUser, ip?: string) {
    const current = await this.getPaymobConfigForAdmin();
    const row = await this.findPaymobConfigRow();
    const testHmacPlain =
      this.decryptOrEmpty(row?.testHmacSecretEnc) || process.env.PAYMOB_HMAC_SECRET || '';
    const liveHmacPlain = this.decryptOrEmpty(row?.liveHmacSecretEnc);
    const activeHmac = current.mode === 'LIVE' ? liveHmacPlain : testHmacPlain;

    let hmacSelfTestOk = false;
    if (activeHmac) {
      const sample = { amount_cents: 1000, currency: current.currency, id: 1, success: true };
      const paymob = new PaymobClient(this.prisma);
      const digest = paymob.computeTransactionHmac(sample, activeHmac);
      hmacSelfTestOk = paymob.verifyTransactionHmac(sample, digest, activeHmac);
    }

    const readyForActiveMode = current.readiness.activeModeReady && hmacSelfTestOk;
    const status = readyForActiveMode ? 'READY' : 'INCOMPLETE';
    const messageAr = readyForActiveMode
      ? `تم التحقق بنجاح — بوابة Paymob في وضع (${current.mode === 'LIVE' ? 'الإنتاج الحي Live' : 'الاختبار Test'}) مكتملة البيانات وتوقيع HMAC سليم.`
      : `الإعداد غير مكتمل لوضع (${current.mode}): ${current.readiness.activeMissing.join('، ')}`;

    if (row) {
      await this.prisma.paymentGatewayConfig.update({
        where: { id: row.id },
        data: {
          lastVerifiedAt: new Date(),
          lastVerifyStatus: status,
          lastVerifyMessageAr: messageAr,
        },
      });
    }

    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_PAYMOB_CONFIG_VERIFIED',
      entityType: 'PaymentGatewayConfig',
      entityId: 'PAYMOB',
      metadata: { mode: current.mode, readyForActiveMode },
      ipAddress: ip,
    });

    return {
      providerKey: 'PAYMOB',
      mode: current.mode,
      isEnabled: current.isEnabled,
      readyForActiveMode,
      hmacSelfTestOk,
      status,
      messageAr,
      readiness: current.readiness,
      webhooks: current.webhooks,
    };
  }

  async verifyGatewayForAdmin(
    actor: AuthenticatedContextUser,
    providerKey: ElectronicPaymentGatewayKey,
    ip?: string,
  ) {
    if (providerKey === 'PAYMOB') {
      return this.verifyPaymobConfigForAdmin(actor, ip);
    }

    if (providerKey === 'KASHIER') {
      const client = this.kashier ?? new KashierClient(this.prisma);
      const check = await client.verifyCredentialsNonCharging();
      const row = await this.prisma.paymentGatewayConfig.findUnique({
        where: { providerKey: 'KASHIER' },
      });
      if (row) {
        await this.prisma.paymentGatewayConfig.update({
          where: { id: row.id },
          data: {
            lastVerifiedAt: new Date(),
            lastVerifyStatus: check.status,
            lastVerifyMessageAr: check.messageAr,
          },
        });
      }
      await this.audit.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ADMIN_KASHIER_CONFIG_VERIFIED',
        entityType: 'PaymentGatewayConfig',
        entityId: 'KASHIER',
        metadata: { status: check.status, connectionVerified: check.connectionVerified },
        ipAddress: ip,
      });
      return {
        providerKey: 'KASHIER',
        ...check,
        readyForActiveMode: Boolean(check.connectionVerified),
      };
    }

    if (providerKey === 'EASYKASH') {
      const ek = this.easykash ?? new EasykashClient(this.prisma);
      const check = await ek.verifyCredentialsNonCharging();
      const row = await this.prisma.paymentGatewayConfig.findUnique({
        where: { providerKey: 'EASYKASH' },
      });
      if (row) {
        await this.prisma.paymentGatewayConfig.update({
          where: { id: row.id },
          data: {
            lastVerifiedAt: new Date(),
            lastVerifyStatus: check.status,
            lastVerifyMessageAr: check.messageAr,
          },
        });
      }
      await this.audit.log({
        actorId: actor.id,
        actorRole: actor.role,
        action: 'ADMIN_EASYKASH_CONFIG_VERIFIED',
        entityType: 'PaymentGatewayConfig',
        entityId: 'EASYKASH',
        metadata: { status: check.status, connectionVerified: check.connectionVerified,
          httpStatus: 'httpStatus' in check ? check.httpStatus : null,
          referenceSource: 'referenceSource' in check ? check.referenceSource : null },
        ipAddress: ip,
      });
      return {
        providerKey: 'EASYKASH',
        ...check,
        readyForActiveMode: Boolean(check.connectionVerified),
      };
    }

    const sha = this.sha7nawy ?? new Sha7nawyClient(this.prisma);
    const check = await sha.verifyCredentialsNonCharging();
    const row = await this.prisma.paymentGatewayConfig.findUnique({
      where: { providerKey: 'SHA7NAWY' },
    });
    if (row) {
      await this.prisma.paymentGatewayConfig.update({
        where: { id: row.id },
        data: {
          lastVerifiedAt: new Date(),
          lastVerifyStatus: check.status,
          lastVerifyMessageAr: check.messageAr,
        },
      });
    }
    await this.audit.log({
      actorId: actor.id,
      actorRole: actor.role,
      action: 'ADMIN_SHA7NAWY_CONFIG_VERIFIED',
      entityType: 'PaymentGatewayConfig',
      entityId: 'SHA7NAWY',
      metadata: { status: check.status, connectionVerified: check.connectionVerified },
      ipAddress: ip,
    });
    return {
      providerKey: 'SHA7NAWY',
      ...check,
      readyForActiveMode: Boolean(check.connectionVerified),
    };
  }

  /**
   * Lists enabled AND checkout-ready electronic gateways so checkout UI shows:
   * - 1 active gateway -> automatic direct redirect
   * - >1 active gateways -> clear customer selector
   * - 0 active gateways -> graceful unavailable/manual message
   */
  async listAvailableCheckoutGateways(): Promise<ActiveCheckoutGatewaySummary[]> {
    const [paymobCfg, kashierCfg, shaCfg, easyCfg] = await Promise.all([
      this.getPaymobConfigForAdmin(),
      this.getKashierConfigForAdmin(),
      this.getSha7nawyConfigForAdmin(),
      this.getEasykashConfigForAdmin(),
    ]);

    const active: ActiveCheckoutGatewaySummary[] = [];

    // Paymob is checkout-ready when enabled AND either keys exist OR non-prod sandbox mode
    const isProd = process.env.NODE_ENV === 'production';
    const paymobSandboxFallback = !isProd && (process.env.PAYMOB_MODE || 'sandbox') !== 'live';
    const paymobClient = this.paymob ?? new PaymobClient(this.prisma);
    const paymobCreds = await paymobClient.resolveRuntimeCredentials();
    const paymobReady =
      paymobCreds.isEnabled &&
      (Boolean(
        (paymobCreds.secretKey && paymobCreds.publicKey && paymobCreds.integrationIdCard) ||
          (paymobCreds.apiKey && paymobCreds.integrationIdCard && paymobCreds.iframeId),
      ) ||
        (paymobCreds.isSandboxMode && paymobSandboxFallback));

    // A rejected credential must not be offered until the operator re-verifies it.
    const available = (cfg: { lastVerifyStatus?: string | null; mode: string }) =>
      !['AUTH_FAILED', 'INCOMPLETE', 'UNREACHABLE', 'SERVER_ERROR', 'INQUIRY_FAILED', 'REFERENCE_MISMATCH'].includes(cfg.lastVerifyStatus ?? '') &&
      (!isProd || cfg.mode.toLowerCase() === 'live');
    if (paymobReady && available(paymobCfg)) {
      const methods = [
        {
          code: 'PAYMOB_CARD',
          labelAr: 'بطاقة بنكية إلكترونية (فيزا / ماستركارد / ميزة)',
          labelEn: 'Bank Card (Visa / Mastercard / Meeza)',
        },
      ];
      if (paymobCreds.isSandboxMode || paymobCreds.integrationIdWallet) {
        methods.push({
          code: 'PAYMOB_WALLET',
          labelAr: 'محفظة إلكترونية (Paymob Wallet)',
          labelEn: 'Mobile Wallet (Paymob)',
        });
      }
      active.push({
        id: 'PAYMOB',
        nameAr: 'الدفع بالبطاقة والمحافظ (Paymob)',
        nameEn: 'Cards & Wallets (Paymob)',
        subtitleAr: 'بطاقات بنكية ومحافظ إلكترونية محلية',
        subtitleEn: 'Local debit/credit cards & wallets',
        mode: paymobCfg.mode,
        currency: paymobCfg.currency,
        methods,
        defaultCartPaymentMethod: 'PAYMOB_CARD',
      });
    }

    if (kashierCfg.isEnabled && kashierCfg.readiness.activeModeReady && available(kashierCfg)) {
      const kashierMethodsList = String(kashierCfg.allowedMethods || 'card,wallet')
        .split(',')
        .map((m) => m.trim().toLowerCase())
        .filter(Boolean);
      active.push({
        id: 'KASHIER',
        nameAr: 'الدفع عبر Kashier (بطاقة / محفظة)',
        nameEn: 'Kashier Online Checkout',
        subtitleAr: 'دفع إلكتروني سريع بالبطاقة البنكية أو المحفظة',
        subtitleEn: 'Fast card or e-wallet checkout via Kashier',
        mode: kashierCfg.mode,
        currency: kashierCfg.currency,
        methods: kashierMethodsList.map((m) => ({
          code: m === 'wallet' ? 'KASHIER_WALLET' : 'KASHIER_CARD',
          labelAr: m === 'wallet' ? 'محفظة إلكترونية' : 'بطاقة بنكية',
          labelEn: m === 'wallet' ? 'Mobile Wallet' : 'Bank Card',
        })),
        defaultCartPaymentMethod: 'KASHIER',
      });
    }

    if (shaCfg.isEnabled && shaCfg.readiness.activeModeReady && available(shaCfg)) {
      const methodLabelMap: Record<string, { ar: string; en: string }> = {
        vf_cash: { ar: 'فودافون كاش', en: 'Vodafone Cash' },
        or_cash: { ar: 'أورانج كاش', en: 'Orange Cash' },
        et_cash: { ar: 'اتصالات كاش', en: 'Etisalat Cash' },
      };
      active.push({
        id: 'SHA7NAWY',
        nameAr: 'شحناوي — محافظ مصر (فودافون / أورانج / اتصالات كاش)',
        nameEn: 'Sha7nawy — Egyptian E-Wallets',
        subtitleAr: 'ادفع مباشرة عبر رابط شحناوي للمحافظ الإلكترونية',
        subtitleEn: 'Pay via Vodafone, Orange, or Etisalat Cash link',
        mode: shaCfg.mode,
        currency: shaCfg.currency,
        methods: shaCfg.methods.map((m) => ({
          code: `SHA7NAWY_${m.toUpperCase()}`,
          labelAr: methodLabelMap[m]?.ar || m,
          labelEn: methodLabelMap[m]?.en || m,
        })),
        defaultCartPaymentMethod: 'SHA7NAWY',
      });
    }

    if (easyCfg.isEnabled && easyCfg.readiness.activeModeReady && available(easyCfg)) {
      active.push({
        id: 'EASYKASH',
        nameAr: 'EasyKash (إيزي كاش) — بطاقة / محافظ / فوري / أمان',
        nameEn: 'EasyKash — Cards, Wallets & Cash Collection',
        subtitleAr: 'دفع إلكتروني أو كود فوري/أمان عبر بوابة EasyKash الرسمية',
        subtitleEn: 'Pay by Card, Meeza, Mobile Wallet, or Fawry/Aman via EasyKash',
        mode: easyCfg.mode,
        currency: easyCfg.currency,
        methods: [
          {
            code: 'EASYKASH_DIRECT',
            labelAr: 'دفع إلكتروني متعدد الوسائل (EasyKash DirectPay)',
            labelEn: 'Multi-Method Hosted Checkout (EasyKash)',
          },
        ],
        defaultCartPaymentMethod: 'EASYKASH',
      });
    }

    return active;
  }

  /**
   * Resolves which electronic gateway should execute a checkout request,
   * rejecting explicitly disabled or unconfigured gateways while auto-selecting when 1 is active.
   */
  async resolveCheckoutGateway(
    requestedGateway?: ElectronicPaymentGatewayKey | null,
  ): Promise<ActiveCheckoutGatewaySummary> {
    const active = await this.listAvailableCheckoutGateways();
    if (requestedGateway) {
      if (!ELECTRONIC_PAYMENT_GATEWAYS.includes(requestedGateway)) {
        throw new Error('بوابة الدفع المطلوبة غير مدعومة');
      }
      const match = active.find((g) => g.id === requestedGateway);
      if (!match) {
        throw new Error('بوابة الدفع المحددة معطلة أو غير مكتملة الإعدادات حالياً');
      }
      return match;
    }

    if (active.length === 0) {
      throw new Error('لا توجد بوابة دفع إلكتروني مفعّلة وجاهزة حالياً. يرجى التواصل مع الإدارة أو استخدام التحويل البنكي.');
    }

    // Backwards compatibility if multiple gateways enabled and caller omitted `gateway`: prefer PAYMOB if active, else first active
    return active.find((g) => g.id === 'PAYMOB') ?? active[0];
  }
}
