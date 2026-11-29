-- Unify legacy lowercase 'paymob' PaymentGatewayConfig rows into canonical 'PAYMOB'

INSERT INTO "PaymentGatewayConfig" (
  "id",
  "providerKey",
  "isEnabled",
  "mode",
  "currency",
  "testApiKeyEnc",
  "testIntegrationId",
  "testWalletIntegrationId",
  "testIframeId",
  "testHmacSecretEnc",
  "testPublicKey",
  "testSecretKeyEnc",
  "liveApiKeyEnc",
  "liveIntegrationId",
  "liveWalletIntegrationId",
  "liveIframeId",
  "liveHmacSecretEnc",
  "livePublicKey",
  "liveSecretKeyEnc",
  "updatedById",
  "updatedByName",
  "createdAt",
  "updatedAt"
)
SELECT
  "id",
  'PAYMOB',
  "isEnabled",
  "mode",
  "currency",
  "testApiKeyEnc",
  "testIntegrationId",
  "testWalletIntegrationId",
  "testIframeId",
  "testHmacSecretEnc",
  "testPublicKey",
  "testSecretKeyEnc",
  "liveApiKeyEnc",
  "liveIntegrationId",
  "liveWalletIntegrationId",
  "liveIframeId",
  "liveHmacSecretEnc",
  "livePublicKey",
  "liveSecretKeyEnc",
  "updatedById",
  "updatedByName",
  "createdAt",
  "updatedAt"
FROM "PaymentGatewayConfig"
WHERE "providerKey" = 'paymob'
  AND NOT EXISTS (
    SELECT 1 FROM "PaymentGatewayConfig" WHERE "providerKey" = 'PAYMOB'
  );

-- Backfill any empty fields in canonical 'PAYMOB' row from legacy 'paymob' row if both existed
UPDATE "PaymentGatewayConfig" AS target
SET
  "testApiKeyEnc" = COALESCE(target."testApiKeyEnc", legacy."testApiKeyEnc"),
  "testIntegrationId" = COALESCE(target."testIntegrationId", legacy."testIntegrationId"),
  "testWalletIntegrationId" = COALESCE(target."testWalletIntegrationId", legacy."testWalletIntegrationId"),
  "testIframeId" = COALESCE(target."testIframeId", legacy."testIframeId"),
  "testHmacSecretEnc" = COALESCE(target."testHmacSecretEnc", legacy."testHmacSecretEnc"),
  "testPublicKey" = COALESCE(target."testPublicKey", legacy."testPublicKey"),
  "testSecretKeyEnc" = COALESCE(target."testSecretKeyEnc", legacy."testSecretKeyEnc"),
  "liveApiKeyEnc" = COALESCE(target."liveApiKeyEnc", legacy."liveApiKeyEnc"),
  "liveIntegrationId" = COALESCE(target."liveIntegrationId", legacy."liveIntegrationId"),
  "liveWalletIntegrationId" = COALESCE(target."liveWalletIntegrationId", legacy."liveWalletIntegrationId"),
  "liveIframeId" = COALESCE(target."liveIframeId", legacy."liveIframeId"),
  "liveHmacSecretEnc" = COALESCE(target."liveHmacSecretEnc", legacy."liveHmacSecretEnc"),
  "livePublicKey" = COALESCE(target."livePublicKey", legacy."livePublicKey"),
  "liveSecretKeyEnc" = COALESCE(target."liveSecretKeyEnc", legacy."liveSecretKeyEnc")
FROM "PaymentGatewayConfig" AS legacy
WHERE target."providerKey" = 'PAYMOB'
  AND legacy."providerKey" = 'paymob';

DELETE FROM "PaymentGatewayConfig" WHERE "providerKey" = 'paymob';
