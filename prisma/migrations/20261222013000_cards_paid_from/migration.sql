-- AlterTable
ALTER TABLE "Account" ADD COLUMN "payFromAccountId" TEXT;

-- A card's bill is paid from the first bank account until told otherwise.
UPDATE "Account" SET "payFromAccountId" = (
  SELECT b."id" FROM "Account" b
  WHERE b."workspaceId" = "Account"."workspaceId" AND b."type" = 'bank' AND b."archived" = false
  ORDER BY b."sortOrder" LIMIT 1
) WHERE "type" = 'card';

-- What a card owes and what's left on it isn't money in hand. Each card has a
-- switch to count it again.
UPDATE "Account" SET "includeInTotals" = false WHERE "type" = 'card';
