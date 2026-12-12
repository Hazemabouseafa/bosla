DROP INDEX "InstructorFinancialAccount_instructorId_key";
CREATE UNIQUE INDEX "InstructorFinancialAccount_instructorId_currency_key" ON "InstructorFinancialAccount"("instructorId", "currency");
ALTER TABLE "InstructorStatementEntry" ADD COLUMN "orderItemId" TEXT, ADD COLUMN "earningKey" TEXT;
CREATE UNIQUE INDEX "InstructorStatementEntry_earningKey_key" ON "InstructorStatementEntry"("earningKey");
CREATE INDEX "InstructorStatementEntry_orderItemId_idx" ON "InstructorStatementEntry"("orderItemId");
ALTER TABLE "InstructorStatementEntry" ADD CONSTRAINT "InstructorStatementEntry_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "order_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

