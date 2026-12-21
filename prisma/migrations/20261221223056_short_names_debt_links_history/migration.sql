-- AlterTable
ALTER TABLE "Account" ADD COLUMN "shortName" TEXT;

-- AlterTable
ALTER TABLE "Workspace" ADD COLUMN "defaultAreaId" TEXT;

-- CreateTable
CREATE TABLE "ChangeSet" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "userId" TEXT,
    "verb" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChangeSet_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChangeItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "changeSetId" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "rowId" TEXT NOT NULL,
    "before" TEXT,
    "after" TEXT,
    CONSTRAINT "ChangeItem_changeSetId_fkey" FOREIGN KEY ("changeSetId") REFERENCES "ChangeSet" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DebtEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workspaceId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'JOD',
    "date" TEXT NOT NULL,
    "dueDate" TEXT,
    "settledDate" TEXT,
    "note" TEXT,
    "settledAmount" INTEGER NOT NULL DEFAULT 0,
    "transactionId" TEXT,
    "accountId" TEXT,
    "areaId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DebtEntry_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DebtEntry_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DebtEntry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DebtEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DebtEntry_areaId_fkey" FOREIGN KEY ("areaId") REFERENCES "Area" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_DebtEntry" ("amount", "createdAt", "currency", "date", "direction", "dueDate", "id", "note", "personId", "settledAmount", "settledDate", "transactionId", "updatedAt", "workspaceId") SELECT "amount", "createdAt", "currency", "date", "direction", "dueDate", "id", "note", "personId", "settledAmount", "settledDate", "transactionId", "updatedAt", "workspaceId" FROM "DebtEntry";
DROP TABLE "DebtEntry";
ALTER TABLE "new_DebtEntry" RENAME TO "DebtEntry";
CREATE INDEX "DebtEntry_workspaceId_personId_idx" ON "DebtEntry"("workspaceId", "personId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "ChangeSet_workspaceId_createdAt_idx" ON "ChangeSet"("workspaceId", "createdAt");

-- CreateIndex
CREATE INDEX "ChangeItem_changeSetId_idx" ON "ChangeItem"("changeSetId");

-- CreateIndex
CREATE INDEX "ChangeItem_entity_rowId_idx" ON "ChangeItem"("entity", "rowId");
