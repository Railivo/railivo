-- CreateEnum
CREATE TYPE "LoadBookingType" AS ENUM ('LEASE', 'RAILWAY');

-- CreateEnum
CREATE TYPE "DispatchStatus" AS ENUM ('SENT', 'RECEIVED', 'CLOSED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Bilty" ADD COLUMN     "hubDispatchId" UUID;

-- AlterTable
ALTER TABLE "BiltyEvent" ADD COLUMN     "label" TEXT;

-- AlterTable
ALTER TABLE "Load" ADD COLUMN     "bookingType" "LoadBookingType" NOT NULL DEFAULT 'LEASE',
ADD COLUMN     "railwayFreightPaise" INTEGER;

-- CreateTable
CREATE TABLE "Hub" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "branchId" UUID NOT NULL,
    "stationIds" UUID[],
    "agentIds" UUID[],
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Hub_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubDispatch" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "status" "DispatchStatus" NOT NULL DEFAULT 'SENT',
    "hubId" UUID NOT NULL,
    "agentId" UUID,
    "sentOn" DATE NOT NULL,
    "vehicleNumber" TEXT,
    "transporter" TEXT,
    "driverMobile" TEXT,
    "notes" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),

    CONSTRAINT "HubDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubDispatchItem" (
    "id" UUID NOT NULL,
    "dispatchId" UUID NOT NULL,
    "biltyId" UUID NOT NULL,
    "receivedAt" TIMESTAMP(3),
    "receivedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "HubDispatchItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HubDispatchSequence" (
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL,

    CONSTRAINT "HubDispatchSequence_pkey" PRIMARY KEY ("tenantId","branchId","fy")
);

-- CreateIndex
CREATE UNIQUE INDEX "Hub_tenantId_name_key" ON "Hub"("tenantId", "name");

-- CreateIndex
CREATE INDEX "HubDispatch_tenantId_status_idx" ON "HubDispatch"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "HubDispatch_tenantId_number_key" ON "HubDispatch"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "HubDispatch_tenantId_branchId_fy_seq_key" ON "HubDispatch"("tenantId", "branchId", "fy", "seq");

-- CreateIndex
CREATE INDEX "HubDispatchItem_biltyId_idx" ON "HubDispatchItem"("biltyId");

-- CreateIndex
CREATE UNIQUE INDEX "HubDispatchItem_dispatchId_biltyId_key" ON "HubDispatchItem"("dispatchId", "biltyId");

-- CreateIndex
CREATE INDEX "Bilty_hubDispatchId_idx" ON "Bilty"("hubDispatchId");

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_hubDispatchId_fkey" FOREIGN KEY ("hubDispatchId") REFERENCES "HubDispatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Hub" ADD CONSTRAINT "Hub_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Hub" ADD CONSTRAINT "Hub_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubDispatch" ADD CONSTRAINT "HubDispatch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubDispatch" ADD CONSTRAINT "HubDispatch_hubId_fkey" FOREIGN KEY ("hubId") REFERENCES "Hub"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubDispatch" ADD CONSTRAINT "HubDispatch_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubDispatchItem" ADD CONSTRAINT "HubDispatchItem_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "HubDispatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HubDispatchItem" ADD CONSTRAINT "HubDispatchItem_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE CASCADE ON UPDATE CASCADE;
