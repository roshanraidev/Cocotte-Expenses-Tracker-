ALTER TABLE "AllergenChartCell"
ADD COLUMN "confirmedAbsent" BOOLEAN NOT NULL DEFAULT false,
ADD CONSTRAINT "AllergenChartCell_confirmed_absent_check"
  CHECK (NOT "confirmedAbsent" OR ("value" = '' AND NOT "removable" AND NOT "uncertain"));

ALTER TABLE "AllergenChartChange"
ADD COLUMN "previousConfirmedAbsent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "newConfirmedAbsent" BOOLEAN NOT NULL DEFAULT false;
