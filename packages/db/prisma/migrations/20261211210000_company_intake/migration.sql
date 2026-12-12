ALTER TABLE "LeadSubmission" ADD COLUMN "businessRequestKind" TEXT;
ALTER TABLE "LeadSubmission" ADD COLUMN "businessAccountOwnerId" TEXT;
CREATE UNIQUE INDEX "LeadSubmission_businessAccountOwnerId_key"
  ON "LeadSubmission"("businessAccountOwnerId");
CREATE INDEX "LeadSubmission_businessRequestKind_createdAt_idx"
  ON "LeadSubmission"("businessRequestKind", "createdAt");
ALTER TABLE "LeadSubmission" ADD CONSTRAINT "LeadSubmission_businessAccountOwnerId_fkey"
  FOREIGN KEY ("businessAccountOwnerId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
UPDATE "LeadSubmission" SET "businessRequestKind" = 'CONSULTATION'
  WHERE "type" = 'CORPORATE_B2B' AND "interest" = 'استشارة' AND "need" = 'استشارة';
