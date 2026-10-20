-- CreateEnum
CREATE TYPE "NoteKind" AS ENUM ('CREDIT', 'DEBIT');

-- AlterTable
ALTER TABLE "Bilty" ADD COLUMN     "notesPaise" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "BiltyNote" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "biltyId" UUID NOT NULL,
    "invoiceId" UUID,
    "kind" "NoteKind" NOT NULL,
    "fy" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "number" TEXT NOT NULL,
    "noteDate" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "taxablePaise" INTEGER NOT NULL,
    "cgstPaise" INTEGER NOT NULL,
    "sgstPaise" INTEGER NOT NULL,
    "utgstPaise" INTEGER NOT NULL,
    "igstPaise" INTEGER NOT NULL,
    "totalTaxPaise" INTEGER NOT NULL,
    "totalPaise" INTEGER NOT NULL,
    "createdById" UUID,
    "createdByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "cancelledAt" TIMESTAMP(3),
    "cancelReason" TEXT,

    CONSTRAINT "BiltyNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BiltyNoteSequence" (
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "fy" TEXT NOT NULL,
    "kind" "NoteKind" NOT NULL,
    "lastSeq" INTEGER NOT NULL,

    CONSTRAINT "BiltyNoteSequence_pkey" PRIMARY KEY ("tenantId","branchId","fy","kind")
);

-- CreateIndex
CREATE INDEX "BiltyNote_tenantId_biltyId_idx" ON "BiltyNote"("tenantId", "biltyId");

-- CreateIndex
CREATE INDEX "BiltyNote_tenantId_invoiceId_idx" ON "BiltyNote"("tenantId", "invoiceId");

-- CreateIndex
CREATE UNIQUE INDEX "BiltyNote_tenantId_number_key" ON "BiltyNote"("tenantId", "number");

-- CreateIndex
CREATE UNIQUE INDEX "BiltyNote_tenantId_branchId_fy_kind_seq_key" ON "BiltyNote"("tenantId", "branchId", "fy", "kind", "seq");

-- AddForeignKey
ALTER TABLE "BiltyNote" ADD CONSTRAINT "BiltyNote_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BiltyNote" ADD CONSTRAINT "BiltyNote_biltyId_fkey" FOREIGN KEY ("biltyId") REFERENCES "Bilty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

