-- AlterTable
ALTER TABLE "Bilty" ADD COLUMN     "deliveryOtpHash" TEXT,
ADD COLUMN     "deliveryOtpSentAt" TIMESTAMP(3),
ADD COLUMN     "deliveryOtpTries" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "NotificationMessage" ADD COLUMN     "secret" TEXT;

