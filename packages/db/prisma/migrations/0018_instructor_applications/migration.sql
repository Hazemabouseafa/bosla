-- 0018_instructor_applications
-- Adds InstructorApplication, InstructorApplicationDecision, enum InstructorApplicationStatus,
-- and NotificationType values for instructor onboarding applications and Super Admin review.

DO $$
BEGIN
  CREATE TYPE "InstructorApplicationStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'INSTRUCTOR_APPLICATION_RECEIVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'INSTRUCTOR_APPLICATION_APPROVED';
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'INSTRUCTOR_APPLICATION_REJECTED';

CREATE TABLE IF NOT EXISTS "InstructorApplication" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "professionalBio" TEXT NOT NULL,
  "academicQualifications" TEXT NOT NULL,
  "trainingExperience" TEXT NOT NULL,
  "fieldExperience" TEXT NOT NULL,
  "status" "InstructorApplicationStatus" NOT NULL DEFAULT 'PENDING',
  "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "rejectionReason" TEXT,
  "reviewedById" TEXT,
  "reviewedAt" TIMESTAMP(3),
  "revisionCount" INTEGER NOT NULL DEFAULT 1,
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "InstructorApplication_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "InstructorApplicationDecision" (
  "id" TEXT NOT NULL,
  "applicationId" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "actorId" TEXT,
  "reason" TEXT,
  "snapshotJson" JSONB,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "InstructorApplicationDecision_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "InstructorApplication_userId_createdAt_idx"
  ON "InstructorApplication"("userId", "createdAt");

CREATE INDEX IF NOT EXISTS "InstructorApplication_status_submittedAt_idx"
  ON "InstructorApplication"("status", "submittedAt");

CREATE UNIQUE INDEX IF NOT EXISTS "InstructorApplication_userId_pending_unique_idx"
  ON "InstructorApplication"("userId")
  WHERE "status" = 'PENDING';

CREATE INDEX IF NOT EXISTS "InstructorApplicationDecision_applicationId_createdAt_idx"
  ON "InstructorApplicationDecision"("applicationId", "createdAt");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InstructorApplication_userId_fkey'
  ) THEN
    ALTER TABLE "InstructorApplication"
      ADD CONSTRAINT "InstructorApplication_userId_fkey"
      FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InstructorApplication_reviewedById_fkey'
  ) THEN
    ALTER TABLE "InstructorApplication"
      ADD CONSTRAINT "InstructorApplication_reviewedById_fkey"
      FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InstructorApplicationDecision_applicationId_fkey'
  ) THEN
    ALTER TABLE "InstructorApplicationDecision"
      ADD CONSTRAINT "InstructorApplicationDecision_applicationId_fkey"
      FOREIGN KEY ("applicationId") REFERENCES "InstructorApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'InstructorApplicationDecision_actorId_fkey'
  ) THEN
    ALTER TABLE "InstructorApplicationDecision"
      ADD CONSTRAINT "InstructorApplicationDecision_actorId_fkey"
      FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
