-- 0017_multi_gateway_payments
-- Extends PaymentChannel enum, PaymentGatewayConfig, PaymentTransaction, and payments (OrderPayment)
-- for multi-gateway orchestration (Paymob, Kashier v3, Sha7nawy Payment Link v2),
-- and refreshes legacy unversioned hero door asset defaults in SiteLayoutRevision without overwriting custom URLs.

ALTER TYPE "PaymentChannel" ADD VALUE IF NOT EXISTS 'KASHIER';
ALTER TYPE "PaymentChannel" ADD VALUE IF NOT EXISTS 'SHA7NAWY';

ALTER TABLE "PaymentGatewayConfig"
  ADD COLUMN IF NOT EXISTS "testMerchantId" TEXT,
  ADD COLUMN IF NOT EXISTS "liveMerchantId" TEXT,
  ADD COLUMN IF NOT EXISTS "publicConfig" JSONB,
  ADD COLUMN IF NOT EXISTS "encryptedMeta" JSONB;

ALTER TABLE "PaymentTransaction"
  ADD COLUMN IF NOT EXISTS "providerMode" TEXT,
  ADD COLUMN IF NOT EXISTS "providerSessionId" TEXT,
  ADD COLUMN IF NOT EXISTS "providerOrderId" TEXT,
  ADD COLUMN IF NOT EXISTS "providerTransactionId" TEXT,
  ADD COLUMN IF NOT EXISTS "providerPaymentMethod" TEXT,
  ADD COLUMN IF NOT EXISTS "checkoutUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "merchantAccountRef" TEXT,
  ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "duplicatePaymentDetected" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "duplicateReviewNotesAr" TEXT;

CREATE INDEX IF NOT EXISTS "PaymentTransaction_provider_providerSessionId_idx"
  ON "PaymentTransaction"("provider", "providerSessionId");
CREATE INDEX IF NOT EXISTS "PaymentTransaction_provider_providerTransactionId_idx"
  ON "PaymentTransaction"("provider", "providerTransactionId");

ALTER TABLE "payments"
  ADD COLUMN IF NOT EXISTS "provider" TEXT,
  ADD COLUMN IF NOT EXISTS "providerMode" TEXT,
  ADD COLUMN IF NOT EXISTS "providerSessionId" TEXT,
  ADD COLUMN IF NOT EXISTS "providerReference" TEXT,
  ADD COLUMN IF NOT EXISTS "providerChannel" TEXT,
  ADD COLUMN IF NOT EXISTS "checkoutUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "merchantAccountRef" TEXT,
  ADD COLUMN IF NOT EXISTS "rawCallbackPayload" JSONB,
  ADD COLUMN IF NOT EXISTS "verifiedSignature" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "duplicatePaymentFlagged" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "duplicateReviewNoteAr" TEXT;

CREATE INDEX IF NOT EXISTS "payments_provider_providerSessionId_idx"
  ON "payments"("provider", "providerSessionId");
CREATE INDEX IF NOT EXISTS "payments_provider_providerReference_idx"
  ON "payments"("provider", "providerReference");

-- Seed disabled-by-default placeholders for KASHIER and SHA7NAWY while keeping existing PAYMOB untouched
INSERT INTO "PaymentGatewayConfig" ("id", "providerKey", "isEnabled", "mode", "currency", "publicConfig")
VALUES
  ('gw_kashier_default', 'KASHIER', false, 'TEST', 'EGP', '{"allowedMethods":"card,wallet"}'::jsonb),
  ('gw_sha7nawy_default', 'SHA7NAWY', false, 'LIVE', 'EGP', '{"appName":"BOSLA Academy","methods":["vf_cash","or_cash","et_cash"]}'::jsonb)
ON CONFLICT ("providerKey") DO NOTHING;

-- Cache-bust unmodified legacy hero video/poster references in published & draft SiteLayoutRevision records
UPDATE "SiteLayoutRevision"
SET "config" = jsonb_set(
  "config",
  '{hero}',
  COALESCE("config"->'hero', '{}'::jsonb) ||
  jsonb_strip_nulls(jsonb_build_object(
    'heroVideoDesktopUrl',
      CASE WHEN COALESCE("config"->'hero'->>'heroVideoDesktopUrl', '') IN ('', '/videos/bosla-door-hero-desktop.mp4', '/videos/bosla-hero-desktop.mp4')
        THEN '/videos/bosla-door-hero-desktop.mp4?v=20261202' ELSE NULL END,
    'heroVideoMobileUrl',
      CASE WHEN COALESCE("config"->'hero'->>'heroVideoMobileUrl', '') IN ('', '/videos/bosla-door-hero-mobile.mp4', '/videos/bosla-hero-mobile.mp4')
        THEN '/videos/bosla-door-hero-mobile.mp4?v=20261202' ELSE NULL END,
    'heroImage1Url',
      CASE WHEN COALESCE("config"->'hero'->>'heroImage1Url', '') IN ('', '/images/homepage/bosla-door-poster-desktop.webp', '/images/homepage/bosla-hero-poster-desktop.webp', '/images/homepage/bosla-light-hero-studio.webp', '/images/homepage-threshold/hero-scene1-desktop.webp')
        THEN '/images/homepage/bosla-door-poster-desktop.webp?v=20261202' ELSE NULL END,
    'heroImage2Url',
      CASE WHEN COALESCE("config"->'hero'->>'heroImage2Url', '') IN ('', '/images/homepage/bosla-door-poster-mobile.webp', '/images/homepage/bosla-hero-poster-mobile.webp', '/images/homepage/bosla-light-hero-studio.webp', '/images/homepage-threshold/hero-scene1-mobile.webp')
        THEN '/images/homepage/bosla-door-poster-mobile.webp?v=20261202' ELSE NULL END,
    'backgroundDesktopUrl',
      CASE WHEN COALESCE("config"->'hero'->>'backgroundDesktopUrl', '') IN ('', '/images/homepage/bosla-door-poster-desktop.webp', '/images/homepage/bosla-hero-poster-desktop.webp', '/images/homepage/bosla-light-hero-studio.webp', '/images/homepage-threshold/hero-scene1-desktop.webp')
        THEN '/images/homepage/bosla-door-poster-desktop.webp?v=20261202' ELSE NULL END,
    'backgroundMobileUrl',
      CASE WHEN COALESCE("config"->'hero'->>'backgroundMobileUrl', '') IN ('', '/images/homepage/bosla-door-poster-mobile.webp', '/images/homepage/bosla-hero-poster-mobile.webp', '/images/homepage/bosla-light-hero-studio.webp', '/images/homepage-threshold/hero-scene1-mobile.webp')
        THEN '/images/homepage/bosla-door-poster-mobile.webp?v=20261202' ELSE NULL END
  )),
  true
)
WHERE "pageKey" = 'home' AND "config" ? 'hero';
