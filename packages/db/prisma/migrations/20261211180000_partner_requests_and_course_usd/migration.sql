ALTER TABLE "Course" ADD COLUMN "internationalPriceCents" INTEGER;
ALTER TABLE "Course" ADD CONSTRAINT "Course_internationalPriceCents_nonnegative" CHECK ("internationalPriceCents" >= 0);
ALTER TYPE "NotificationType" ADD VALUE 'B2B_REQUEST_RECEIVED';
UPDATE "User" SET "status" = 'ACTIVE'
WHERE "status" = 'ENROLLMENT_PENDING' AND "phoneVerifiedAt" IS NOT NULL;
ALTER TYPE "PaymentChannel" ADD VALUE 'GEIDEA';
ALTER TYPE "PaymentChannel" ADD VALUE 'EASYKASH';
