-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'DECLINED');

-- AlterTable
ALTER TABLE "Bilty" ADD COLUMN     "quotationId" UUID;

-- CreateTable
CREATE TABLE "Quotation" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "status" "QuotationStatus" NOT NULL DEFAULT 'DRAFT',
    "mode" "TransportMode" NOT NULL,
    "partyId" UUID,
    "customerName" TEXT NOT NULL,
    "customerMobile" TEXT,
    "customerEmail" TEXT,
    "customerAddress" TEXT,
    "quoteDate" DATE NOT NULL,
    "validUntil" DATE NOT NULL,
    "notes" TEXT,
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationLine" (
    "id" UUID NOT NULL,
    "quotationId" UUID NOT NULL,
    "originStationId" UUID,
    "destinationStationId" UUID,
    "originCity" TEXT NOT NULL,
    "destinationCity" TEXT NOT NULL,
    "rateBasis" "RateBasis" NOT NULL,
    "ratePerKgPaise" INTEGER,
    "minChargePaise" INTEGER,
    "fixedAmountPaise" INTEGER,
    "description" TEXT,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "QuotationLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationSequence" (
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL,

    CONSTRAINT "QuotationSequence_pkey" PRIMARY KEY ("tenantId","branchId","fy")
);

-- CreateIndex
CREATE INDEX "Quotation_tenantId_status_idx" ON "Quotation"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_tenantId_number_key" ON "Quotation"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_tenantId_branchId_fy_seq_key" ON "Quotation"("tenantId", "branchId", "fy", "seq");

-- CreateIndex
CREATE INDEX "QuotationLine_quotationId_idx" ON "QuotationLine"("quotationId");

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QuotationLine" ADD CONSTRAINT "QuotationLine_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

