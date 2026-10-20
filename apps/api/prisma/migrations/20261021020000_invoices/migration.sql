-- CreateEnum
CREATE TYPE "InvoiceStatus" AS ENUM ('ISSUED', 'PART_PAID', 'PAID', 'CANCELLED');

-- DropIndex
DROP INDEX "Collection_tenantId_receiptNumber_key";

-- AlterTable
ALTER TABLE "Bilty" ADD COLUMN     "invoiceId" UUID;

-- AlterTable
ALTER TABLE "Collection" ADD COLUMN     "invoiceId" UUID;

-- CreateTable
CREATE TABLE "Invoice" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "status" "InvoiceStatus" NOT NULL DEFAULT 'ISSUED',
    "partyId" UUID NOT NULL,
    "invoiceDate" DATE NOT NULL,
    "dueDate" DATE NOT NULL,
    "periodFrom" DATE NOT NULL,
    "periodTo" DATE NOT NULL,
    "notes" TEXT,
    "subtotalPaise" INTEGER NOT NULL,
    "cgstPaise" INTEGER NOT NULL,
    "sgstPaise" INTEGER NOT NULL,
    "utgstPaise" INTEGER NOT NULL,
    "igstPaise" INTEGER NOT NULL,
    "totalTaxPaise" INTEGER NOT NULL,
    "grandTotalPaise" INTEGER NOT NULL,
    "advancePaise" INTEGER NOT NULL,
    "billedPaise" INTEGER NOT NULL,
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "Invoice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceLine" (
    "id" UUID NOT NULL,
    "invoiceId" UUID NOT NULL,
    "biltyId" UUID NOT NULL,
    "billedPaise" INTEGER NOT NULL,

    CONSTRAINT "InvoiceLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceSequence" (
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "lastSeq" INTEGER NOT NULL,

    CONSTRAINT "InvoiceSequence_pkey" PRIMARY KEY ("tenantId","branchId","fy")
);

-- CreateIndex
CREATE INDEX "Invoice_tenantId_partyId_idx" ON "Invoice"("tenantId", "partyId");

-- CreateIndex
CREATE INDEX "Invoice_tenantId_status_idx" ON "Invoice"("tenantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_tenantId_number_key" ON "Invoice"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_tenantId_branchId_fy_seq_key" ON "Invoice"("tenantId", "branchId", "fy", "seq");

-- CreateIndex
CREATE INDEX "InvoiceLine_biltyId_idx" ON "InvoiceLine"("biltyId");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceLine_invoiceId_biltyId_key" ON "InvoiceLine"("invoiceId", "biltyId");

-- CreateIndex
CREATE INDEX "Bilty_invoiceId_idx" ON "Bilty"("invoiceId");

-- CreateIndex
CREATE INDEX "Collection_tenantId_receiptNumber_idx" ON "Collection"("tenantId", "receiptNumber");

-- CreateIndex
CREATE INDEX "Collection_invoiceId_idx" ON "Collection"("invoiceId");

-- AddForeignKey
ALTER TABLE "Invoice" ADD CONSTRAINT "Invoice_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceLine" ADD CONSTRAINT "InvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

