-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Plan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "txType" TEXT NOT NULL DEFAULT 'expense',
    "title" TEXT NOT NULL,
    "titleAr" TEXT,
    "accountId" TEXT NOT NULL,
    "areaId" TEXT,
    "categoryId" TEXT,
    "payee" TEXT,
    "note" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'JOD',
    "amount" INTEGER NOT NULL,
    "amountMode" TEXT NOT NULL DEFAULT 'fixed',
    "freq" TEXT NOT NULL DEFAULT 'monthly',
    "interval" INTEGER NOT NULL DEFAULT 1,
    "byMonthDays" TEXT,
    "byWeekdays" TEXT,
    "endOfMonthPolicy" TEXT NOT NULL DEFAULT 'clamp',
    "startDate" TEXT NOT NULL,
    "endDate" TEXT,
    "count" INTEGER,
    "totalAmount" INTEGER,
    "downPayment" INTEGER,
    "feeAmount" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'active',
    "isSubscription" BOOLEAN NOT NULL DEFAULT false,
    "seriesId" TEXT NOT NULL,
    "parentPlanId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Plan_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "Plan_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Plan_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Plan_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Plan_parentPlanId_fkey" FOREIGN KEY ("parentPlanId") REFERENCES "Plan" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Plan" ("accountId", "amount", "amountMode", "areaId", "byMonthDays", "byWeekdays", "categoryId", "count", "createdAt", "currency", "downPayment", "endDate", "endOfMonthPolicy", "feeAmount", "freq", "id", "interval", "kind", "note", "parentPlanId", "payee", "seriesId", "startDate", "status", "title", "titleAr", "totalAmount", "txType", "updatedAt", "workspaceId") SELECT "accountId", "amount", "amountMode", "areaId", "byMonthDays", "byWeekdays", "categoryId", "count", "createdAt", "currency", "downPayment", "endDate", "endOfMonthPolicy", "feeAmount", "freq", "id", "interval", "kind", "note", "parentPlanId", "payee", "seriesId", "startDate", "status", "title", "titleAr", "totalAmount", "txType", "updatedAt", "workspaceId" FROM "Plan";
DROP TABLE "Plan";
ALTER TABLE "new_Plan" RENAME TO "Plan";
CREATE INDEX "Plan_workspaceId_kind_status_idx" ON "Plan"("workspaceId", "kind", "status");
CREATE INDEX "Plan_seriesId_idx" ON "Plan"("seriesId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
