-- CreateTable
CREATE TABLE "CommissionRule" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "earner" TEXT NOT NULL,
    "earnerId" UUID,
    "partyId" UUID,
    "basis" TEXT NOT NULL,
    "value" INTEGER NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CommissionRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Commission" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "biltyId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "ruleId" UUID NOT NULL,
    "ruleName" TEXT NOT NULL,
    "earner" TEXT NOT NULL,
    "earnerId" UUID NOT NULL,
    "earnerName" TEXT NOT NULL,
    "rateText" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "earnedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Commission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommissionRule_tenantId_isActive_idx" ON "CommissionRule"("tenantId", "isActive");

-- CreateIndex
CREATE INDEX "Commission_tenantId_earnedAt_idx" ON "Commission"("tenantId", "earnedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Commission_biltyId_earner_earnerId_key" ON "Commission"("biltyId", "earner", "earnerId");

-- AddForeignKey
ALTER TABLE "CommissionRule" ADD CONSTRAINT "CommissionRule_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

