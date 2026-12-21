-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN "debtId" TEXT;

-- CreateIndex
CREATE INDEX "Transaction_debtId_idx" ON "Transaction"("debtId");
