BEGIN;

-- CreateEnum
CREATE TYPE "RecipeFeedbackStatus" AS ENUM ('OPEN', 'IN_REVIEW', 'RESOLVED');

-- CreateTable
CREATE TABLE "RecipeFeedback" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "recipeName" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" "RecipeFeedbackStatus" NOT NULL DEFAULT 'OPEN',
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewerId" TEXT,
    "resolution" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RecipeFeedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecipeFeedbackEvent" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "feedbackId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "fromStatus" "RecipeFeedbackStatus" NOT NULL,
    "toStatus" "RecipeFeedbackStatus" NOT NULL,
    "message" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revision" INTEGER NOT NULL,

    CONSTRAINT "RecipeFeedbackEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RecipeFeedback_restaurantId_status_submittedAt_idx" ON "RecipeFeedback"("restaurantId", "status", "submittedAt");

-- CreateIndex
CREATE INDEX "RecipeFeedback_restaurantId_recipeId_status_idx" ON "RecipeFeedback"("restaurantId", "recipeId", "status");

-- CreateIndex
CREATE INDEX "RecipeFeedback_restaurantId_recipeId_authorId_submittedAt_idx" ON "RecipeFeedback"("restaurantId", "recipeId", "authorId", "submittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeFeedback_id_restaurantId_key" ON "RecipeFeedback"("id", "restaurantId");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeFeedback_restaurantId_recipeId_authorId_requestId_key" ON "RecipeFeedback"("restaurantId", "recipeId", "authorId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "RecipeFeedbackEvent_feedbackId_revision_key" ON "RecipeFeedbackEvent"("feedbackId", "revision");

-- AddForeignKey
ALTER TABLE "RecipeFeedback" ADD CONSTRAINT "RecipeFeedback_recipeId_restaurantId_fkey" FOREIGN KEY ("recipeId", "restaurantId") REFERENCES "Recipe"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeFeedback" ADD CONSTRAINT "RecipeFeedback_authorId_restaurantId_fkey" FOREIGN KEY ("authorId", "restaurantId") REFERENCES "User"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeFeedback" ADD CONSTRAINT "RecipeFeedback_reviewerId_restaurantId_fkey" FOREIGN KEY ("reviewerId", "restaurantId") REFERENCES "User"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeFeedbackEvent" ADD CONSTRAINT "RecipeFeedbackEvent_feedbackId_restaurantId_fkey" FOREIGN KEY ("feedbackId", "restaurantId") REFERENCES "RecipeFeedback"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecipeFeedbackEvent" ADD CONSTRAINT "RecipeFeedbackEvent_actorId_restaurantId_fkey" FOREIGN KEY ("actorId", "restaurantId") REFERENCES "User"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "RecipeFeedback" ADD CONSTRAINT "RecipeFeedback_message_check" CHECK (char_length(btrim("message")) BETWEEN 1 AND 1500);
ALTER TABLE "RecipeFeedback" ADD CONSTRAINT "RecipeFeedback_resolution_check" CHECK (
  ("status" = 'RESOLVED' AND "resolvedAt" IS NOT NULL AND "reviewerId" IS NOT NULL
    AND "resolution" IS NOT NULL AND char_length(btrim("resolution")) BETWEEN 1 AND 1000)
  OR ("status" <> 'RESOLVED' AND "resolvedAt" IS NULL AND "resolution" IS NULL)
);

COMMIT;
