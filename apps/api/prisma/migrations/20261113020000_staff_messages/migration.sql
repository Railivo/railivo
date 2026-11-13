-- AlterTable
ALTER TABLE "NotificationMessage" ADD COLUMN     "dedupeKey" TEXT,
ADD COLUMN     "userId" UUID,
ALTER COLUMN "biltyId" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "NotificationMessage_dedupeKey_key" ON "NotificationMessage"("dedupeKey");

-- CreateIndex
CREATE INDEX "NotificationMessage_tenantId_userId_idx" ON "NotificationMessage"("tenantId", "userId");

