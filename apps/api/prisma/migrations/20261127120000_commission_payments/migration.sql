-- AlterTable
ALTER TABLE "Commission" ADD COLUMN     "paymentId" UUID;

-- CreateTable
CREATE TABLE "CommissionPayment" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "payee" TEXT NOT NULL,
    "payeeId" UUID NOT NULL,
    "payeeName" TEXT NOT NULL,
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

    CONSTRAINT "CommissionPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CommissionPayment_tenantId_paidOn_idx" ON "CommissionPayment"("tenantId", "paidOn");

-- CreateIndex
CREATE INDEX "Commission_tenantId_paymentId_idx" ON "Commission"("tenantId", "paymentId");

-- AddForeignKey
ALTER TABLE "Commission" ADD CONSTRAINT "Commission_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "CommissionPayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CommissionPayment" ADD CONSTRAINT "CommissionPayment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

