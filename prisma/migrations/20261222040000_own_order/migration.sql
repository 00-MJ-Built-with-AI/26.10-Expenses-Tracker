-- People and debts can be put in your own order. Zero means "never arranged":
-- those stay sorted by whose date comes first.
ALTER TABLE "Person" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "DebtEntry" ADD COLUMN "sortOrder" INTEGER NOT NULL DEFAULT 0;

-- Pickers used to list areas by name and will now follow the saved order, so
-- start that order off alphabetical: nothing moves until someone moves it.
UPDATE "Area" SET "sortOrder" = (
  SELECT COUNT(*) FROM "Area" AS other
  WHERE other."workspaceId" = "Area"."workspaceId"
    AND (other."name" < "Area"."name" OR (other."name" = "Area"."name" AND other."id" <= "Area"."id"))
);
