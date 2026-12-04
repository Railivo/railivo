-- AlterTable
ALTER TABLE "TenantWalletEntry" ADD COLUMN     "invoiceId" UUID;

-- CreateTable
CREATE TABLE "SubscriptionInvoice" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "details" JSONB NOT NULL,
    "taxablePaise" INTEGER NOT NULL,
    "cgstPaise" INTEGER NOT NULL DEFAULT 0,
    "sgstPaise" INTEGER NOT NULL DEFAULT 0,
    "utgstPaise" INTEGER NOT NULL DEFAULT 0,
    "igstPaise" INTEGER NOT NULL DEFAULT 0,
    "totalTaxPaise" INTEGER NOT NULL,
    "totalPaise" INTEGER NOT NULL,
    "taxType" TEXT NOT NULL,
    "placeOfSupply" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "SubscriptionInvoice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionInvoice_number_key" ON "SubscriptionInvoice"("number");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionInvoice_tenantId_month_key" ON "SubscriptionInvoice"("tenantId", "month");

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionInvoice_fy_seq_key" ON "SubscriptionInvoice"("fy", "seq");

-- AddForeignKey
ALTER TABLE "TenantWalletEntry" ADD CONSTRAINT "TenantWalletEntry_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "SubscriptionInvoice"("id") ON DELETE SET NULL ON UPDATE CASCADE;

