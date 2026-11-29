-- 0014_careers_applications_and_cv_storage
-- Additive safe migration for Vacancies & Job Applications System:
-- 1. NotificationType extension for internal career application alerts
-- 2. Work mode, employment type, and application status enums
-- 3. Bilingual independent publishing + operational close/archive + salary + deadline fields on CareerOpportunity
-- 4. Private JobApplication, JobApplicationNote, and JobApplicationStatusLog tables (Restrict delete when applications exist)

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'CAREER_APPLICATION_RECEIVED';

DO $$ BEGIN
  CREATE TYPE "CareerWorkMode" AS ENUM ('ONSITE', 'REMOTE', 'HYBRID');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "CareerEmploymentType" AS ENUM ('FULL_TIME', 'PART_TIME', 'CONTRACT', 'FREELANCE', 'INTERNSHIP');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "JobApplicationStatus" AS ENUM ('NEW', 'IN_REVIEW', 'SHORTLISTED', 'INTERVIEW', 'ACCEPTED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "slug" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "workMode" "CareerWorkMode" NOT NULL DEFAULT 'ONSITE';
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "employmentTypeCode" "CareerEmploymentType" NOT NULL DEFAULT 'FULL_TIME';
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "responsibilitiesAr" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "responsibilitiesEn" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "requirementsAr" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "requirementsEn" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "experienceRequiredAr" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "experienceRequiredEn" TEXT;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "salaryMin" INTEGER;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "salaryMax" INTEGER;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "salaryCurrency" TEXT NOT NULL DEFAULT 'EGP';
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "salaryVisible" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "applicationDeadline" TIMESTAMP(3);
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "headcount" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "arPublished" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "enPublished" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "isClosed" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "closedAt" TIMESTAMP(3);
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "isArchived" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CareerOpportunity" ADD COLUMN IF NOT EXISTS "archivedAt" TIMESTAMP(3);

-- Backfill safe slug & legacy AR publish flag for any existing rows
UPDATE "CareerOpportunity"
SET
  "slug" = COALESCE("slug", 'job-' || LOWER("id")),
  "arPublished" = COALESCE("isPublished", false)
WHERE "slug" IS NULL;

ALTER TABLE "CareerOpportunity" ALTER COLUMN "slug" SET NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "CareerOpportunity_slug_key"
  ON "CareerOpportunity"("slug");
CREATE INDEX IF NOT EXISTS "CareerOpportunity_isArchived_isClosed_arPublished_enPublished_sortOrder_idx"
  ON "CareerOpportunity"("isArchived", "isClosed", "arPublished", "enPublished", "sortOrder");

CREATE TABLE IF NOT EXISTS "JobApplication" (
  "id" TEXT NOT NULL,
  "referenceCode" TEXT NOT NULL,
  "jobId" TEXT NOT NULL,
  "applicantName" TEXT NOT NULL,
  "applicantEmail" TEXT NOT NULL,
  "emailNormalized" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "portfolioUrl" TEXT,
  "coverMessage" TEXT,
  "submissionLocale" TEXT NOT NULL DEFAULT 'ar',
  "privacyConsentAccepted" BOOLEAN NOT NULL DEFAULT true,
  "privacyConsentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "idempotencyKey" TEXT,
  "status" "JobApplicationStatus" NOT NULL DEFAULT 'NEW',
  "cvStorageKey" TEXT NOT NULL,
  "cvOriginalName" TEXT NOT NULL,
  "cvMimeType" TEXT NOT NULL,
  "cvSizeBytes" INTEGER NOT NULL,
  "cvSha256" TEXT NOT NULL,
  "statusUpdatedAt" TIMESTAMP(3),
  "statusUpdatedById" TEXT,
  "statusUpdatedByName" TEXT,
  "confirmationEmailSentAt" TIMESTAMP(3),
  "adminEmailSentAt" TIMESTAMP(3),
  "submittedIp" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JobApplication_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "JobApplication_referenceCode_key"
  ON "JobApplication"("referenceCode");
CREATE UNIQUE INDEX IF NOT EXISTS "JobApplication_jobId_emailNormalized_key"
  ON "JobApplication"("jobId", "emailNormalized");
CREATE UNIQUE INDEX IF NOT EXISTS "JobApplication_jobId_idempotencyKey_key"
  ON "JobApplication"("jobId", "idempotencyKey");
CREATE INDEX IF NOT EXISTS "JobApplication_jobId_status_createdAt_idx"
  ON "JobApplication"("jobId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "JobApplication_status_createdAt_idx"
  ON "JobApplication"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "JobApplication_createdAt_idx"
  ON "JobApplication"("createdAt");

DO $$ BEGIN
  ALTER TABLE "JobApplication"
    ADD CONSTRAINT "JobApplication_jobId_fkey"
    FOREIGN KEY ("jobId") REFERENCES "CareerOpportunity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "JobApplicationNote" (
  "id" TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "authorId" TEXT NOT NULL,
  "authorName" TEXT NOT NULL,
  "noteText" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JobApplicationNote_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "JobApplicationNote_applicationId_createdAt_idx"
  ON "JobApplicationNote"("applicationId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "JobApplicationNote"
    ADD CONSTRAINT "JobApplicationNote_applicationId_fkey"
    FOREIGN KEY ("applicationId") REFERENCES "JobApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "JobApplicationStatusLog" (
  "id" TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "fromStatus" "JobApplicationStatus",
  "toStatus" "JobApplicationStatus" NOT NULL,
  "actorId" TEXT NOT NULL,
  "actorName" TEXT NOT NULL,
  "noteText" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JobApplicationStatusLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "JobApplicationStatusLog_applicationId_createdAt_idx"
  ON "JobApplicationStatusLog"("applicationId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "JobApplicationStatusLog"
    ADD CONSTRAINT "JobApplicationStatusLog_applicationId_fkey"
    FOREIGN KEY ("applicationId") REFERENCES "JobApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
