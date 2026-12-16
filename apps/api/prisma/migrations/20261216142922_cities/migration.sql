-- AlterTable
ALTER TABLE "stores" ADD COLUMN     "city" TEXT NOT NULL DEFAULT 'Harare';

-- CreateTable
CREATE TABLE "cities" (
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 100,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cities_pkey" PRIMARY KEY ("name")
);

-- Existing data: every city already used by a zone or store becomes a city row.
-- Harare is where Groceryy launched, so it starts live; any other existing city keeps its
-- zones' current state (live if any of its zones is active).
INSERT INTO "cities" ("name", "active", "sort_order")
SELECT c, bool_or(a), CASE WHEN c = 'Harare' THEN 1 ELSE 100 END
FROM (
  SELECT "city" AS c, "active" AS a FROM "zones"
  UNION ALL SELECT "city", false FROM "stores"
  UNION ALL SELECT 'Harare', true
) x
GROUP BY c
ON CONFLICT ("name") DO NOTHING;

-- CreateIndex
CREATE INDEX "stores_city_status_idx" ON "stores"("city", "status");

-- AddForeignKey
ALTER TABLE "zones" ADD CONSTRAINT "zones_city_fkey" FOREIGN KEY ("city") REFERENCES "cities"("name") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stores" ADD CONSTRAINT "stores_city_fkey" FOREIGN KEY ("city") REFERENCES "cities"("name") ON DELETE RESTRICT ON UPDATE CASCADE;
