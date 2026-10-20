-- CreateEnum
CREATE TYPE "EventSource" AS ENUM ('OFFICE', 'AGENT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "LoadStatus" AS ENUM ('OPEN', 'LOADED', 'IN_TRANSIT', 'ARRIVED', 'CANCELLED');

-- AlterTable
ALTER TABLE "Bilty" ADD COLUMN     "ewayUpdatedAt" TIMESTAMP(3),
ADD COLUMN     "loadId" UUID;

-- CreateTable
CREATE TABLE "BiltyEvent" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "biltyId" UUID NOT NULL,
    "fromStatus" "ShipmentStatus",
    "toStatus" "ShipmentStatus" NOT NULL,
    "note" TEXT,
    "source" "EventSource" NOT NULL,
    "actorUserId" UUID,
    "actorName" TEXT,
    "agentId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BiltyEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Load" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "status" "LoadStatus" NOT NULL DEFAULT 'OPEN',
    "originStationId" UUID NOT NULL,
    "destinationStationId" UUID,
    "trainNumber" TEXT,
    "trainName" TEXT,
    "departureDate" DATE,
    "leaseholderId" UUID,
    "leaseId" UUID,
    "originAgentId" UUID,
    "destinationAgentId" UUID,
    "pwbNumber" TEXT,
    "mrNumber" TEXT,
    "mrAmountPaise" INTEGER,
    "loadedReportedBy" TEXT,
    "loadedAt" TIMESTAMP(3),
    "departedAt" TIMESTAMP(3),
    "arrivedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Load_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoadSequence" (
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL,

    CONSTRAINT "LoadSequence_pkey" PRIMARY KEY ("tenantId","branchId","fy")
);

-- CreateIndex
CREATE INDEX "BiltyEvent_biltyId_createdAt_idx" ON "BiltyEvent"("biltyId", "createdAt");

-- CreateIndex
CREATE INDEX "BiltyEvent_tenantId_agentId_createdAt_idx" ON "BiltyEvent"("tenantId", "agentId", "createdAt");

-- CreateIndex
CREATE INDEX "Load_tenantId_status_idx" ON "Load"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Load_tenantId_number_key" ON "Load"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Load_tenantId_branchId_fy_seq_key" ON "Load"("tenantId", "branchId", "fy", "seq");

-- CreateIndex
CREATE INDEX "Bilty_loadId_idx" ON "Bilty"("loadId");

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BiltyEvent" ADD CONSTRAINT "BiltyEvent_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE CASCADE ON UPDATE CASCADE;
