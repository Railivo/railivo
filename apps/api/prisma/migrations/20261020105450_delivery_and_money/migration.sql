-- CreateEnum
CREATE TYPE "PaymentMode" AS ENUM ('CASH', 'UPI', 'BANK_TRANSFER', 'CHEQUE', 'OTHER');

-- CreateEnum
CREATE TYPE "CollectedBy" AS ENUM ('OFFICE', 'AGENT');

-- AlterTable
ALTER TABLE "Bilty" ADD COLUMN     "collectedPaise" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "deliveredAt" TIMESTAMP(3),
ADD COLUMN     "deliveredWithBalanceDue" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "deliveryNote" TEXT,
ADD COLUMN     "receiverMobile" TEXT,
ADD COLUMN     "receiverName" TEXT;

-- AlterTable
ALTER TABLE "Station" ADD COLUMN     "podRequired" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "Collection" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "biltyId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "reference" TEXT,
    "collectedBy" "CollectedBy" NOT NULL,
    "agentId" UUID,
    "serviceChargePaise" INTEGER NOT NULL DEFAULT 0,
    "agentDuePaise" INTEGER NOT NULL DEFAULT 0,
    "remittanceId" UUID,
    "receivedOn" DATE NOT NULL,
    "note" TEXT,
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "Collection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Remittance" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "reference" TEXT,
    "receivedOn" DATE NOT NULL,
    "note" TEXT,
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "Remittance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Collection_tenantId_receivedOn_idx" ON "Collection"("tenantId", "receivedOn");

-- CreateIndex
CREATE INDEX "Collection_tenantId_agentId_remittanceId_idx" ON "Collection"("tenantId", "agentId", "remittanceId");

-- CreateIndex
CREATE INDEX "Collection_biltyId_idx" ON "Collection"("biltyId");

-- CreateIndex
CREATE INDEX "Remittance_tenantId_agentId_receivedOn_idx" ON "Remittance"("tenantId", "agentId", "receivedOn");

-- AddForeignKey
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collection" ADD CONSTRAINT "Collection_remittanceId_fkey" FOREIGN KEY ("remittanceId") REFERENCES "Remittance"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remittance" ADD CONSTRAINT "Remittance_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Remittance" ADD CONSTRAINT "Remittance_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
