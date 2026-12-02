-- Additive migration: WhatsApp OTP verification (ArabyBot) & User phoneVerifiedAt
ALTER TYPE "PasswordResetMethod" ADD VALUE IF NOT EXISTS 'WHATSAPP_OTP';

ALTER TABLE "User"
  ADD COLUMN IF NOT EXISTS "phoneVerifiedAt" TIMESTAMP(3);

CREATE TYPE "OtpProviderType" AS ENUM ('ARABYBOT_WHATSAPP');

CREATE TYPE "OtpVerificationPurpose" AS ENUM (
  'REGISTRATION',
  'ADD_PHONE',
  'CHANGE_PHONE',
  'PASSWORD_RECOVERY',
  'PASSWORDLESS_LOGIN',
  'GOOGLE_PHONE_LINK',
  'ADMIN_TEST'
);

CREATE TYPE "OtpRequestStatus" AS ENUM (
  'PENDING',
  'VERIFIED',
  'CONSUMED',
  'EXPIRED',
  'FAILED',
  'LOCKED',
  'CANCELLED'
);

CREATE TYPE "OtpProviderEventAction" AS ENUM (
  'PING',
  'SEND',
  'VERIFY',
  'RESEND',
  'STATUS'
);

CREATE TABLE "PendingRegistrationSession" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phoneE164" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "termsAcceptedAt" TIMESTAMP(3) NOT NULL,
    "privacyAcceptedAt" TIMESTAMP(3) NOT NULL,
    "activeChallengeId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PendingRegistrationSession_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PendingRegistrationSession_tokenHash_key" ON "PendingRegistrationSession"("tokenHash");
CREATE INDEX "PendingRegistrationSession_phoneE164_expiresAt_idx" ON "PendingRegistrationSession"("phoneE164", "expiresAt");
CREATE INDEX "PendingRegistrationSession_expiresAt_idx" ON "PendingRegistrationSession"("expiresAt");

CREATE TABLE "OtpVerificationChallenge" (
    "id" TEXT NOT NULL,
    "provider" "OtpProviderType" NOT NULL DEFAULT 'ARABYBOT_WHATSAPP',
    "providerRequestId" TEXT,
    "challengeTokenHash" TEXT NOT NULL,
    "purpose" "OtpVerificationPurpose" NOT NULL,
    "status" "OtpRequestStatus" NOT NULL DEFAULT 'PENDING',
    "userId" TEXT,
    "sessionId" TEXT,
    "registrationSessionId" TEXT,
    "phoneE164" TEXT NOT NULL,
    "maskedPhone" TEXT NOT NULL,
    "lang" TEXT NOT NULL DEFAULT 'ar',
    "codeLength" INTEGER NOT NULL DEFAULT 6,
    "expirySeconds" INTEGER NOT NULL DEFAULT 300,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastResendAt" TIMESTAMP(3),
    "nextResendAt" TIMESTAMP(3),
    "verifiedAt" TIMESTAMP(3),
    "consumedAt" TIMESTAMP(3),
    "verifyAttempts" INTEGER NOT NULL DEFAULT 0,
    "maxVerifyAttempts" INTEGER NOT NULL DEFAULT 5,
    "resendCount" INTEGER NOT NULL DEFAULT 0,
    "maxResendAttempts" INTEGER NOT NULL DEFAULT 3,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "lastErrorCode" TEXT,
    "lastErrorMessageAr" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OtpVerificationChallenge_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OtpVerificationChallenge_providerRequestId_key" ON "OtpVerificationChallenge"("providerRequestId");
CREATE UNIQUE INDEX "OtpVerificationChallenge_challengeTokenHash_key" ON "OtpVerificationChallenge"("challengeTokenHash");
CREATE INDEX "OtpVerificationChallenge_phoneE164_purpose_createdAt_idx" ON "OtpVerificationChallenge"("phoneE164", "purpose", "createdAt");
CREATE INDEX "OtpVerificationChallenge_userId_purpose_status_idx" ON "OtpVerificationChallenge"("userId", "purpose", "status");
CREATE INDEX "OtpVerificationChallenge_ipAddress_createdAt_idx" ON "OtpVerificationChallenge"("ipAddress", "createdAt");
CREATE INDEX "OtpVerificationChallenge_status_createdAt_idx" ON "OtpVerificationChallenge"("status", "createdAt");

ALTER TABLE "OtpVerificationChallenge"
  ADD CONSTRAINT "OtpVerificationChallenge_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "OtpVerificationChallenge"
  ADD CONSTRAINT "OtpVerificationChallenge_registrationSessionId_fkey"
  FOREIGN KEY ("registrationSessionId") REFERENCES "PendingRegistrationSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "OtpProviderEventLog" (
    "id" TEXT NOT NULL,
    "provider" "OtpProviderType" NOT NULL DEFAULT 'ARABYBOT_WHATSAPP',
    "action" "OtpProviderEventAction" NOT NULL,
    "purpose" "OtpVerificationPurpose",
    "challengeId" TEXT,
    "providerRequestId" TEXT,
    "actorUserId" TEXT,
    "maskedPhone" TEXT,
    "success" BOOLEAN NOT NULL,
    "httpStatus" INTEGER,
    "errorCode" TEXT,
    "errorMessageAr" TEXT,
    "errorMessageEn" TEXT,
    "latencyMs" INTEGER,
    "billableUnits" INTEGER NOT NULL DEFAULT 0,
    "responseSnapshot" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OtpProviderEventLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "OtpProviderEventLog_provider_createdAt_idx" ON "OtpProviderEventLog"("provider", "createdAt");
CREATE INDEX "OtpProviderEventLog_action_createdAt_idx" ON "OtpProviderEventLog"("action", "createdAt");
CREATE INDEX "OtpProviderEventLog_success_createdAt_idx" ON "OtpProviderEventLog"("success", "createdAt");

ALTER TABLE "OtpProviderEventLog"
  ADD CONSTRAINT "OtpProviderEventLog_challengeId_fkey"
  FOREIGN KEY ("challengeId") REFERENCES "OtpVerificationChallenge"("id") ON DELETE SET NULL ON UPDATE CASCADE;
