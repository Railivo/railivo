-- CreateTable
CREATE TABLE "Requirement" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "branchId" UUID,
    "mode" "TransportMode" NOT NULL,
    "originStationId" UUID,
    "destinationStationId" UUID,
    "originCity" TEXT,
    "destinationCity" TEXT,
    "customerName" TEXT NOT NULL,
    "customerMobile" TEXT,
    "customerEmail" TEXT,
    "packages" INTEGER,
    "weightGrams" INTEGER,
    "goods" TEXT,
    "pickup" BOOLEAN NOT NULL DEFAULT false,
    "pickupAddress" TEXT,
    "wantedBy" DATE,
    "notes" TEXT,
    "assigneeType" TEXT,
    "assigneeId" UUID,
    "assigneeName" TEXT,
    "assignedAt" TIMESTAMP(3),
    "assignedByName" TEXT,
    "shareContact" BOOLEAN NOT NULL DEFAULT false,
    "assignNote" TEXT,
    "declineReason" TEXT,
    "biltyId" UUID,
    "bookedAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Requirement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RequirementSequence" (
    "tenantId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "RequirementSequence_pkey" PRIMARY KEY ("tenantId","fy")
);

-- CreateIndex
CREATE UNIQUE INDEX "Requirement_biltyId_key" ON "Requirement"("biltyId");

-- CreateIndex
CREATE INDEX "Requirement_tenantId_status_idx" ON "Requirement"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Requirement_tenantId_number_key" ON "Requirement"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Requirement_tenantId_fy_seq_key" ON "Requirement"("tenantId", "fy", "seq");

-- AddForeignKey
ALTER TABLE "Requirement" ADD CONSTRAINT "Requirement_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Requirement" ADD CONSTRAINT "Requirement_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

