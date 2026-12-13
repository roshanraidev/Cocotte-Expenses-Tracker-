BEGIN;

-- CreateTable
CREATE TABLE "AllergenChartVersion" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "chartDate" TEXT NOT NULL,
    "editorId" TEXT NOT NULL,
    "editorName" TEXT NOT NULL,
    "verifierId" TEXT,
    "verifierName" TEXT,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AllergenChartVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AllergenChartCategory" (
    "versionId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "AllergenChartCategory_pkey" PRIMARY KEY ("versionId","id")
);

-- CreateTable
CREATE TABLE "AllergenChartDish" (
    "versionId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "archived" BOOLEAN NOT NULL DEFAULT false,
    "underlined" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AllergenChartDish_pkey" PRIMARY KEY ("versionId","id")
);

-- CreateTable
CREATE TABLE "AllergenChartCell" (
    "versionId" TEXT NOT NULL,
    "dishId" TEXT NOT NULL,
    "column" INTEGER NOT NULL,
    "value" TEXT NOT NULL,
    "removable" BOOLEAN NOT NULL DEFAULT false,
    "uncertain" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AllergenChartCell_pkey" PRIMARY KEY ("versionId","dishId","column")
);

-- CreateTable
CREATE TABLE "AllergenChartChange" (
    "id" TEXT NOT NULL,
    "versionId" TEXT NOT NULL,
    "dishId" TEXT NOT NULL,
    "dishName" TEXT NOT NULL,
    "column" INTEGER NOT NULL,
    "previousValue" TEXT NOT NULL,
    "newValue" TEXT NOT NULL,
    "previousRemovable" BOOLEAN NOT NULL,
    "newRemovable" BOOLEAN NOT NULL,
    "previousUncertain" BOOLEAN NOT NULL,
    "newUncertain" BOOLEAN NOT NULL,

    CONSTRAINT "AllergenChartChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AllergenChartVersion_restaurantId_publishedAt_idx" ON "AllergenChartVersion"("restaurantId", "publishedAt");

-- CreateIndex
CREATE UNIQUE INDEX "AllergenChartVersion_restaurantId_revision_key" ON "AllergenChartVersion"("restaurantId", "revision");

-- CreateIndex
CREATE INDEX "AllergenChartChange_versionId_idx" ON "AllergenChartChange"("versionId");

-- AddForeignKey
ALTER TABLE "AllergenChartVersion" ADD CONSTRAINT "AllergenChartVersion_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllergenChartVersion" ADD CONSTRAINT "AllergenChartVersion_editorId_restaurantId_fkey" FOREIGN KEY ("editorId", "restaurantId") REFERENCES "User"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllergenChartVersion" ADD CONSTRAINT "AllergenChartVersion_verifierId_restaurantId_fkey" FOREIGN KEY ("verifierId", "restaurantId") REFERENCES "User"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllergenChartCategory" ADD CONSTRAINT "AllergenChartCategory_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AllergenChartVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllergenChartDish" ADD CONSTRAINT "AllergenChartDish_versionId_categoryId_fkey" FOREIGN KEY ("versionId", "categoryId") REFERENCES "AllergenChartCategory"("versionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllergenChartCell" ADD CONSTRAINT "AllergenChartCell_versionId_dishId_fkey" FOREIGN KEY ("versionId", "dishId") REFERENCES "AllergenChartDish"("versionId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AllergenChartChange" ADD CONSTRAINT "AllergenChartChange_versionId_fkey" FOREIGN KEY ("versionId") REFERENCES "AllergenChartVersion"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "AllergenChartCell" ADD CONSTRAINT "AllergenChartCell_valid_column" CHECK ("column" BETWEEN 0 AND 13);
ALTER TABLE "AllergenChartVersion" ADD CONSTRAINT "AllergenChartVersion_verification" CHECK (
  ("publishedAt" IS NULL AND "verifierId" IS NULL AND "verifierName" IS NULL)
  OR ("publishedAt" IS NOT NULL AND "verifierId" IS NOT NULL AND "verifierName" IS NOT NULL AND "chartDate" <> '')
);
COMMIT;
