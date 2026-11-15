-- CreateTable
CREATE TABLE "Claim" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "biltyId" UUID NOT NULL,
    "partyId" UUID,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "description" TEXT NOT NULL,
    "claimedPaise" INTEGER,
    "settledPaise" INTEGER,
    "resolution" TEXT,
    "investigationNote" TEXT,
    "raisedBy" TEXT NOT NULL,
    "createdById" UUID,
    "createdByName" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "resolvedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Claim_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClaimSequence" (
    "tenantId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ClaimSequence_pkey" PRIMARY KEY ("tenantId","fy")
);

-- CreateIndex
CREATE INDEX "Claim_tenantId_status_idx" ON "Claim"("tenantId", "status");

-- CreateIndex
CREATE INDEX "Claim_tenantId_biltyId_idx" ON "Claim"("tenantId", "biltyId");

-- CreateIndex
CREATE INDEX "Claim_tenantId_partyId_idx" ON "Claim"("tenantId", "partyId");

-- CreateIndex
CREATE UNIQUE INDEX "Claim_tenantId_number_key" ON "Claim"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Claim_tenantId_fy_seq_key" ON "Claim"("tenantId", "fy", "seq");

-- AddForeignKey
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Claim" ADD CONSTRAINT "Claim_partyId_fkey" FOREIGN KEY ("partyId") REFERENCES "Party"("id") ON DELETE SET NULL ON UPDATE CASCADE;

