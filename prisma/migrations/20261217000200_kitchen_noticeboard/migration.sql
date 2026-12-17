BEGIN;

-- CreateEnum
CREATE TYPE "KitchenNoticeCategory" AS ENUM ('GENERAL_NEWS', 'MENU_UPDATE', 'KITCHEN_UPDATE', 'TEAM_NEWS', 'IMPORTANT');

-- CreateTable
CREATE TABLE "KitchenNotice" (
    "id" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "category" "KitchenNoticeCategory" NOT NULL,
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "editVersion" INTEGER NOT NULL DEFAULT 1,
    "publishedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KitchenNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitchenNoticeAttachment" (
    "id" TEXT NOT NULL,
    "noticeId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "bytes" BYTEA NOT NULL,
    "removedAt" TIMESTAMP(3),

    CONSTRAINT "KitchenNoticeAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KitchenNoticeReceipt" (
    "noticeId" TEXT NOT NULL,
    "restaurantId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL,
    "acknowledgedAt" TIMESTAMP(3),

    CONSTRAINT "KitchenNoticeReceipt_pkey" PRIMARY KEY ("noticeId","userId","revision")
);

-- CreateIndex
CREATE INDEX "KitchenNotice_restaurantId_archivedAt_publishedAt_pinned_idx" ON "KitchenNotice"("restaurantId", "archivedAt", "publishedAt", "pinned");

-- CreateIndex
CREATE UNIQUE INDEX "KitchenNotice_id_restaurantId_key" ON "KitchenNotice"("id", "restaurantId");

-- CreateIndex
CREATE INDEX "KitchenNoticeAttachment_restaurantId_noticeId_removedAt_idx" ON "KitchenNoticeAttachment"("restaurantId", "noticeId", "removedAt");

-- CreateIndex
CREATE INDEX "KitchenNoticeReceipt_restaurantId_userId_idx" ON "KitchenNoticeReceipt"("restaurantId", "userId");

-- AddForeignKey
ALTER TABLE "KitchenNotice" ADD CONSTRAINT "KitchenNotice_restaurantId_fkey" FOREIGN KEY ("restaurantId") REFERENCES "Restaurant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenNotice" ADD CONSTRAINT "KitchenNotice_authorId_restaurantId_fkey" FOREIGN KEY ("authorId", "restaurantId") REFERENCES "User"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenNoticeAttachment" ADD CONSTRAINT "KitchenNoticeAttachment_noticeId_restaurantId_fkey" FOREIGN KEY ("noticeId", "restaurantId") REFERENCES "KitchenNotice"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenNoticeReceipt" ADD CONSTRAINT "KitchenNoticeReceipt_noticeId_restaurantId_fkey" FOREIGN KEY ("noticeId", "restaurantId") REFERENCES "KitchenNotice"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KitchenNoticeReceipt" ADD CONSTRAINT "KitchenNoticeReceipt_userId_restaurantId_fkey" FOREIGN KEY ("userId", "restaurantId") REFERENCES "User"("id", "restaurantId") ON DELETE RESTRICT ON UPDATE CASCADE;

COMMIT;
