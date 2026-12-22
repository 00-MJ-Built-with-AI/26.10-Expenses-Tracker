-- What a month of day-to-day spending costs, for the forecast. 0 leaves it out.
ALTER TABLE "Workspace" ADD COLUMN "everydaySpending" INTEGER NOT NULL DEFAULT 0;
-- Where the daily backup goes. Null means it is off.
ALTER TABLE "Workspace" ADD COLUMN "backupFolder" TEXT;
