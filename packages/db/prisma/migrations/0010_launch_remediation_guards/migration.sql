-- Launch Audit Remediation: Prevent cascade deletion of direct purchase financial entitlements
ALTER TABLE "DirectPurchase" DROP CONSTRAINT IF EXISTS "DirectPurchase_courseId_fkey";
ALTER TABLE "DirectPurchase"
  ADD CONSTRAINT "DirectPurchase_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DirectPurchase" DROP CONSTRAINT IF EXISTS "DirectPurchase_learningPathId_fkey";
ALTER TABLE "DirectPurchase"
  ADD CONSTRAINT "DirectPurchase_learningPathId_fkey"
  FOREIGN KEY ("learningPathId") REFERENCES "LearningPath"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DirectPurchase" DROP CONSTRAINT IF EXISTS "DirectPurchase_diplomaId_fkey";
ALTER TABLE "DirectPurchase"
  ADD CONSTRAINT "DirectPurchase_diplomaId_fkey"
  FOREIGN KEY ("diplomaId") REFERENCES "Diploma"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
