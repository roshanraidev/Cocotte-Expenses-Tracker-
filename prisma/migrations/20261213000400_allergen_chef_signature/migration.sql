BEGIN;

ALTER TABLE "AllergenChartVersion" ADD COLUMN "signature" JSONB;
ALTER TABLE "AllergenChartVersion" ADD CONSTRAINT "AllergenChartVersion_signed_publication_check"
  CHECK ("signature" IS NULL OR ("publishedAt" IS NOT NULL AND "verifierId" IS NOT NULL AND "verifierName" IS NOT NULL));

CREATE TABLE "AllergenChefSignature" (
  "userId" TEXT NOT NULL,
  "restaurantId" TEXT NOT NULL,
  "strokes" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "AllergenChefSignature_pkey" PRIMARY KEY ("userId", "restaurantId"),
  CONSTRAINT "AllergenChefSignature_userId_restaurantId_fkey" FOREIGN KEY ("userId", "restaurantId")
    REFERENCES "User"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE
);

COMMIT;
