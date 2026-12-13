BEGIN;
-- AlterTable
ALTER TABLE "AllergenChartVersion" ADD COLUMN     "baseRevision" INTEGER,
ADD COLUMN     "draftPatch" JSONB;

-- AddForeignKey
ALTER TABLE "AllergenChartVersion" ADD CONSTRAINT "AllergenChartVersion_restaurantId_baseRevision_fkey" FOREIGN KEY ("restaurantId", "baseRevision") REFERENCES "AllergenChartVersion"("restaurantId", "revision") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AllergenChartVersion" ADD CONSTRAINT "AllergenChartVersion_draft_delta_check" CHECK (
  ("baseRevision" IS NULL AND "draftPatch" IS NULL)
  OR ("baseRevision" IS NOT NULL AND "baseRevision" < "revision" AND "draftPatch" IS NOT NULL AND "publishedAt" IS NULL)
);
COMMIT;
