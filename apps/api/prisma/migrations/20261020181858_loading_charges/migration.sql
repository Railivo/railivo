-- CreateEnum
CREATE TYPE "LoadingBillingCycle" AS ENUM ('WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "LoadingChargeStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Agent" ADD COLUMN     "loadingBillingCycle" "LoadingBillingCycle" NOT NULL DEFAULT 'MONTHLY';

-- AlterTable
ALTER TABLE "CompanyProfile" ADD COLUMN     "loadingChargeTypes" TEXT[] DEFAULT ARRAY['Local cartage', 'Labour / hamali', 'Railway freight', 'Lease charge', 'Other']::TEXT[];

-- CreateTable
CREATE TABLE "LoadingCharge" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "loadId" UUID,
    "dispatchId" UUID,
    "type" TEXT NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "paidPaise" INTEGER NOT NULL DEFAULT 0,
    "chargedOn" DATE NOT NULL,
    "note" TEXT,
    "status" "LoadingChargeStatus" NOT NULL DEFAULT 'PENDING',
    "source" TEXT NOT NULL,
    "enteredById" UUID,
    "enteredByName" TEXT,
    "approvedAt" TIMESTAMP(3),
    "approvedByName" TEXT,
    "rejectReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LoadingCharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoadingPayment" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "amountPaise" INTEGER NOT NULL,
    "paidOn" DATE NOT NULL,
    "mode" "PaymentMode" NOT NULL,
    "reference" TEXT,
    "note" TEXT,
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "LoadingPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LoadingPaymentAllocation" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "chargeId" UUID NOT NULL,
    "amountPaise" INTEGER NOT NULL,

    CONSTRAINT "LoadingPaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LoadingCharge_tenantId_agentId_chargedOn_idx" ON "LoadingCharge"("tenantId", "agentId", "chargedOn");

-- CreateIndex
CREATE INDEX "LoadingCharge_tenantId_status_idx" ON "LoadingCharge"("tenantId", "status");

-- CreateIndex
CREATE INDEX "LoadingCharge_loadId_idx" ON "LoadingCharge"("loadId");

-- CreateIndex
CREATE INDEX "LoadingCharge_dispatchId_idx" ON "LoadingCharge"("dispatchId");

-- CreateIndex
CREATE INDEX "LoadingPayment_tenantId_agentId_paidOn_idx" ON "LoadingPayment"("tenantId", "agentId", "paidOn");

-- CreateIndex
CREATE INDEX "LoadingPaymentAllocation_paymentId_idx" ON "LoadingPaymentAllocation"("paymentId");

-- CreateIndex
CREATE INDEX "LoadingPaymentAllocation_chargeId_idx" ON "LoadingPaymentAllocation"("chargeId");

-- AddForeignKey
ALTER TABLE "LoadingCharge" ADD CONSTRAINT "LoadingCharge_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadingCharge" ADD CONSTRAINT "LoadingCharge_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadingCharge" ADD CONSTRAINT "LoadingCharge_loadId_fkey" FOREIGN KEY ("loadId") REFERENCES "Load"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadingCharge" ADD CONSTRAINT "LoadingCharge_dispatchId_fkey" FOREIGN KEY ("dispatchId") REFERENCES "HubDispatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadingPayment" ADD CONSTRAINT "LoadingPayment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadingPayment" ADD CONSTRAINT "LoadingPayment_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "Agent"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadingPaymentAllocation" ADD CONSTRAINT "LoadingPaymentAllocation_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "LoadingPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LoadingPaymentAllocation" ADD CONSTRAINT "LoadingPaymentAllocation_chargeId_fkey" FOREIGN KEY ("chargeId") REFERENCES "LoadingCharge"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
