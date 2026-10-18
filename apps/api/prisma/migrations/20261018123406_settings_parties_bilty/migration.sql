-- CreateEnum
CREATE TYPE "TransportMode" AS ENUM ('RAIL', 'ROAD', 'AIR');

-- CreateEnum
CREATE TYPE "CreditCycle" AS ENUM ('WEEKLY', 'FORTNIGHTLY', 'MONTHLY', 'BIMONTHLY');

-- CreateEnum
CREATE TYPE "ShipmentStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'PICKUP_ASSIGNED', 'PICKED_UP', 'AWAITING_DROP', 'RECEIVED_AT_ORIGIN', 'LR_GENERATED', 'MANIFESTED', 'HANDED_TO_RAIL', 'IN_TRANSIT', 'ARRIVED_AT_DESTINATION', 'RECEIVED_AT_DESTINATION', 'OUT_FOR_DELIVERY', 'READY_FOR_COLLECTION', 'DELIVERED', 'ON_HOLD', 'CANCELLED', 'RETURN_TO_ORIGIN', 'RETURNED', 'DAMAGED', 'LOST');

-- CreateEnum
CREATE TYPE "PaymentType" AS ENUM ('TO_PAY', 'PAID', 'TBB');

-- CreateEnum
CREATE TYPE "PartyRole" AS ENUM ('CONSIGNOR', 'CONSIGNEE');

-- CreateEnum
CREATE TYPE "DeliveryType" AS ENUM ('STATION', 'DOOR');

-- CreateEnum
CREATE TYPE "RiskType" AS ENUM ('OWNER', 'INSURED');

-- CreateEnum
CREATE TYPE "RateBasis" AS ENUM ('PER_KG', 'FIXED');

-- CreateEnum
CREATE TYPE "TaxType" AS ENUM ('CGST_SGST', 'CGST_UTGST', 'IGST', 'NONE');

-- CreateTable
CREATE TABLE "CompanyProfile" (
    "tenantId" UUID NOT NULL,
    "legalName" TEXT NOT NULL,
    "brandName" TEXT,
    "tagline" TEXT,
    "tenantCode" TEXT NOT NULL,
    "pan" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "website" TEXT,
    "bankName" TEXT,
    "bankAccountNumber" TEXT,
    "bankIfsc" TEXT,
    "upiId" TEXT,
    "jurisdictionCity" TEXT,
    "terms" TEXT,
    "numberTemplate" TEXT NOT NULL,
    "sequencePadding" INTEGER NOT NULL,
    "printCopies" TEXT[],
    "ewayBillThresholdPaise" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyProfile_pkey" PRIMARY KEY ("tenantId")
);

-- CreateTable
CREATE TABLE "Branch" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT NOT NULL,
    "stateCode" TEXT NOT NULL,
    "gstin" TEXT,
    "phone" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ModeSetting" (
    "tenantId" UUID NOT NULL,
    "mode" "TransportMode" NOT NULL,
    "enabled" BOOLEAN NOT NULL,
    "code" TEXT NOT NULL,
    "gstRateBps" INTEGER NOT NULL,
    "vehicleLabel" TEXT NOT NULL,

    CONSTRAINT "ModeSetting_pkey" PRIMARY KEY ("tenantId","mode")
);

-- CreateTable
CREATE TABLE "ChargeType" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "defaultAmountPaise" INTEGER,
    "sortOrder" INTEGER NOT NULL DEFAULT 100,
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ChargeType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Party" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "gstin" TEXT,
    "mobile" TEXT,
    "email" TEXT,
    "isCreditCustomer" BOOLEAN NOT NULL DEFAULT false,
    "creditCycle" "CreditCycle",
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Party_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BiltySequence" (
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "mode" "TransportMode" NOT NULL,
    "fy" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL,

    CONSTRAINT "BiltySequence_pkey" PRIMARY KEY ("tenantId","branchId","mode","fy")
);

-- CreateTable
CREATE TABLE "Bilty" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "mode" "TransportMode" NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "status" "ShipmentStatus" NOT NULL DEFAULT 'LR_GENERATED',
    "heldFrom" "ShipmentStatus",
    "biltyDate" DATE NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "branchGstin" TEXT,
    "branchStateCode" TEXT NOT NULL,
    "originStationId" UUID,
    "destinationStationId" UUID,
    "originCity" TEXT NOT NULL,
    "destinationCity" TEXT NOT NULL,
    "vehicleNumber" TEXT,
    "consignorPartyId" UUID,
    "consignorName" TEXT NOT NULL,
    "consignorAddress" TEXT,
    "consignorGstin" TEXT,
    "consignorMobile" TEXT,
    "consigneePartyId" UUID,
    "consigneeName" TEXT NOT NULL,
    "consigneeAddress" TEXT,
    "consigneeGstin" TEXT,
    "consigneeMobile" TEXT,
    "deliveryAddress" TEXT,
    "invoiceNumber" TEXT,
    "invoiceDate" DATE,
    "declaredValuePaise" BIGINT,
    "ewayBillNumber" TEXT,
    "packages" INTEGER NOT NULL,
    "packing" TEXT,
    "contents" TEXT,
    "actualWeightGrams" INTEGER NOT NULL,
    "chargeableWeightGrams" INTEGER NOT NULL,
    "rateBasis" "RateBasis" NOT NULL,
    "rateId" UUID,
    "ratePerKgPaise" INTEGER,
    "minChargePaise" INTEGER,
    "fixedAmountPaise" INTEGER,
    "freightPaise" INTEGER NOT NULL,
    "paymentType" "PaymentType" NOT NULL,
    "billTo" "PartyRole" NOT NULL,
    "advancePaise" INTEGER NOT NULL DEFAULT 0,
    "gstRateBps" INTEGER NOT NULL,
    "taxType" "TaxType" NOT NULL,
    "placeOfSupply" TEXT NOT NULL,
    "chargesTotalPaise" INTEGER NOT NULL,
    "subtotalPaise" INTEGER NOT NULL,
    "cgstPaise" INTEGER NOT NULL,
    "sgstPaise" INTEGER NOT NULL,
    "utgstPaise" INTEGER NOT NULL,
    "igstPaise" INTEGER NOT NULL,
    "totalTaxPaise" INTEGER NOT NULL,
    "grandTotalPaise" INTEGER NOT NULL,
    "balancePaise" INTEGER NOT NULL,
    "deliveryType" "DeliveryType" NOT NULL,
    "riskType" "RiskType" NOT NULL,
    "insuranceCompany" TEXT,
    "insurancePolicyNumber" TEXT,
    "insurancePolicyDate" DATE,
    "insuredAmountPaise" BIGINT,
    "remarks" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "Bilty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BiltyCharge" (
    "id" UUID NOT NULL,
    "biltyId" UUID NOT NULL,
    "chargeTypeId" UUID,
    "name" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL,

    CONSTRAINT "BiltyCharge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Branch_tenantId_code_key" ON "Branch"("tenantId", "code");

-- CreateIndex
CREATE UNIQUE INDEX "ChargeType_tenantId_name_key" ON "ChargeType"("tenantId", "name");

-- CreateIndex
CREATE INDEX "Party_tenantId_name_idx" ON "Party"("tenantId", "name");

-- CreateIndex
CREATE INDEX "Party_tenantId_gstin_idx" ON "Party"("tenantId", "gstin");

-- CreateIndex
CREATE INDEX "Party_tenantId_mobile_idx" ON "Party"("tenantId", "mobile");

-- CreateIndex
CREATE INDEX "Bilty_tenantId_biltyDate_idx" ON "Bilty"("tenantId", "biltyDate");

-- CreateIndex
CREATE INDEX "Bilty_tenantId_status_idx" ON "Bilty"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Bilty_tenantId_number_key" ON "Bilty"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Bilty_tenantId_branchId_mode_fy_seq_key" ON "Bilty"("tenantId", "branchId", "mode", "fy", "seq");

-- CreateIndex
CREATE INDEX "BiltyCharge_biltyId_idx" ON "BiltyCharge"("biltyId");

-- AddForeignKey
ALTER TABLE "CompanyProfile" ADD CONSTRAINT "CompanyProfile_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ModeSetting" ADD CONSTRAINT "ModeSetting_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChargeType" ADD CONSTRAINT "ChargeType_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Party" ADD CONSTRAINT "Party_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_branchId_fkey" FOREIGN KEY ("branchId") REFERENCES "Branch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_originStationId_fkey" FOREIGN KEY ("originStationId") REFERENCES "Station"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_destinationStationId_fkey" FOREIGN KEY ("destinationStationId") REFERENCES "Station"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_consignorPartyId_fkey" FOREIGN KEY ("consignorPartyId") REFERENCES "Party"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_consigneePartyId_fkey" FOREIGN KEY ("consigneePartyId") REFERENCES "Party"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Bilty" ADD CONSTRAINT "Bilty_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BiltyCharge" ADD CONSTRAINT "BiltyCharge_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE CASCADE ON UPDATE CASCADE;
